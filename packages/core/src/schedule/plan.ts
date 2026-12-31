import { addDays, daysUntil, weekdayOf, type Day } from './days.ts'
import type { Count, Item, Kind, Facts, Plan, Practised, Upcoming } from './types.ts'

const EVE_MINUTES = 45
// The planner's own numbers leave the rest of the time free, so that a missed day still fits.
const FILLS = 0.75
// And they are one for every hour a day has at most, however short they are.
const EACH_MINUTES = 60
// Kinds the interview will have come later than an even spread would put them, and the rest earlier.
const PULL = 1.6

// Ticks off what was done, spreads what was missed over the days that are left, and plans the rest.
// Plain counting: the same plan and the same facts always give the same result.
export function followPlan(before: Plan, facts: Facts): { plan: Plan; counts: Record<string, Count[]> } {
  const plan = structuredClone(before)
  tickOff(plan, facts.sessions)
  const late = new Set<string | null>()
  for (const item of plan.items) {
    if (item.state !== 'planned' || item.day >= facts.today) continue
    item.state = 'missed'
    late.add(item.interviewId)
  }
  for (const interview of plan.interviews) if (late.has(interview.id)) spreadAgain(plan, interview, facts.today)

  // What the planner put there itself is planned from scratch.
  plan.items = plan.items.filter(({ state, kept }) => state !== 'planned' || kept)
  const counts: Record<string, Count[]> = {}
  const upcoming = plan.interviews.filter(({ date }) => date > facts.today)
  for (const interview of upcoming.sort((a, b) => a.date.localeCompare(b.date))) counts[interview.id] = place(plan, interview, facts)
  plan.items.sort((a, b) => a.day.localeCompare(b.day))
  return { plan, counts }
}

export function spreadAgain(plan: Plan, interview: Upcoming, today: Day) {
  interview.from = today
  for (const item of plan.items) if (item.interviewId === interview.id) item.slot = item.day
}

function tickOff(plan: Plan, sessions: Practised[]) {
  const fresh = sessions.filter(({ at, counts }) => counts && Date.parse(at) > Date.parse(plan.seenUpTo))
  for (const { id, kind, day, at, packId } of fresh.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    plan.seenUpTo = at
    // The one for that day, or the next one, or else one that was due before.
    const far = (item: Item) => (item.day >= day ? `0${item.day}` : `1${item.day}`)
    const [item] = plan.items
      .filter((one) => one.state === 'planned' && one.kind === kind && (one.packId ?? packId) === packId)
      .sort((a, b) => far(a).localeCompare(far(b)) || Number(b.packId !== null) - Number(a.packId !== null))
    if (item) Object.assign(item, { state: 'done', day, sessionId: id })
  }
}

const sum = (items: { minutes: number }[]) => items.reduce((all, { minutes }) => all + minutes, 0)

function place(plan: Plan, interview: Upcoming, facts: Facts): Count[] {
  const { id, date, from, rounds } = interview
  const { today, kinds } = facts
  const kindBy = new Map(kinds.map((kind) => [kind.id, kind]))
  const isHeavy = (item: Item) => kindBy.get(item.kind)?.heavy ?? false
  const isEve = (day: Day) => plan.interviews.some((one) => one.date === addDays(day, 1))
  const using = () => plan.items.filter(({ state }) => state !== 'missed')
  const mine = using().filter(({ interviewId }) => interviewId === id)
  const others = using().filter(({ interviewId }) => interviewId !== id)

  function room(day: Day, items: Item[]) {
    const there = items.filter(({ slot }) => slot === day)
    if (plan.interviews.some((one) => one.date === day)) return 0
    const minutes = plan.minutes[weekdayOf(day)]!
    // One light thing on the day before, and nothing else.
    if (isEve(day)) return there.length > 0 ? 0 : Math.min(minutes, EVE_MINUTES)
    return Math.max(0, minutes - sum(there))
  }
  const fits = (kind: Kind, day: Day, space: number) => kind.minutes <= space && !(isEve(day) && kind.heavy)

  const span = daysUntil(from, date)
  const open = new Map(span.map((day) => [day, room(day, others)]))
  const since = mine.filter(({ slot }) => slot >= from)
  const left = new Map(
    kinds.map((kind) => [kind.id, Math.max(0, (interview.counts?.[kind.id] ?? 0) - mine.filter((item) => item.kind === kind.id).length)]),
  )
  const weights = new Map(kinds.map((kind) => [kind.id, weightOf(kind, rounds, facts)]))
  if (!interview.counts) {
    const able = kinds.filter((kind) => weights.get(kind.id)! > 0 && span.some((day) => day >= today && fits(kind, day, open.get(day)!)))
    const had = (kind: Kind) => since.filter((item) => item.kind === kind.id).length + left.get(kind.id)!
    const budget = FILLS * [...open.values()].reduce((all, minutes) => all + minutes, 0)
    const most = [...open.values()].reduce((all, minutes) => all + Math.ceil(minutes / EACH_MINUTES), 0)
    let spent = sum(since)
    let picked = since.length
    while (able.length > 0) {
      const claim = (kind: Kind) => weights.get(kind.id)! / (had(kind) + 0.5)
      const next = able.reduce((best, kind) => (claim(kind) > claim(best) ? kind : best))
      if (picked > 0 && (picked === most || spent + next.minutes > budget)) break
      left.set(next.id, left.get(next.id)! + 1)
      spent += next.minutes
      picked++
    }
  }

  const wanted = kinds.filter((kind) => left.get(kind.id)! > 0 || since.some((item) => item.kind === kind.id))
  const total = new Map(wanted.map((kind) => [kind.id, left.get(kind.id)! + since.filter((item) => item.kind === kind.id).length]))
  const usable = new Map(span.map((day) => [day, wanted.some((kind) => fits(kind, day, open.get(day)!)) ? open.get(day)! : 0]))
  const allRoom = [...usable.values()].reduce((all, minutes) => all + minutes, 0)
  const allMinutes = sum(since) + wanted.reduce((all, kind) => all + left.get(kind.id)! * kind.minutes, 0)
  const added: Item[] = []

  function put(kind: Kind, day: Day) {
    let n = 1
    while (plan.items.some((item) => item.id === `${id}-${kind.id}-${n}`)) n++
    const why = isEve(day) && addDays(day, 1) === date ? `Something light, the day before ${interview.name}` : whyOf(kind, interview, facts)
    const item: Item = {
      id: `${id}-${kind.id}-${n}`,
      kind: kind.id,
      minutes: kind.minutes,
      day,
      slot: day,
      interviewId: id,
      packId: null,
      why,
      state: 'planned',
      kept: false,
      sessionId: null,
    }
    plan.items.push(item)
    added.push(item)
    left.set(kind.id, left.get(kind.id)! - 1)
  }

  const besideHeavy = (day: Day) => {
    const line = using().sort((a, b) => a.slot.localeCompare(b.slot))
    return [line.findLast(({ slot }) => slot <= day), line.find(({ slot }) => slot > day)].some((item) => item && isHeavy(item))
  }

  // Where this kind's next turn would be if all of them were spread evenly, from 0 to 1.
  function turn(kind: Kind, day: Day) {
    const had = [...since, ...added].filter((item) => item.kind === kind.id && item.slot <= day).length
    const even = (had + 0.5) / total.get(kind.id)!
    return rounds.length === 0 ? even : even ** (rounds.includes(kind.id) ? 1 / PULL : PULL)
  }

  function choose(day: Day): Kind | undefined {
    const able = wanted.filter((kind) => left.get(kind.id)! > 0 && fits(kind, day, room(day, using())))
    const count = (heavy: boolean) => wanted.filter((kind) => kind.heavy === heavy).reduce((all, kind) => all + left.get(kind.id)!, 0)
    // One light one is saved for the day before.
    const eve = addDays(date, -1)
    const light = count(false) - (day < eve && usable.get(eve)! > 0 ? 1 : 0)
    const beside = besideHeavy(day)
    const better = able.filter(({ heavy }) => (beside ? !heavy && light > 0 : count(true) > light ? heavy : true))
    const last = using().sort((a, b) => a.slot.localeCompare(b.slot)).findLast(({ slot }) => slot <= day)?.kind
    const again = ({ id }: Kind) => Number(id === last)
    const weak = (kind: Kind) => Number(isLowest(kind, facts))
    return (better.length > 0 ? better : able).toSorted(
      (a, b) => again(a) - again(b) || turn(a, day) - turn(b, day) || weak(b) - weak(a),
    )[0]
  }

  let passed = 0
  for (const day of span) {
    passed += usable.get(day)!
    if (day < today) continue
    const placed = () => sum([...since.filter(({ slot }) => slot <= day), ...added])
    while (placed() / allMinutes < passed / allRoom - 1e-9) {
      const kind = choose(day)
      if (!kind) break
      put(kind, day)
    }
  }

  // Whatever found no place in its turn goes where there is still the most room.
  const out = new Map<string, number>()
  for (const kind of wanted) {
    while (left.get(kind.id)! > 0) {
      const free = (day: Day) => room(day, using())
      const [day] = span
        .filter((day) => day >= today && fits(kind, day, free(day)))
        .sort((a, b) => Number(kind.heavy && besideHeavy(a)) - Number(kind.heavy && besideHeavy(b)) || free(b) - free(a) || a.localeCompare(b))
      if (!day) break
      put(kind, day)
    }
    // The planner's own numbers are only what fits.
    out.set(kind.id, interview.counts ? left.get(kind.id)! : 0)
  }

  const now = plan.items.filter(({ interviewId }) => interviewId === id)
  return kinds
    .map((kind): Count => {
      const times = (state: Item['state']) => now.filter((item) => item.kind === kind.id && item.state === state).length
      return {
        kind: kind.id,
        done: times('done'),
        planned: times('planned'),
        out: out.get(kind.id) ?? 0,
        tooLong: !plan.minutes.some((minutes) => minutes >= kind.minutes),
        why: whyOf(kind, interview, facts),
      }
    })
    .filter(({ done, planned, out }) => done + planned + out > 0)
}

// The last two that were graded.
function lately(kind: string, sessions: Practised[]) {
  const scores = sessions
    .filter((one) => one.kind === kind && one.score !== null)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 2)
    .map(({ score }) => score!)
  return scores.length > 0 ? { count: scores.length, average: scores.reduce((all, score) => all + score, 0) / scores.length } : null
}

// Lower than every other kind that has a score.
function isLowest(kind: Kind, { kinds, sessions }: Facts) {
  const own = lately(kind.id, sessions)
  const rest = kinds.filter(({ id }) => id !== kind.id).flatMap(({ id }) => lately(id, sessions) ?? [])
  return own !== null && rest.length > 0 && rest.every(({ average }) => own.average < average)
}

// How big a share a kind gets when the planner decides.
function weightOf(kind: Kind, rounds: string[], facts: Facts) {
  if (rounds.length > 0 ? !rounds.includes(kind.id) : kind.id === 'leetcode' && !kind.ready) return 0
  const last = lately(kind.id, facts.sessions)
  const need = 1 + (last ? (10 - last.average) / 10 : 0.5) + (isLowest(kind, facts) ? 0.5 : 0) + (facts.slips[kind.id] ? 0.5 : 0)
  return (rounds.length > 0 ? 1 : kind.common) * need
}

function whyOf(kind: Kind, interview: Upcoming, facts: Facts): string {
  const last = lately(kind.id, facts.sessions)
  if (isLowest(kind, facts)) return last!.count === 1 ? 'Your last one was your lowest' : 'Your last two were your lowest'
  if (facts.slips[kind.id]) return `“${facts.slips[kind.id]}” keeps slipping in these`
  if (interview.rounds.includes(kind.id)) return `${interview.name} has one`
  if (interview.counts) return `You asked for ${interview.counts[kind.id] ?? 0}`
  if (!last && facts.sessions.some(({ score }) => score !== null)) return "You haven't been graded on one yet"
  return kind.common > 1 ? 'Most interviews have one' : 'Some interviews have one'
}
