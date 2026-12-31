import { expect, test } from 'vitest'
import { changePlan, emptyPlan } from '../src/schedule/change.ts'
import { addDays, daysTo, weekdayOf } from '../src/schedule/days.ts'
import { kindsFrom } from '../src/schedule/kinds.ts'
import { followPlan } from '../src/schedule/plan.ts'
import type { InterviewDraft, Item, Facts, Plan, Practised } from '../src/schedule/types.ts'

// A Monday.
const TODAY = '2027-01-04'
const packs = [
  { kind: 'coding', minutes: 60 },
  { kind: 'behavioral', minutes: 45 },
  { kind: 'technical', minutes: 45 },
]
const factsOn = (today = TODAY, sessions: Practised[] = []): Facts => ({ today, kinds: kindsFrom(packs, true), sessions, slips: {} })
const session = (kind: string, day: string, score: number | null = null, time = '18:00'): Practised => ({
  id: `${kind}-${day}`, packId: 'p', kind, day, at: `${day}T${time}:00.000Z`, score, counts: true,
})
const draft = (more: Partial<InterviewDraft> = {}): InterviewDraft => ({
  id: null, name: 'Final round', date: '2027-01-19', rounds: [], counts: null, minutes: [0, 60, 60, 60, 60, 60, 120], ...more,
})
const empty = emptyPlan(new Date(`${TODAY}T00:00:00Z`))
const planned = (plan: Plan) => plan.items.filter(({ state }) => state === 'planned')
const add = (plan: Plan, more?: Partial<InterviewDraft>, facts = factsOn()) => changePlan(plan, { type: 'interview', draft: draft(more) }, facts)
const minutesOn = (items: Item[], day: string) => items.filter((one) => one.day === day).reduce((sum, { minutes }) => sum + minutes, 0)

test('the numbers asked for are spread over the days, within the minutes there are', () => {
  const { plan, counts } = add(empty, { counts: { coding: 4, behavioral: 4 } })
  const items = planned(plan)
  expect(counts.interview1!.map(({ kind, planned, out }) => [kind, planned, out])).toEqual([['coding', 4, 0], ['behavioral', 4, 0]])
  for (const { day } of items) expect(minutesOn(items, day)).toBeLessThanOrEqual(draft().minutes[weekdayOf(day)]!)
  // Not all of it in the first week.
  expect(items.filter(({ day }) => day >= '2027-01-11').length).toBeGreaterThanOrEqual(3)
  // The same plan again, and again the next day when nothing was due.
  expect(followPlan(plan, factsOn()).plan).toEqual(plan)
  expect(add(empty, { counts: { coding: 4, behavioral: 4 } }).plan).toEqual(plan)
})

test('no two heavy ones in a row, and a behavioral one or nothing on the day before', () => {
  const { plan } = add(empty, { counts: { coding: 5, behavioral: 5 } })
  const kinds = planned(plan).map(({ kind }) => kind)
  expect(kinds.some((kind, i) => kind === 'coding' && kinds[i + 1] === 'coding')).toBe(false)
  const full = planned(add(empty, { counts: { coding: 40, behavioral: 40 } }).plan)
  expect(full.filter(({ day }) => day === '2027-01-18').map(({ kind }) => kind)).toEqual(['behavioral'])
  expect(full.filter(({ day }) => day === '2027-01-19')).toEqual([])
  const other = planned(add(empty, { counts: { leetcode: 40, technical: 40 } }).plan)
  expect(other.filter(({ day }) => day === '2027-01-18')).toEqual([])
})

test('too many says how many fit', () => {
  const { counts } = add(empty, { date: '2027-01-08', counts: { coding: 6, behavioral: 6 } })
  const all = counts.interview1!
  expect(all.reduce((sum, one) => sum + one.planned, 0)).toBe(4)
  expect(all.every((one) => one.planned + one.out === 6)).toBe(true)
  const short = add(empty, { minutes: Array(7).fill(45), counts: { coding: 1, behavioral: 1 } }).counts.interview1!
  expect(short.map(({ kind, planned, out }) => [kind, planned, out])).toEqual([['coding', 0, 1], ['behavioral', 1, 0]])
})

test('with only a date it picks the numbers, more of what goes badly, and leaves room for a missed day', () => {
  const facts = factsOn(TODAY, [session('coding', '2026-12-28', 8), session('behavioral', '2026-12-29', 3), session('behavioral', '2026-12-30', 4)])
  const { plan, counts } = add(empty, { rounds: ['coding', 'behavioral'] }, facts)
  const [coding, behavioral] = counts.interview1!
  expect(counts.interview1!.map(({ kind }) => kind)).toEqual(['coding', 'behavioral'])
  expect(behavioral!.planned).toBeGreaterThan(coding!.planned)
  expect(behavioral!.why).toBe('These went worst lately')
  expect(planned(plan).reduce((sum, { minutes }) => sum + minutes, 0)).toBeLessThan(700)
  // Scores from before grading got stricter are not held against newer ones.
  const mixed = factsOn(TODAY, [{ ...session('coding', '2026-12-28', 5), old: true }, session('behavioral', '2027-01-02', 4)])
  expect(add(empty, {}, mixed).counts.interview1!.map(({ why }) => why)).not.toContain('These went worst lately')
})

test('a missed day is spread over the days that are left', () => {
  const { plan } = add(empty, { counts: { coding: 3, behavioral: 3 }, minutes: Array(7).fill(120) })
  const first = planned(plan).filter(({ day }) => day === TODAY)
  const later = addDays(TODAY, 1)
  const after = followPlan(plan, factsOn(later)).plan
  expect(after.items.filter(({ state }) => state === 'missed').map(({ id }) => id)).toEqual(first.map(({ id }) => id))
  expect(planned(after)).toHaveLength(6)
  expect(Math.max(...planned(after).map(({ day }) => planned(after).filter((one) => one.day === day).length))).toBe(1)
})

test('a finished session ticks off the next of its kind, and nothing else moves', () => {
  const { plan } = add(empty, { counts: { coding: 3, behavioral: 3 } })
  const due = planned(plan).find(({ kind, day }) => kind === 'behavioral' && day > TODAY)!
  const facts = factsOn(TODAY, [session('technical', TODAY), session('behavioral', TODAY, 6.7, '19:00')])
  const after = followPlan(plan, facts).plan
  expect(after.items.filter(({ state }) => state === 'done')).toMatchObject([{ id: due.id, day: TODAY, sessionId: `behavioral-${TODAY}` }])
  expect(planned(after).map(({ id, day }) => [id, day])).toEqual(planned(plan).filter(({ id }) => id !== due.id).map(({ id, day }) => [id, day]))
  // Rounds of an onsite that was left halfway count once it is over, also when something was done after them.
  const round = { ...session('coding', TODAY), counts: false, round: 'going' as const }
  const later = session('behavioral', TODAY, 6.7, '19:00')
  const evening = followPlan(plan, factsOn(TODAY, [round, later])).plan
  const next = followPlan(evening, factsOn(addDays(TODAY, 1), [session('coding', TODAY), later])).plan
  expect(next.items.filter(({ state }) => state === 'done').map(({ sessionId }) => sessionId).sort()).toEqual([later.id, round.id])
  // One from before the plan was made isn't practice for it.
  expect(followPlan(plan, factsOn(TODAY, [session('coding', '2027-01-03')])).plan).toEqual(plan)
})

test('a moved one stays where it was put, and the others stay too', () => {
  const { plan } = add(empty, { counts: { coding: 3, behavioral: 3 } })
  const [one, ...rest] = planned(plan)
  const day = '2027-01-10'
  const moved = changePlan(plan, { type: 'move', itemId: one!.id, day }, factsOn()).plan
  expect(moved.items.find(({ id }) => id === one!.id)).toMatchObject({ day, kept: true })
  expect(planned(moved).filter(({ id }) => id !== one!.id)).toEqual(rest)
  expect(planned(followPlan(moved, factsOn(addDays(TODAY, 3))).plan).find(({ id }) => id === one!.id)!.day).toBe(day)
  expect(() => changePlan(plan, { type: 'move', itemId: one!.id, day: '2027-01-19' }, factsOn())).toThrow('Final round')
})

test('two interviews share the days', () => {
  const { plan, counts } = add(add(empty, { date: '2027-01-09', counts: { coding: 3 } }).plan, { date: '2027-01-23', counts: { behavioral: 6 } })
  expect(Object.values(counts).flat().map(({ planned, out }) => [planned, out])).toEqual([[3, 0], [6, 0]])
  for (const { day } of planned(plan)) expect(minutesOn(planned(plan), day)).toBeLessThanOrEqual(draft().minutes[weekdayOf(day)]!)
})

test('nothing moves for someone who does what is due, also with two interviews coming up', () => {
  const first = add(empty, { date: '2027-01-14', counts: { coding: 2, technical: 2 } }).plan
  let { plan } = add(first, { date: '2027-01-23', counts: { behavioral: 5, coding: 2 } })
  const from = (day: string) => planned(plan).filter((item) => item.day >= day).map(({ id, day }) => [id, day])
  const sessions: Practised[] = []
  for (let today = TODAY; today < '2027-01-23'; today = addDays(today, 1)) {
    const tomorrow = addDays(today, 1)
    const rest = from(tomorrow)
    for (const { kind } of planned(plan).filter(({ day }) => day === today)) {
      sessions.push(session(kind, today, null, `18:0${sessions.length % 10}`))
      plan = followPlan(plan, factsOn(today, sessions)).plan
    }
    plan = followPlan(plan, factsOn(tomorrow, sessions)).plan
    expect(from(TODAY)).toEqual(rest)
  }
})

test('asking for fewer, or an earlier date, also goes for what was moved', () => {
  const { plan } = add(empty, { counts: { coding: 3 } })
  const moved = planned(plan).reduce((now, { id }) => changePlan(now, { type: 'move', itemId: id, day: '2027-01-16' }, factsOn()).plan, plan)
  const { plan: after, counts } = add(moved, { id: 'interview1', date: '2027-01-13', counts: { coding: 2 } })
  expect(counts.interview1).toMatchObject([{ planned: 2, out: 0 }])
  expect(planned(after).every(({ day }) => day < '2027-01-13')).toBe(true)
})

test('days are days, also when the clock changes', () => {
  expect(addDays('2027-03-13', 2)).toBe('2027-03-15')
  expect(daysTo('2026-10-31', '2026-11-02')).toBe(2)
  expect(weekdayOf('2027-03-14')).toBe(0)
})
