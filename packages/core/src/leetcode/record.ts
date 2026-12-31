import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SessionEvent } from '../session/types.ts'
import { TOO_SLOW } from './judge.ts'
import type { Attempt, LeetcodeRecord } from './types.ts'

const NAME = 'leetcode.json'

// Kept with the session, so that grading it later needs nothing from LeetCode or the model again, and
// so that deleting the session's folder takes it out of what was done.
export function saveRecord(folder: string, record: LeetcodeRecord): void {
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, NAME), JSON.stringify(record, null, 2))
}

// Null for a session that wasn't one of LeetCode's. One that is damaged must not take the whole list with it.
export function readRecord(folder: string): LeetcodeRecord | null {
  const file = join(folder, NAME)
  if (!existsSync(file)) return null
  const json = readFileSync(file, 'utf8')
  try {
    return JSON.parse(json)
  } catch {
    return null
  }
}

export function attemptFrom({ problem, topic }: LeetcodeRecord, events: SessionEvent[]): Attempt | null {
  const started = events.find((e) => e.type === 'started')
  if (!started) return null
  const handedIn = events.filter((e) => e.type === 'tests')
  const failures = (e: (typeof handedIn)[number]) => e.result.cases.filter((one) => one.status === 'fail')
  const accepted = handedIn.find((e) => e.result.built && !failures(e).length)
  const tried = handedIn.length > 0 || events.some((e) => e.type === 'run')
  return {
    problem,
    topic,
    at: Date.parse(started.date),
    minutes: (accepted ?? events.at(-1)!).at / 60_000,
    result: accepted ? 'solved' : tried ? 'failed' : 'skipped',
    tooSlow: handedIn.some((e) => failures(e).some(({ detail }) => detail.startsWith(TOO_SLOW))),
  }
}
