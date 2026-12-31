import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, sep } from 'node:path'
import { isOpen } from '../onsite/plan.ts'
import type { Onsite, Scorecard } from '../onsite/types.ts'
import type { SessionPatterns } from '../progress/types.ts'
import { rematchMarkdown } from '../rematch/markdown.ts'
import type { Rematch } from '../rematch/types.ts'
import type { SessionEvent } from '../session/types.ts'
import { reportMarkdown, transcriptMarkdown } from './markdown.ts'
import type { Report } from './types.ts'

// The title comes with the report. For a round of an onsite that is still going, neither title nor score
// comes before the last round, wherever sessions are listed.
export type SessionSummary = { id: string; packTitle: string | null; date: string; score: number | null }

type Started = Extract<SessionEvent, { type: 'started' }>

export type Store = {
  // Picks a folder name. Nothing is written until the first event.
  create(): string
  append(id: string, event: SessionEvent): void
  events(id: string): SessionEvent[]
  started(id: string): Started | null
  report(id: string): Report | null
  saveReport(id: string, report: Report): void
  // Null until they have been read from the report.
  patterns(id: string): SessionPatterns | null
  savePatterns(id: string, patterns: SessionPatterns): void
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

// More bytes than the first line ever has.
const FIRST_LINE = 4096

export function openStore(dir: string): Store {
  function folder(id: string): string {
    if (!id || id !== basename(id) || id.startsWith('.')) throw new Error(`Not a session: ${id}`)
    return join(dir, id)
  }

  function append(id: string, event: SessionEvent): void {
    const home = folder(id)
    mkdirSync(home, { recursive: true })
    appendFileSync(join(home, 'events.jsonl'), `${JSON.stringify(event)}\n`)
    if (event.type === 'ended') writeReadable(id)
  }

  function events(id: string): SessionEvent[] {
    const all: SessionEvent[] = []
    for (const line of readFileSync(join(folder(id), 'events.jsonl'), 'utf8').split('\n')) {
      try {
        all.push(parse(line))
      } catch {
        // The file is only ever added to, so a line that doesn't parse is where it ends:
        // the empty string after the last newline, or a line cut off by a crash.
        break
      }
    }
    return all
  }

  // The first event, without going through all the others. Lists need it from every session, and an
  // hour of one is close to a megabyte.
  function started(id: string): Started | null {
    const start = Buffer.alloc(FIRST_LINE)
    try {
      const file = openSync(join(folder(id), 'events.jsonl'), 'r')
      try {
        return parse(start.toString('utf8', 0, readSync(file, start)).split('\n', 1)[0]!)
      } finally {
        closeSync(file)
      }
    } catch {
      return null
    }
  }

  function report(id: string): Report | null {
    return read(id, 'report.json')
  }

  function patterns(id: string): SessionPatterns | null {
    return read(id, 'patterns.json')
  }

  function savePatterns(id: string, found: SessionPatterns): void {
    write(id, 'patterns.json', found)
  }

  function rematch(id: string): Rematch | null {
    return read(id, 'rematch.json')
  }

  function saveRematch(id: string, rematch: Rematch): void {
    if (rematch.found) appendFileSync(join(folder(id), 'report.md'), `\n${rematchMarkdown(rematch.found)}`)
    write(id, 'rematch.json', rematch)
  }

  // One that is damaged counts as missing, so it hides nothing else and can be made again.
  function read(id: string, name: string) {
    const file = join(folder(id), name)
    if (!existsSync(file)) return null
    const json = readFileSync(file, 'utf8')
    try {
      return parse(json)
    } catch {
      return null
    }
  }

  // In one step, so that a file that is there is whole.
  function write(id: string, name: string, value: unknown): void {
    const file = join(folder(id), name)
    writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 2))
    renameSync(`${file}.tmp`, file)
  }

  function saveReport(id: string, graded: Report): void {
    if (report(id)) throw new Error('This session already has a report. A session is graded once.')
    const home = folder(id)
    writeReadable(id)
    writeFileSync(join(home, 'report.md'), reportMarkdown(graded))
    // Last, since report.json is what marks a session as graded.
    write(id, 'report.json', graded)
  }

  function writeReadable(id: string): void {
    const home = folder(id)
    const all = events(id)
    writeFileSync(join(home, 'transcript.md'), transcriptMarkdown(all))
    const code = join(home, 'code')
    const last = new Map(all.filter((e) => e.type === 'code').map((e) => [join(code, e.path), e.text]))
    for (const [file, text] of last) {
      if (!file.startsWith(code + sep)) continue
      try {
        mkdirSync(dirname(file), { recursive: true })
        writeFileSync(file, text)
      } catch {
        // Only a copy to look at. A name this system can't have, like aux.hpp on Windows, must not
        // cost them the report.
      }
    }
  }

  function list(): SessionSummary[] {
    if (!existsSync(dir)) return []
    const sealed = new Set(onsites().filter((one) => isOpen(one)).flatMap(({ rounds }) => rounds.map(({ sessionId }) => sessionId)))
    return readdirSync(dir)
      .filter((id) => existsSync(join(dir, id, 'events.jsonl')))
      .sort()
      .reverse()
      .flatMap((id): SessionSummary[] => {
        const graded = sealed.has(id) ? null : report(id)
        if (graded) return [{ id, packTitle: graded.packTitle, date: graded.date, score: graded.score }]
        const date = started(id)?.date
        return date ? [{ id, packTitle: null, date, score: null }] : []
      })
  }

  function onsites(): Onsite[] {
    if (!existsSync(dir)) return []
    return readdirSync(dir)
      .filter((id) => id.endsWith(ONSITE))
      .sort()
      .reverse()
      .flatMap((id): Onsite[] => read(id, 'onsite.json') ?? [])
  }

  function saveOnsite(onsite: Onsite): void {
    mkdirSync(folder(onsite.id), { recursive: true })
    write(onsite.id, 'onsite.json', onsite)
  }

  function scorecard(onsiteId: string): Scorecard | null {
    return read(onsiteId, 'scorecard.json')
  }

  function saveScorecard(onsiteId: string, card: Scorecard): void {
    write(onsiteId, 'scorecard.json', card)
  }

  return { create, append, events, started, report, saveReport, patterns, savePatterns, rematch, saveRematch, list, onsites, saveOnsite, scorecard, saveScorecard, folder }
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

// Sorts by time and reads as one, like 2026-12-30_14-05-33. It goes to the window, so it doesn't say
// which pack it was.
function create(): string {
  const now = new Date()
  const [year, ...rest] = [now.getFullYear(), now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds()]
  const [month, day, hour, minute, second] = rest.map((n) => String(n).padStart(2, '0'))
  return `${year}-${month}-${day}_${hour}-${minute}-${second}`
}
