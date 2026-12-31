import {
  askFor,
  attemptFrom,
  CORE_TOPICS,
  createJudge,
  createLeetcode,
  createModels,
  drawFrom,
  fetchList,
  fetchProblem,
  findIn,
  matching,
  patiently,
  prepareInterview,
  readRecord,
  saveRecord,
  SignedOut,
  standingFrom,
  statusOf,
  topicOf,
  Unusable,
  type LeetcodeClient,
  type LeetcodeRecord,
  type LeetcodeSession,
  type Problem,
  type ProblemList,
  type Setup,
  type Standing,
} from '@hotseat/core'
import { app, shell } from 'electron'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { LeetcodeAccount, LeetcodeApi, LeetcodeList } from '../shared/leetcode.ts'
import type { Problems, Room } from './interview.ts'
import { readJson, writeJson } from './json.ts'
import { readKey, saveLeetcode } from './keys.ts'
import { sessionStore } from './places.ts'
import { readSettings } from './settings.ts'

const CHECK_AGAIN_MS = 60_000
const LIST_LASTS_MS = 7 * 86_400_000
const MOST_DRAWS = 5

type Saved = LeetcodeSession & { username: string; premium: boolean }

// ---- Their session

async function saved(): Promise<Saved | null> {
  const text = await readKey('leetcode')
  return text ? JSON.parse(text) : null
}

// One for as long as the session is the same, since it keeps count of how fast it asks.
let connected: { session: string; client: LeetcodeClient } | null = null
let checked: { at: number; account: LeetcodeAccount } | null = null

const clientFor = (own: LeetcodeSession) => createLeetcode({ session: own, userAgent: app.userAgentFallback })

async function client(): Promise<LeetcodeClient> {
  const own = await saved()
  if (!own) throw new Error('Connect LeetCode first.')
  if (connected?.session !== own.session) connected = { session: own.session, client: clientFor(own) }
  return connected.client
}

async function account(): Promise<LeetcodeAccount> {
  const own = await saved()
  if (!own) return { session: 'none' }
  if (checked && Date.now() - checked.at < CHECK_AGAIN_MS) return checked.account
  const { username } = own
  try {
    const user = await (await client()).whoAmI()
    checked = { at: Date.now(), account: user ? { session: 'on', ...user } : { session: 'expired', username } }
    return checked.account
  } catch (error) {
    return error instanceof SignedOut ? { session: 'expired', username } : { session: 'unchecked', username, problem: (error as Error).message }
  }
}

// What was copied can have the cookie's name in front and a semicolon behind.
const cleaned = (text: string) => text.trim().replace(/^(LEETCODE_SESSION|csrftoken)\s*[=:]\s*/i, '').replace(/^"|"?;?$/g, '')

async function connect(session: string, csrftoken: string): Promise<LeetcodeAccount> {
  const own = { session: cleaned(session), csrftoken: cleaned(csrftoken) }
  if (!own.session || !own.csrftoken) throw new Error('Both LEETCODE_SESSION and csrftoken are needed.')
  if (!/^[\x21-\x7e]+$/.test(own.session + own.csrftoken)) throw new Error('One of those has a space or an odd character in it. Copy it again.')
  const user = await clientFor(own)
    .whoAmI()
    .catch((error) => {
      if (error instanceof SignedOut) return null
      throw error
    })
  if (!user) throw new Error("LeetCode says that nobody is signed in with those. Copy both again from a browser where you're signed in.")
  await saveLeetcode(JSON.stringify({ ...own, ...user } satisfies Saved))
  checked = { at: Date.now(), account: { session: 'on', ...user } }
  return checked.account
}

async function disconnect() {
  await saveLeetcode(null)
  connected = checked = kept = null
  await patiently(() => rm(listFile(), { force: true }))
}

// ---- The list of problems, and what was done

type Kept = { username: string; list: ProblemList }

const listFile = () => join(app.getPath('userData'), 'leetcode-problems.json')
let kept: Kept | null = null
let fetching: Promise<Kept> | null = null
let standing: Standing | null = null

async function problems(again = false, onPage: (so: { got: number; total: number }) => void = () => {}): Promise<ProblemList> {
  const own = await saved()
  if (!own) throw new Error('Connect LeetCode first.')
  kept ??= await readJson<Kept | null>(listFile(), null)
  if (kept?.username !== own.username) kept = null
  if (kept && !again && Date.now() - Date.parse(kept.list.fetchedAt) < LIST_LASTS_MS) return kept.list
  fetching ??= fetchAll(own.username, onPage).finally(() => (fetching = null))
  return fetching.then(
    ({ list }) => list,
    (error) => {
      // Last week's is better than none.
      if (kept && !again) return kept.list
      throw error
    },
  )
}

async function fetchAll(username: string, onPage: (so: { got: number; total: number }) => void): Promise<Kept> {
  // Without a session that works, the list comes without what they solved.
  if ((await account()).session === 'expired') throw new SignedOut('Your LeetCode session has run out. Paste a new one.')
  kept = { username, list: await fetchList(await client(), username, kept?.list ?? null, onPage) }
  await writeJson(listFile(), kept)
  return kept
}

// Counted from the sessions every time, so that one whose folder was deleted doesn't count.
async function countUp(list: ProblemList): Promise<Standing> {
  const sessions = await sessionStore()
  const attempts = sessions.list().flatMap(({ id }) => {
    const record = readRecord(sessions.folder(id))
    return (record && attemptFrom(record, sessions.events(id))) ?? []
  })
  return (standing = standingFrom(attempts, list))
}

async function list(again: boolean, onPage: (so: { got: number; total: number }) => void): Promise<LeetcodeList> {
  const all = await problems(again, onPage)
  await countUp(all)
  const counts = new Map<string, number>()
  for (const topic of all.problems.flatMap((one) => one.topics)) counts.set(topic, (counts.get(topic) ?? 0) + 1)
  const topics = [...counts].map(([slug, count]) => ({ slug, name: all.topicNames[slug] ?? slug, count }))
  const place = (slug: string) => (CORE_TOPICS.includes(slug) ? CORE_TOPICS.indexOf(slug) : CORE_TOPICS.length)
  topics.sort((a, b) => place(a.slug) - place(b.slug) || a.name.localeCompare(b.name))
  return { total: all.problems.length, topics, fetchedAt: all.fetchedAt }
}

async function find(query: string): Promise<Problem[]> {
  const all = await problems()
  const { had } = standing ?? (await countUp(all))
  let found = findIn(all.problems, query)
  if (!found.length && query.trim()) {
    const known = new Set(all.problems.map(({ slug }) => slug))
    const newer = (await askFor(await client(), query)).filter(({ slug }) => !known.has(slug))
    if (newer.length) {
      all.problems.push(...newer)
      await writeJson(listFile(), kept)
      found = findIn(newer, query)
    }
  }
  return found.map((one) => ({ ...one, status: statusOf(one, had) }))
}

const hasPremium = async () => (await saved())?.premium ?? false

// ---- The interview

// Everything an interview needs, or why there can't be one. Nothing it says names a drawn problem.
export async function preparedProblem(which: Parameters<LeetcodeApi['open']>[0], setup: Setup): Promise<Room | Problems> {
  const now = await account()
  if (now.session === 'none') return ['Connect LeetCode first.']
  if (now.session === 'expired') return ['Your LeetCode session has run out. Paste a new one.']
  if (now.session === 'unchecked') return [now.problem]
  const leetcode = await client()
  const all = await problems()
  const chosen = await choose(leetcode, all, which, setup, now.premium)
  if (Array.isArray(chosen)) return chosen

  const key = (await readKey('anthropic'))!
  const record = await prepareInterview({ ...chosen, setup, models: createModels(key, (await readSettings()).models) })
  return { pack: record.pack, runner: judgeFor(record), keep: (folder) => saveRecord(folder, record) }
}

async function choose(leetcode: LeetcodeClient, all: ProblemList, which: Parameters<LeetcodeApi['open']>[0], { language }: Setup, premium: boolean) {
  if ('slug' in which) {
    const problem = all.problems.find(({ slug }) => slug === which.slug)
    if (!problem) return ['That problem is no longer in the list. Look it up again.']
    if (problem.premium && !premium) return ['LeetCode only shows that problem with Premium.']
    const fetched = await fetchProblem(leetcode, problem.slug, language)
    return fetched ? { problem, topic: topicOf(problem), fetched } : ['LeetCode has no starter code for that problem in this language. Pick another one.']
  }

  const standing = await countUp(all)
  let left = all.problems
  for (let i = 0; i < MOST_DRAWS; i++) {
    const drawn = drawFrom({ problems: left, standing, filter: which.filter, premium }, which.draw)
    if (!drawn) break
    // One that is gone, or that they can't see any more, may not come up every time from now on.
    const fetched = await fetchProblem(leetcode, drawn.problem.slug, language).catch((error) => {
      if (error instanceof Unusable) return null
      throw error
    })
    if (fetched) return { ...drawn, fetched }
    left = left.filter((one) => one !== drawn.problem)
  }
  return ['No problem that fits can be used in this language. Change the filters or the language.']
}

// The window asks for a new session when it hears of this, also in the middle of an interview.
let tellSignedOut = () => {}

// Always with the session that is saved now.
export function judgeFor(record: LeetcodeRecord, onSignedOut = () => {}) {
  const heard = (error: unknown) => {
    if (error instanceof SignedOut) {
      checked = null
      onSignedOut()
      tellSignedOut()
    }
    throw error
  }
  return createJudge({ run: async (...args) => (await client()).run(...args).catch(heard), submit: async (handed) => (await client()).submit(handed).catch(heard) }, record)
}

// ---- What the window may call

type Outside = {
  onListing(so: { got: number; total: number }): void
  onSignedOut(): void
  open: LeetcodeApi['open']
}

export function leetcodeCalls({ onListing, onSignedOut, open }: Outside): Omit<LeetcodeApi, 'onListing' | 'onSignedOut'> {
  tellSignedOut = onSignedOut
  return {
    account,
    connect,
    disconnect,
    list: (again) => list(again, onListing),
    async count(filter) {
      const all = await problems()
      return matching({ problems: all.problems, standing: standing ?? (await countUp(all)), filter, premium: await hasPremium() }).length
    },
    find,
    open,
    async problemOf(sessionId) {
      const sessions = await sessionStore()
      return sessions.report(sessionId) ? (readRecord(sessions.folder(sessionId))?.problem ?? null) : null
    },
    async showProblem(slug) {
      if (!/^[\w-]+$/.test(slug)) throw new Error('That is not a LeetCode problem.')
      await shell.openExternal(`https://leetcode.com/problems/${slug}/`)
    },
  }
}
