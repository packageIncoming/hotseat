import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, sep } from 'node:path'
import type { SessionEvent } from '../session/types.ts'
import { reportMarkdown, transcriptMarkdown } from './markdown.ts'
import type { Report } from './types.ts'

export type SessionSummary = { id: string; packTitle: string; date: string; score: number | null }

export type Store = {
  // Picks a folder name. Nothing is written until the first event.
  create(packId: string): string
  append(id: string, event: SessionEvent): void
  events(id: string): SessionEvent[]
  report(id: string): Report | null
  saveReport(id: string, report: Report): void
  list(): SessionSummary[]
  folder(id: string): string
}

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
        all.push(JSON.parse(line))
      } catch {
        // The file is only ever added to, so a line that doesn't parse is where it ends:
        // the empty string after the last newline, or a line cut off by a crash.
        break
      }
    }
    return all
  }

  function report(id: string): Report | null {
    const file = join(folder(id), 'report.json')
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null
  }

  function saveReport(id: string, graded: Report): void {
    if (report(id)) throw new Error('This session already has a report. A session is graded once.')
    const home = folder(id)
    writeReadable(id)
    writeFileSync(join(home, 'report.md'), reportMarkdown(graded))
    // Last and in one step, since report.json is what marks a session as graded.
    writeFileSync(join(home, 'report.json.tmp'), JSON.stringify(graded, null, 2))
    renameSync(join(home, 'report.json.tmp'), join(home, 'report.json'))
  }

  function writeReadable(id: string): void {
    const home = folder(id)
    const all = events(id)
    writeFileSync(join(home, 'transcript.md'), transcriptMarkdown(all))
    const code = join(home, 'code')
    const last = new Map(all.filter((e) => e.type === 'code').map((e) => [join(code, e.path), e.text]))
    for (const [file, text] of last) {
      if (!file.startsWith(code + sep)) continue
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, text)
    }
  }

  function list(): SessionSummary[] {
    if (!existsSync(dir)) return []
    return readdirSync(dir)
      .filter((id) => existsSync(join(dir, id, 'events.jsonl')))
      .sort()
      .reverse()
      .flatMap((id): SessionSummary[] => {
        const graded = report(id)
        if (graded) return [{ id, packTitle: graded.packTitle, date: graded.date, score: graded.score }]
        const started = events(id).find((e) => e.type === 'started')
        return started ? [{ id, packTitle: started.packId, date: started.date, score: null }] : []
      })
  }

  return { create, append, events, report, saveReport, list, folder }
}

// Sorts by time and reads as one, like 2026-12-30_14-05-33_order-book.
function create(packId: string): string {
  const now = new Date()
  const [year, ...rest] = [now.getFullYear(), now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds()]
  const [month, day, hour, minute, second] = rest.map((n) => String(n).padStart(2, '0'))
  return `${year}-${month}-${day}_${hour}-${minute}-${second}_${packId}`
}
