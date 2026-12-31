import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import type { Models } from '../src/models/types.ts'
import { isOpen, lengthOfDay, seatInterviewers, shortOf } from '../src/onsite/plan.ts'
import { readDay } from '../src/onsite/read.ts'
import type { Onsite } from '../src/onsite/types.ts'
import { openStore } from '../src/report/store.ts'
import type { Evidence, Report } from '../src/report/types.ts'

const words = (from: string, quote: string): Evidence => ({ from, at: 1000, kind: 'words', quote })
const report = (packTitle: string, score: number, quote: string): Report => ({
  packTitle, personaName: 'Direct', date: '2027-01-02T10:00:00.000Z', minutes: 5, why: 'stopped', score, summary: 'It went badly. You left.',
  areas: [{ id: 'testing', name: 'Testing', weight: 1, level: 'thin', score, why: 'One run.', evidence: [words('s1', quote)] }],
  stages: [], bugs: [], neverAsked: [], fix: `Fix ${packTitle}.`,
})
const onsite = (date: string, sessions: (string | null)[]): Onsite => ({
  id: 'day_onsite', date, breakMinutes: 5, nextAt: null, stopped: false,
  rounds: sessions.map((sessionId) => ({ kind: 'coding', minutes: 60, packId: 'p', personaId: 'direct', drawn: true, sessionId })),
})
const answering = (reply: unknown): Models & { calls: number } => ({
  calls: 0,
  stream: () => {
    throw new Error('not used')
  },
  async json(_role, _prompt, schema) {
    this.calls++
    return schema.parse(reply)
  },
})

test('no round of a day that is still going has a title or a score, wherever sessions are listed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hotseat-'))
  try {
    const store = openStore(dir)
    const date = new Date().toISOString()
    store.append('first', { at: 0, type: 'started', packId: 'p', packHash: '', personaId: 'direct', date })
    store.saveReport('first', report('Order book', 6, 'done'))
    store.saveOnsite(onsite(date, ['first', null]))
    expect(store.list()).toEqual([{ id: 'first', graded: false, old: false, packTitle: null, date, score: null }])
    store.saveOnsite({ ...onsite(date, ['first', null]), stopped: true })
    expect(store.list()[0]).toMatchObject({ graded: true, old: true, packTitle: 'Order book', score: 2 })
    // A scorecard from before the scale got stricter follows its reports, and a round without one has no score.
    const row = (sessionId: string) => ({ round: 1, sessionId, kind: 'Coding', minutes: 60, packTitle: 'Order book', personaName: 'Direct', score: 6, line: '' })
    store.saveScorecard('day_onsite', { date, score: 6, rounds: [row('first'), row('deleted')], repeated: [], later: null, fix: '' })
    expect(store.scorecard('day_onsite')).toMatchObject({ score: 2, rounds: [{ score: 2 }, { score: null }] })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a day can be picked up until it is over, and past midnight if it began in the evening', () => {
  const at = (day: number, hour: number) => new Date(2027, 0, day, hour)
  const day = (hour: number) => onsite(at(2, hour).toISOString(), ['first', null])
  expect(isOpen(day(6), at(2, 23).getTime())).toBe(true)
  expect(isOpen(day(6), at(3, 1).getTime())).toBe(false)
  expect(isOpen(day(22), at(3, 1).getTime())).toBe(true)
  expect(isOpen(onsite(at(2, 6).toISOString(), ['first', 'second']), at(2, 8).getTime())).toBe(false)
})

test('each round has someone else while there is someone, and never the same person twice in a row', () => {
  for (let i = 0; i < 50; i++) {
    expect(new Set(seatInterviewers([null, 'b', null], ['a', 'b', 'c'], ['a'])).size).toBe(3)
    const five = seatInterviewers([null, null, 'a', null, null], ['a', 'b', 'c'], [])
    expect(new Set(five).size).toBe(3)
    expect(five.every((id, i) => id !== five[i + 1])).toBe(true)
  }
  expect(seatInterviewers([null, null], ['a'], [])).toEqual(['a', 'a'])
})

test('the length counts breaks and never the same interview twice, and says what there is too little of', () => {
  const packs = [{ id: 'a', kind: 'coding', minutes: 30 }, { id: 'b', kind: 'coding', minutes: 45 }, { id: 'c', kind: 'coding', minutes: 60 }, { id: 'd', kind: 'design', minutes: 45 }]
  const any = (kind: string) => ({ kind, packId: null })
  expect(lengthOfDay([any('coding'), any('coding'), any('design')], packs, 10)).toEqual({ least: 140, most: 170 })
  expect(lengthOfDay([{ kind: 'coding', packId: 'c' }, any('coding')], packs, 0)).toEqual({ least: 90, most: 105 })
  expect(shortOf([any('design'), any('coding'), any('design')], packs)).toEqual([{ kind: 'design', need: 2, have: 1 }])
})

test('what repeated is in two rounds with quotes from their reports, and the score counts planned minutes', async () => {
  const rounds = [
    { round: 1, sessionId: 'first', kind: 'coding', minutes: 60, report: report('Order book', 3, 'that works, done') },
    { round: 2, sessionId: 'second', kind: 'behavioral', minutes: 30, report: report('A conflict', 9, 'I think we fixed it') },
  ]
  const models = answering({
    repeated: [
      { what: 'You called it "finished" too early.', marks: ['1.A1.1', '2.A1.1'] },
      { what: 'Only in one round.', marks: ['1.A1', '1.A1.1'] },
    ],
    later: { what: 'It held up.', marks: [] },
    fix: 'Check before you say done.',
  })
  const card = await readDay({ onsite: onsite('2027-01-02T10:00:00.000Z', ['first', 'second']), rounds, models })
  expect(card.score).toBe(5)
  expect(card.repeated.map(({ rounds, evidence }) => [rounds, evidence.map(({ round, quote }) => [round, quote])])).toEqual([
    [[1, 2], [[1, 'that works, done'], [2, 'I think we fixed it']]],
  ])
  expect(card.repeated[0]!.what).not.toContain('"')

  // One that couldn't be graded is named and left out of the score, never counted as a zero.
  const missing = [{ round: 3, sessionId: 'third', kind: 'Coding', minutes: 60, why: 'No connection.' }]
  expect(await readDay({ onsite: onsite('2027-01-02T10:00:00.000Z', ['first', 'second', 'third']), rounds, missing, models })).toMatchObject({ score: 5, missing })

  const alone = await readDay({ onsite: onsite('2027-01-02T10:00:00.000Z', ['first', null]), rounds: rounds.slice(0, 1), models })
  expect(models.calls).toBe(2)
  expect(alone).toMatchObject({ score: 3, repeated: [], later: null, fix: 'Fix Order book.' })
})
