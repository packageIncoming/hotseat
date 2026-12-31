import { expect, test } from 'vitest'
import {
  attemptFrom,
  createJudge,
  createLeetcode,
  drawFrom,
  fetchList,
  fetchProblem,
  findIn,
  prepareInterview,
  standingFrom,
  type Attempt,
  type Filter,
  type Models,
  type Problem,
  type SessionEvent,
  type Setup,
} from '../src/index.ts'
import { SESSION, standIn } from './leetcode-stand-in.ts'

const DAY = 86_400_000
const everything: Filter = { topics: [], difficulties: [], acceptance: { from: 0, to: 100 }, rating: { from: null, to: null }, status: 'any' }

const connect = (fetch: typeof globalThis.fetch, session = SESSION) => createLeetcode({ session, userAgent: 'test', fetch, pace: 0 })

async function listed() {
  const site = standIn()
  const client = connect(site.fetch)
  return { site, client, list: await fetchList(client, 'someone', null, () => {}, site.fetch) }
}

// What the model would send back.
const answer = { about: 'How many jars', answer: 'Up to a hundred thousand.' }
const part = { say: 'Count the heavy ones.', answers: [answer], probes: [], check: { ask: 'What if none are?', expect: 'Zero.' } }
const models = {
  json: async () => ({ ...part, notes: 'One pass.', best: 'one pass, linear time', edges: 'an empty list', follow_up: part, key_terms: [] }),
} as unknown as Models

async function prepared(setup: Partial<Setup> = {}) {
  const { site, client, list } = await listed()
  const problem = list.problems[0]!
  const full: Setup = { language: 'javascript', minutes: null, statement: null, ...setup }
  const fetched = (await fetchProblem(client, problem.slug, full.language))!
  const record = await prepareInterview({ problem, topic: 'array', setup: full, fetched, models })
  return { site, client, record, judge: createJudge(client, record) }
}

test('the session goes to leetcode.com and nowhere else, and no error repeats it', async () => {
  const { site } = await listed()
  const with_it = site.asked.filter(({ init }) => JSON.stringify(init).includes(SESSION.session))
  expect(new Set(with_it.map(({ url }) => new URL(url).origin))).toEqual(new Set(['https://leetcode.com']))
  expect(with_it.every(({ init }) => init.redirect === 'manual')).toBe(true)

  const secret = `LEETCODE_SESSION=${SESSION.session}; csrftoken=${SESSION.csrftoken}`
  const replies: [RegExp, () => Response | Promise<Response>][] = [
    [/run out/, () => Response.json({ detail: secret }, { status: 403 })],
    [/run out/, () => new Response(null, { status: 302, headers: { location: 'https://elsewhere.example/' } })],
    [/check for bots/, () => new Response(`<html>${secret}</html>`)],
    [/limiting/, () => new Response(secret, { status: 429 })],
    [/It said: no/, () => Response.json({ errors: [{ message: `no ${secret}` }] })],
    [/can't|isn't one that Hotseat knows/, () => Response.json({ data: { userStatus: 7 } })],
    [/internet connection/, () => Promise.reject(new TypeError(`bad header ${secret}`))],
  ]
  for (const [what, reply] of replies) {
    const error: Error = await connect(async () => reply()).whoAmI().then(() => new Error('it worked'), (e) => e)
    expect(error.message).toMatch(what)
    expect(`${error.stack}${JSON.stringify(error)}`).not.toContain(SESSION.session)
    expect(`${error.stack}${JSON.stringify(error)}`).not.toContain(SESSION.csrftoken)
  }
})

test('a change in what is not needed breaks nothing, and one in what is needed says so', async () => {
  const site = standIn()
  // Every answer of LeetCode's, as a text that can be changed on its way.
  const changed = (from: RegExp, to: string) =>
    connect(async (url, init) => {
      const reply = await site.fetch(url, init)
      return new Response((await reply.text()).replace(from, to), reply)
    })
  const [first] = (await changed(/"(acRate|isPaidOnly|status)":[^,]+/g, '"$1":{"new":1}').page(0, 100)).rows
  expect(first).toMatchObject({ title: 'Heavy Jars', isPaidOnly: false })
  expect((await changed(/"difficulty":"Easy"/, '"difficulty":"Brutal"').page(0, 100)).rows).toHaveLength(5)
  await expect(changed(/"titleSlug"/g, '"slug"').page(0, 100)).rejects.toThrow('changed how its site works')

  const handed = { slug: 'heavy-jars', questionId: '9001', language: 'javascript' as const, code: 'var solve = (jars, k) => jars.length' }
  expect(await changed(/"compare_result":"\d+"/, '"compare_result":7').run(handed, '[4,9,2]\n3')).toMatchObject({ correct_answer: false })
  await expect(changed(/"status_code"/, '"verdict"').submit(handed)).rejects.toThrow('changed how its site works')
})

test('a problem is found by number, name or link', async () => {
  const { problems } = (await listed()).list
  for (const query of ['103', 'ferry queue', 'https://leetcode.com/problems/ferry-queue/description/', 'ferry']) {
    expect(findIn(problems, query)[0]?.title).toBe('Ferry Queue')
  }
  expect(findIn(problems, 'nothing like it')).toEqual([])
})

test('a draw keeps to the filters, and never gives a premium problem to someone without premium', async () => {
  const { list } = await listed()
  const standing = standingFrom([], list)
  const drawn = (filter: Partial<Filter>, had = standing) =>
    new Set(
      Array.from({ length: 60 }, () => drawFrom({ problems: list.problems, standing: had, filter: { ...everything, ...filter }, premium: false }, 'any')?.problem.title),
    )
  expect(drawn({ status: 'new' })).toEqual(new Set(['Heavy Jars', 'Ferry Queue', 'Quiet Bridges', 'Salt Maze']))
  expect(drawn({ status: 'solved' })).toEqual(new Set(['Lantern Rows']))
  expect(drawn({ topics: ['graph'] })).toEqual(new Set(['Quiet Bridges', 'Salt Maze']))
  expect(drawn({ difficulties: ['Medium'], acceptance: { from: 40, to: 60 } })).toEqual(new Set(['Ferry Queue']))
  expect(drawn({ rating: { from: 1300, to: 1330 } })).toEqual(new Set(['Quiet Bridges']))
  expect(drawn({ topics: ['tree'] })).toEqual(new Set([undefined]))

  const skipped = standingFrom([went(list.problems[0]!, 'skipped', 0)], list)
  expect(drawn({ status: 'new' }, skipped)).not.toContain('Heavy Jars')
})

const went = (problem: Problem, result: Attempt['result'], at: number): Attempt => ({ problem, topic: problem.topics[0]!, at, minutes: 10, result, tooSlow: false })

test('what they need most is a failed problem once its days are up, else the topic they are weakest in', async () => {
  const { list } = await listed()
  const [jars, , ferry, bridges, , maze] = list.problems as [Problem, Problem, Problem, Problem, Problem, Problem]
  const need = (attempts: Attempt[], day: number, filter: Partial<Filter> = {}) =>
    drawFrom(
      { problems: list.problems, standing: standingFrom(attempts, list), filter: { ...everything, status: 'new', ...filter }, premium: false },
      'need',
      day * DAY,
      () => 0,
    )?.problem.title

  const failed = [went(bridges, 'failed', 0)]
  expect(need(failed, 2)).not.toBe('Quiet Bridges')
  expect(need(failed, 8)).toBe('Quiet Bridges')
  expect(need([...failed, went(bridges, 'failed', 8 * DAY)], 30)).not.toBe('Quiet Bridges')

  const both = { topics: ['array', 'graph'] }
  const strongArrays = [went({ ...jars, slug: 'other' }, 'solved', 0)]
  expect([bridges.title, maze.title]).toContain(need(strongArrays, 0, both))
  const strongGraphs = [went({ ...bridges, slug: 'other' }, 'solved', 0)]
  expect([jars.title, ferry.title]).toContain(need(strongGraphs, 0, both))
})

test('Run tries the inputs in the file, and only being done submits', async () => {
  const { site, judge, record } = await prepared()
  const main = record.pack.meta.code!.open
  const inputs = record.pack.files['inputs.txt']!
  let shown = ''
  const run = (code: string, text = inputs) => judge.run({ [main]: code, 'inputs.txt': text }, (chunk) => (shown += chunk))
  const good = 'var solve = (jars, k) => jars.filter((jar) => jar > k).length'
  const wrong = 'var solve = (jars, k) => jars.filter((jar) => jar >= k).length'

  expect((await run(good)).ok).toBe(true)
  expect((await run(wrong)).ok).toBe(true)
  shown = ''
  const own = await run(wrong, `${inputs}[3,3]\n3\n`)
  expect(own).toMatchObject({ ok: false, phase: 'run' })
  expect(shown).toContain('jars = [3,3]')
  expect(shown).toMatch(/Got: 2\n\s+Expected: 0/)
  expect(await run('var solve = (')).toMatchObject({ ok: false, phase: 'build' })
  expect(site.submitted).toEqual([])

  const first = await judge.test({ [main]: wrong }, 'problem', new Set())
  expect(first.cases).toMatchObject([{ status: 'pass', try: "2 of LeetCode's 4 tests" }, { status: 'fail', try: 'jars = [3,3], k = 3' }])
  expect((await judge.test({ [main]: good }, 'problem', new Set())).cases).toMatchObject([{ status: 'pass' }])
  expect(await judge.test({ [main]: 'var solve = (' }, 'problem', new Set())).toMatchObject({ built: false })
  expect(site.submitted).toHaveLength(3)

  const events = (result: typeof first): SessionEvent[] => [
    { at: 0, type: 'started', packId: 'leetcode', packHash: '', personaId: 'x', date: '2026-01-01T00:00:00Z' },
    { at: 9 * 60_000, type: 'tests', stageId: 'problem', result },
  ]
  expect(attemptFrom(record, events(first))).toMatchObject({ result: 'failed', minutes: 9 })
  expect(attemptFrom(record, events(first).slice(0, 1))).toMatchObject({ result: 'skipped' })
})

test('nothing that is shown or said during the interview names the problem', async () => {
  for (const statement of ['shown', 'spoken'] as const) {
    const { pack } = (await prepared({ statement })).record
    const { opening, closing } = pack.meta
    const out = [opening, closing, ...Object.keys(pack.files), ...Object.values(pack.files)]
    for (const stage of pack.stages) out.push(stage.title, stage.say, stage.check.ask, stage.statement ?? '')
    expect(out.join('\n')).not.toMatch(/heavy jars|heavy-jars|\b101\b|leetcode/i)
    expect(pack.stages.some((stage) => stage.statement)).toBe(statement === 'shown')
    // The report does.
    expect(pack.meta.title).toBe('101. Heavy Jars')
  }
})
