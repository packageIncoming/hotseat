import { appendFileSync, close, closeSync, existsSync, fsync, mkdirSync, openSync, readdirSync, readFileSync, readSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, sep } from 'node:path'
import { fileTrouble, patientlyNow, replaceFile } from '../files.ts'
import { isOpen, scoreOfDay } from '../onsite/plan.ts'
import type { Onsite, Scorecard } from '../onsite/types.ts'
import type { Paid } from '../models/paid.ts'
import type { SessionPatterns } from '../progress/types.ts'
import { rematchMarkdown } from '../rematch/markdown.ts'
import type { Rematch } from '../rematch/types.ts'
import type { SessionEvent, Unheard } from '../session/types.ts'
import { reportMarkdown, transcriptMarkdown } from './markdown.ts'
import { onThisScale, SCALE, worth } from './score.ts'
import type { AreaGrade, Report } from './types.ts'

// The title comes with the report, and a report can be without a score. For a round of an onsite that is
// still going, none of it comes before the last round, wherever sessions are listed.
// `old` is a report from before grading got stricter, whose score is not to be held against newer ones.
export type SessionSummary = { id: string; graded: boolean; old: boolean; packTitle: string | null; date: string; score: number | null }

type Started = Extract<SessionEvent, { type: 'started' }>

export type Store = {
  // Picks a folder name. Nothing is written until the first event.
  create(): string
  // Throws when it can't be written. It is in memory then, and read from there, until `flush` or the next one writes it.
  append(id: string, event: SessionEvent): void
  flush(id: string): void
  events(id: string): SessionEvent[]
  started(id: string): Started | null
  report(id: string): Report | null
  saveReport(id: string, report: Report): void
  // Null until they have been read from the report.
  patterns(id: string): SessionPatterns | null
  savePatterns(id: string, patterns: SessionPatterns): void
  // Sound of theirs that has yet to be turned into words. Null when there is none, and saving null forgets it.
  unheard(id: string): Unheard | null
  saveUnheard(id: string, sound: Unheard | null): void
  // Puts what was said in it in its place.
  saveHeard(id: string, said: SessionEvent[]): void
  // What the grader has sent so far. A saved report forgets it.
  paid(id: string): Paid
  savePaid(id: string, paid: Paid | null): void
  // Null when the interviewer wasn't after anything.
  rematch(id: string): Rematch | null
  // Saved when the session starts, and again once it has been gone over, after the report.
  saveRematch(id: string, rematch: Rematch): void
  list(): SessionSummary[]
  // Newest first. Each has a folder next to the sessions it ties together.
  onsites(): Onsite[]
  saveOnsite(onsite: Onsite): void
  scorecard(onsiteId: string): Scorecard | null
  saveScorecard(onsiteId: string, scorecard: Scorecard): void
  folder(id: string): string
}

// New ones go into `dir`. Those in `other` are there as well.
export function openStore(dir: string, other?: string): Store {
  function folder(id: string): string {
    if (!id || id !== basename(id) || id.startsWith('.')) throw new Error(`Not a session: ${id}`)
    return other && !existsSync(join(dir, id)) && existsSync(join(other, id)) ? join(other, id) : join(dir, id)
  }

  function append(id: string, event: SessionEvent): void {
    const file = join(folder(id), 'events.jsonl')
    unwritten.set(file, `${unwritten.get(file) ?? '\n'}${JSON.stringify(event)}\n`)
    if (event.type !== 'ended') return flush(id)
    // The app can be closing, so there may be no later.
    patientlyNow(() => flush(id))
    writeReadable(id)
  }

  function flush(id: string): void {
    const file = join(folder(id), 'events.jsonl')
    const text = unwritten.get(file)
    if (!text) return
    try {
      mkdirSync(dirname(file), { recursive: true })
      addTo(file, existsSync(file) ? text : text.trimStart())
      unwritten.set(file, '')
    } catch (error) {
      unwritten.set(file, `\n${text.trimStart()}`)
      throw error
    }
  }

  function events(id: string): SessionEvent[] {
    const file = join(folder(id), 'events.jsonl')
    const left = unwritten.get(file) ?? ''
    const all: SessionEvent[] = []
    // A line can be there twice when it was written and the ones after it weren't.
    for (const line of new Set(`${left && !existsSync(file) ? '' : readFileSync(file, 'utf8')}\n${left}`.split('\n'))) {
      try {
        all.push(parse(line))
      } catch {
        // Empty, or cut off by a crash or a full disk. What comes after it is whole again.
      }
    }
    return all
  }

  // The first event. The rest of the file can be long, and the lists need this from every session.
  function started(id: string): Started | null {
    const file = join(folder(id), 'events.jsonl')
    try {
      const top = `${existsSync(file) ? topOf(file) : ''}\n${unwritten.get(file) ?? ''}`
      return top.split('\n').flatMap(ifStarted)[0] ?? null
    } catch {
      return null
    }
  }

  function report(id: string): Report | null {
    const found = read(id, 'report.json', ({ packTitle, score, date, areas, stages, bugs, neverAsked }) =>
      typeof packTitle === 'string' && isScore(score) && isDate(date) && [areas, stages, bugs, neverAsked].every(isList) && areas.every(({ level }: AreaGrade) => worth(level) !== undefined))
    return found && onThisScale(found)
  }

  function patterns(id: string): SessionPatterns | null {
    return read(id, 'patterns.json', ({ patterns }) => isList(patterns))
  }

  function savePatterns(id: string, found: SessionPatterns): void {
    write(id, 'patterns.json', found)
  }

  // What says that it is there comes last, and goes first.
  function saveUnheard(id: string, sound: Unheard | null): void {
    const file = join(folder(id), 'unheard')
    patientlyNow(() => rmSync(`${file}.json`, { force: true }))
    if (!sound) return patientlyNow(() => rmSync(`${file}.pcm`, { force: true }))
    const { pcm, ...about } = sound
    patientlyNow(() => writeFileSync(`${file}.pcm`, pcm))
    write(id, 'unheard.json', about)
  }

  function unheard(id: string): Unheard | null {
    const about = read(id, 'unheard.json', ({ from }) => Number.isFinite(from))
    const pcm = join(folder(id), 'unheard.pcm')
    return about && existsSync(pcm) ? { ...about, pcm: readFileSync(pcm) } : null
  }

  function saveHeard(id: string, said: SessionEvent[]): void {
    const file = join(folder(id), 'events.jsonl')
    const left = unwritten.get(file)
    unwritten.set(file, `${left ?? '\n'}${said.map((event) => `${JSON.stringify(event)}\n`).join('')}`)
    try {
      patientlyNow(() => flush(id))
    } catch (error) {
      // The sound is still there, and would be heard twice.
      if (left) unwritten.set(file, left)
      else unwritten.delete(file)
      throw new Error(`What you said last couldn't be saved. ${fileTrouble(error)}`)
    }
    saveUnheard(id, null)
    writeReadable(id)
  }

  const paid = (id: string): Paid => paidFor.get(join(folder(id), 'paid.json')) ?? read(id, 'paid.json', () => true) ?? {}

  function savePaid(id: string, paid: Paid | null): void {
    const file = join(folder(id), 'paid.json')
    if (paid) paidFor.set(file, paid)
    else paidFor.delete(file)
    // On a full disk it is there for as long as the app runs.
    quietly(() => (paid ? write(id, 'paid.json', paid) : rmSync(file, { force: true })))
  }

  function rematch(id: string): Rematch | null {
    return read(id, 'rematch.json', ({ targets, found }) => isList(targets) && (found === null || isList(found)))
  }

  function saveRematch(id: string, rematch: Rematch): void {
    write(id, 'rematch.json', rematch)
    if (rematch.found) savePaid(id, null)
    if (rematch.found) quietly(() => appendFileSync(join(folder(id), 'report.md'), `\n${rematchMarkdown(rematch.found!)}`))
  }

  // One that is damaged counts as missing, so it hides nothing else and can be made again.
  function read(id: string, name: string, whole: (found: any) => boolean) {
    const file = join(folder(id), name)
    if (!existsSync(file)) return null
    let json: string
    try {
      json = readFileSync(file, 'utf8')
    } catch (error) {
      throw new Error(`${file} can't be read. ${fileTrouble(error)}`)
    }
    try {
      const found = parse(json)
      return whole(found) ? found : null
    } catch {
      return null
    }
  }

  const write = (id: string, name: string, value: unknown) => replaceFile(join(folder(id), name), JSON.stringify(value, null, 2))

  function saveReport(id: string, graded: Report): void {
    if (report(id)) throw new Error('This session already has a report. A session is graded once.')
    // Nothing more is added after this, so the end of the interview would be gone with the app.
    patientlyNow(() => flush(id))
    // They are there since the end of the interview, unless it crashed, and people write in them.
    if (!existsSync(join(folder(id), 'transcript.md'))) writeReadable(id)
    copy(join(folder(id), 'report.md'), reportMarkdown(graded))
    // Last, since report.json is what marks a session as graded.
    write(id, 'report.json', graded)
    savePaid(id, null)
    quietly(() => saveUnheard(id, null))
  }

  function writeReadable(id: string): void {
    const all = events(id)
    copy(join(folder(id), 'transcript.md'), transcriptMarkdown(all))
    const code = join(folder(id), 'code')
    const last = new Map(all.filter((e) => e.type === 'code').map((e) => [join(code, e.path), e.text]))
    for (const [file, text] of last) if (file.startsWith(code + sep)) copy(file, text)
  }

  // Only to look at, and it must not cost them the report. A file can be open in another program, or have
  // a name that this system can't have, like aux.hpp on Windows.
  const copy = (file: string, text: string) => quietly(() => replaceFile(file, text, undefined, 5))

  // Newest first.
  function inside(): string[] {
    let names: string[]
    try {
      names = readdirSync(dir)
    } catch (error) {
      throw new Error(`Your sessions folder can't be opened: ${dir}. ${fileTrouble(error)}`)
    }
    const others = (other && quietly(() => readdirSync(other))) || []
    return [...new Set([...names, ...others])].filter((name) => !name.startsWith('.')).sort().reverse()
  }

  // One of these that nobody may look into. It would silently be gone from the list.
  const isClosed = (id: string) => dateOf(id) !== null && !id.endsWith(ONSITE) && quietly(() => readdirSync(folder(id))) === null

  function list(): SessionSummary[] {
    const sealed = new Set(onsites().filter((one) => isOpen(one)).flatMap(({ rounds }) => rounds.map(({ sessionId }) => sessionId)))
    return inside()
      .filter((id) => existsSync(join(folder(id), 'events.jsonl')) || isClosed(id))
      .flatMap((id): SessionSummary[] => {
        // One that another program is holding must not take the list with it. Opening it says so.
        const graded = sealed.has(id) ? null : quietly(() => report(id))
        if (graded) return [{ id, graded: true, old: graded.scale !== SCALE, packTitle: graded.packTitle, date: graded.date, score: graded.score }]
        const date = started(id)?.date ?? dateOf(id)
        return date ? [{ id, graded: false, old: false, packTitle: null, date, score: null }] : []
      })
  }

  function onsites(): Onsite[] {
    return inside()
      .filter((id) => id.endsWith(ONSITE))
      .flatMap((id): Onsite[] => quietly(() => read(id, 'onsite.json', (one) => one.id === id && isDate(one.date) && isList(one.rounds) && one.rounds.length > 0)) ?? [])
  }

  function saveOnsite(onsite: Onsite): void {
    write(onsite.id, 'onsite.json', onsite)
  }

  function scorecard(onsiteId: string): Scorecard | null {
    const found: Scorecard | null = read(onsiteId, 'scorecard.json', ({ score, rounds, repeated }) => isScore(score) && isList(rounds) && isList(repeated))
    if (!found || found.scale === SCALE) return found
    // From the reports as they read now. A round whose report is gone has only its old score, which says nothing any more.
    const rounds = found.rounds.map((round) => ({ ...round, score: quietly(() => report(round.sessionId))?.score ?? null }))
    return { ...found, rounds, score: scoreOfDay(rounds) }
  }

  function saveScorecard(onsiteId: string, card: Scorecard): void {
    write(onsiteId, 'scorecard.json', card)
  }

  function create(): string {
    const name = nameOf(new Date())
    // The clock can have been put back.
    for (let n = 1; ; n++) {
      const id = n === 1 ? name : `${name}-${n}`
      if (!existsSync(folder(id)) && !existsSync(folder(id + ONSITE))) return id
    }
  }

  return { create, append, flush, events, started, report, saveReport, unheard, saveUnheard, saveHeard, paid, savePaid, patterns, savePatterns, rematch, saveRematch, list, onsites, saveOnsite, scorecard, saveScorecard, folder }
}

// How the folder of an onsite ends. In front of it is a name from create().
export const ONSITE = '_onsite'

// Sessions from before December 31, 2026 say style where it now says persona, and Rude had another name.
const RENAMED: Record<string, string> = { asshole: 'rude', Asshole: 'Rude' }
function parse(json: string) {
  const { styleId, styleName, ...rest } = JSON.parse(json)
  return {
    ...(styleId && { personaId: RENAMED[styleId] ?? styleId }),
    ...(styleName && { personaName: RENAMED[styleName] ?? styleName }),
    ...rest,
  }
}

// What still has to be written, by file. It starts on a new line when half of one can be at the end of the file,
// from a full disk or from before a crash. For every store, so that a session can be graded while its last
// lines are only here.
const unwritten = new Map<string, string>()
const paidFor = new Map<string, Paid>()

// Onto the disk itself, or a power cut takes the last half minute with it. That part isn't waited for,
// since the interview goes on in the same process.
function addTo(file: string, text: string): void {
  const open = openSync(file, 'a')
  try {
    writeFileSync(open, text)
  } catch (error) {
    closeSync(open)
    throw error
  }
  fsync(open, () => close(open, () => {}))
}

// More bytes than the first line ever has.
const TOP = 16_384
function topOf(file: string): string {
  const open = openSync(file, 'r')
  try {
    const bytes = Buffer.alloc(TOP)
    return bytes.toString('utf8', 0, readSync(open, bytes))
  } finally {
    closeSync(open)
  }
}

function ifStarted(line: string): Started | [] {
  try {
    const event = parse(line)
    return event.type === 'started' && isDate(event.date) ? event : []
  } catch {
    return []
  }
}

const isList = (value: unknown) => Array.isArray(value) && value.every((one) => typeof one === 'object' && one !== null)
const isScore = (value: unknown) => value === null || Number.isFinite(value)
const isDate = (value: unknown) => typeof value === 'string' && !Number.isNaN(Date.parse(value))

function quietly<T>(work: () => T): T | null {
  try {
    return work()
  } catch {
    return null
  }
}

// Sorts by time and reads as one, like 2026-12-30_14-05-33. It goes to the window, so it doesn't say
// which pack it was.
function nameOf(now: Date): string {
  const [year, ...rest] = [now.getFullYear(), now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds()]
  const [month, day, hour, minute, second] = rest.map((n) => String(n).padStart(2, '0'))
  return `${year}-${month}-${day}_${hour}-${minute}-${second}`
}

// For one whose first line is damaged. Without a date it would silently be gone from the list.
function dateOf(id: string): string | null {
  const [, day, hour, minute, second] = /^(\d{4}-\d\d-\d\d)_(\d\d)-(\d\d)-(\d\d)/.exec(id) ?? []
  const date = `${day}T${hour}:${minute}:${second}`
  return isDate(date) ? new Date(date).toISOString() : null
}
