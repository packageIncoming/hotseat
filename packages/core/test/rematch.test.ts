import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import type { Models } from '../src/models/types.ts'
import type { Pack } from '../src/pack/schema.ts'
import type { Topic } from '../src/progress/types.ts'
import { judgeTargets } from '../src/rematch/judge.ts'
import { pickTargets } from '../src/rematch/pick.ts'
import { withRematch } from '../src/rematch/settle.ts'
import type { Target } from '../src/rematch/types.ts'
import { openStore } from '../src/report/store.ts'
import type { Report } from '../src/report/types.ts'
import type { SessionEvent } from '../src/session/types.ts'

const date = '2027-01-02T10:00:00.000Z'
const pack = {
  meta: { title: 'Book', type: 'technical', minutes: 30, statement: 'spoken' },
  interviewer: 'Notes.',
  rubric: { areas: [] },
  stages: [],
  files: {},
} as unknown as Pack
const report: Report = {
  packTitle: 'Book', personaName: 'Direct', date, minutes: 30, why: 'finished', score: 5, summary: 'One. Two.',
  areas: [], stages: [], bugs: [], neverAsked: [], fix: 'Test it.',
}

const topic = (name: string): Topic => ({
  name, kind: 'habit', slipped: 1, handled: 0, improving: false,
  moments: [{ sessionId: 's', packTitle: 'Old', date, outcome: 'slipped', what: `Missed ${name}.`, evidence: [] }],
})
const target = (name: string): Target => ({ name, kind: 'habit', last: { date, outcome: 'slipped', what: 'Missed it.' }, moment: 'm', setup: 's', holding: 'h' })

function scripted(...replies: unknown[]): Models & { calls: number } {
  return {
    calls: 0,
    stream: () => {
      throw new Error('not used')
    },
    async json(_role, _prompt, schema) {
      return schema.parse(replies[this.calls++])
    },
  }
}

test('at most three real weak points are picked, and nothing is asked when there are none', async () => {
  const plan = { moment: 'm', setup: 's', holding: 'h' }
  const models = scripted({ targets: ['Made up', 'A', 'a', 'B', 'C', 'D'].map((name) => ({ name, ...plan })) })
  const targets = await pickTargets({ pack, weak: ['A', 'B', 'C', 'D'].map(topic), models })
  expect(targets.map((t) => [t.name, t.last.what])).toEqual([['A', 'Missed A.'], ['B', 'Missed B.'], ['C', 'Missed C.']])
  expect(await pickTargets({ pack, weak: [], models })).toEqual([])
  expect(models.calls).toBe(1)
})

test('holding up or slipping needs a real quote, and counts once in progress', async () => {
  const events: SessionEvent[] = [
    { at: 1000, type: 'said', id: 's1', who: 'you', text: 'let me try an empty one first', unprompted: false, cutShort: false },
    { at: 2000, type: 'said', id: 's2', who: 'interviewer', text: 'how fast is it', unprompted: false, cutShort: false },
  ]
  const point = (outcome: string, from: string, quote: string) => ({ evidence: [{ from, quote }], what: 'What.', outcome, compared: 'Better.' })
  const reply = { p1: point('handled', 's1', 'try an empty one'), p2: point('slipped', 's2', 'how fast is it'), p3: { ...point('never came up', '', ''), evidence: [] } }
  const models = scripted(reply, reply)
  const targets = ['A', 'B', 'C'].map(target)
  const found = await judgeTargets({ targets, pack, report, events, models })
  expect(models.calls).toBe(2)
  expect(found.map((f) => [f.name, f.outcome, f.evidence.length])).toEqual([['A', 'handled', 1], ['B', 'never came up', 0], ['C', 'never came up', 0]])

  const read = { patterns: ['A', 'B', 'Other'].map((name) => ({ name, kind: 'habit' as const, outcome: 'slipped' as const, what: 'Read.', evidence: [] })) }
  expect(withRematch(read, { targets, found })!.patterns.map((p) => [p.name, p.outcome])).toEqual([['Other', 'slipped'], ['A', 'handled']])
  expect(withRematch(read, { targets, found: null })).toEqual(read)
  expect(withRematch(null, { targets, found })).toBeNull()
})

test('what they were after joins the written report only once it has been gone over', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hotseat-rematch-'))
  const store = openStore(dir)
  const id = store.create()
  const written = () => readFileSync(join(store.folder(id), 'report.md'), 'utf8')
  store.append(id, { at: 0, type: 'started', packId: 'book', packHash: '', personaId: 'direct', date })
  expect(store.rematch(id)).toBeNull()
  store.saveRematch(id, { targets: [target('A')], found: null })
  store.saveReport(id, report)
  expect(written()).not.toContain('They were after')
  store.saveRematch(id, { targets: [target('A')], found: [{ name: 'A', kind: 'habit', outcome: 'slipped', what: 'You missed it.', compared: null, evidence: [] }] })
  expect(written()).toContain('They were after one thing')
  rmSync(dir, { recursive: true })
})
