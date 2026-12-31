import { addDays, daysTo, daysUntil, FURTHEST_DAYS, weekdayOf, type Day } from './days.ts'
import type { Count, Item, Kind, Facts, Plan, Practised, Upcoming } from './types.ts'

// The day before an interview is for a short one of these, or for nothing.
const EVE_KIND = 'behavioral'
const EVE_MINUTES = 45
// The planner's own numbers leave the rest of the time free, so that a missed day still fits.
const FILLS = 0.75
// And they are one for every hour a day has at most, however short they are.
const EACH_MINUTES = 60
// Kinds the interview will have come later than an even spread would put them, and the rest earlier.
const PULL = 1.6

// Ticks off what was done and plans again what was missed. Everything else stays where it is, unless
// the planner's own numbers come out differently by now or `again` says that something was changed.
// A new score changes those numbers by one or two, and only as many are planned anew.
// Plain counting: the same plan and the same facts always give the same result.
export function followPlan(before: Plan, facts: Facts, again = false): { plan: Plan; counts: Record<string, Count[]> } {
  const { today, kinds } = facts
  const plan = structuredClone(before)
  tickOff(plan, facts.sessions)
  const dates = new Map<string | null, Day>(plan.interviews.filter(({ date }) => date > today).map(({ id, date }) => [id, date]))
  const moved = new Set<string | null>()
  for (const item of plan.items) {
    const date = dates.get(item.interviewId)
    if (item.state === 'planned' && item.day < today) item.state = 'missed'
    // It was already that day somewhere else, or the clock was wrong.
    else if (item.state === 'missed' && item.day >= today) item.state = 'planned'
    // Its interview is on an earlier day now.
    else if (item.state === 'planned' && item.kept && date && item.day >= date) item.kept = false
    else continue
    moved.add(item.interviewId)
  }
  const upcoming = plan.interviews.filter(({ date }) => date > today && daysTo(today, date) <= FURTHEST_DAYS).sort((a, b) => a.date.localeCompare(b.date))
  const late = upcoming.filter(({ id }) => moved.has(id))
  for (const interview of late) spreadAgain(plan, interview, today)

  const minutes = new Map(kinds.map((kind) => [kind.id, kind.minutes]))
  const stale = plan.items.some(
    ({ state, kept, kind, day, ...item }) => state === 'planned' && !kept && (item.minutes !== minutes.get(kind) || (isEve(plan, day) && kind !== EVE_KIND)),
  )
  const afresh = again || late.length > 0 || stale
  // What the planner put there itself is planned from scratch.
  if (afresh) plan.items = plan.items.filter(({ state, kept }) => state !== 'planned' || kept)
  for (const interview of upcoming) {
    const picked = interview.counts ? null : pickNumbers(plan, interview, facts)
    if (!afresh && JSON.stringify(picked) === JSON.stringify(interview.picked)) continue
    interview.picked = picked
    if (picked) dropExtra(plan, interview)
    place(plan, interview, facts)
  }
  for (const item of plan.items) {
    const interview = item.state === 'planned' && upcoming.find(({ id }) => id === item.interviewId)
    if (interview) item.why = whyThen(item, interview, facts)
  }
  plan.items.sort((a, b) => a.day.localeCompare(b.day))
  return { plan, counts: Object.fromEntries(upcoming.map((interview) => [interview.id, countUp(plan, interview, facts)])) }
}

export function spreadAgain(plan: Plan, interview: Upcoming, today: Day) {
  interview.from = today
  for (const item of plan.items) if (item.interviewId === interview.id) item.slot = item.day
}

function tickOff(plan: Plan, sessions: Practised[]) {
  const ticked = new Set(plan.items.map(({ sessionId }) => sessionId))
  const fresh = sessions.filter(({ id, at, counts }) => counts && !ticked.has(id) && Date.parse(at) > Date.parse(plan.seenUpTo))
  // Rounds of a day that goes on may still count, so nothing after them is closed off.
  const open = Math.min(...sessions.filter(({ round }) => round === 'going').map(({ at }) => Date.parse(at)))
  for (const { id, kind, day, at, packId } of fresh.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    if (Date.parse(at) < open) plan.seenUpTo = at
    // The one for that day, or the next one, or else one that was due before.
    const far = (item: Item) => (item.day >= day ? `0${item.day}` : `1${item.day}`)
    const [item] = plan.items
      .filter((one) => one.state === 'planned' && one.kind === kind && (one.packId ?? packId) === packId)
      .sort((a, b) => far(a).localeCompare(far(b)) || Number(b.packId !== null) - Number(a.packId !== null))
    if (item) Object.assign(item, { state: 'done', day, sessionId: id })
  }
}

const sum = (items: { minutes: number }[]) => items.reduce((all, { minutes }) => all + minutes, 0)

function bySlot(items: Item[]) {
  const days = new Map<Day, Item[]>()
  for (const item of items) days.set(item.slot, [...(days.get(item.slot) ?? []), item])
  return days
}

const isEve = (plan: Plan, day: Day) => plan.interviews.some(({ date }) => date === addDays(day, 1))

function roomOn(plan: Plan, day: Day, there: Item[] = []) {
  if (plan.interviews.some(({ date }) => date === day)) return 0
  const minutes = plan.minutes[weekdayOf(day)]!
  if (isEve(plan, day)) return there.length > 0 ? 0 : Math.min(minutes, EVE_MINUTES)
  return Math.max(0, minutes - sum(there))
}

const fits = (plan: Plan, kind: Kind, day: Day, space: number) => kind.minutes <= space && (!isEve(plan, day) || kind.id === EVE_KIND)

// How many of each kind there are from `from` on when the person gave no numbers. Finishing, moving
// or skipping one doesn't change it, and neither does anything planned for a later interview.
function pickNumbers(plan: Plan, interview: Upcoming, facts: Facts): Record<string, number> {
  const { id, date, from, rounds } = interview
  const at = plan.interviews.indexOf(interview)
  const later = new Set<string | null>(plan.interviews.filter((one, i) => one.date > date || (one.date === date && i > at)).map((one) => one.id))
  const using = plan.items.filter(({ state, slot }) => state !== 'missed' && slot >= from)
  const others = bySlot(using.filter(({ interviewId }) => interviewId !== id && !later.has(interviewId)))
  const open = new Map(daysUntil(from, date).map((day) => [day, roomOn(plan, day, others.get(day))]))

  const settled = using.filter(({ interviewId, state, kept }) => interviewId === id && (kept || state !== 'planned'))
  const had = new Map(facts.kinds.map((kind) => [kind.id, settled.filter((item) => item.kind === kind.id).length]))
  const weights = new Map(facts.kinds.map((kind) => [kind.id, weightOf(kind, rounds, facts)]))
  const able = facts.kinds.filter((kind) => weights.get(kind.id)! > 0 && [...open].some(([day, space]) => fits(plan, kind, day, space)))
  const budget = FILLS * [...open.values()].reduce((all, minutes) => all + minutes, 0)
  const most = [...open.values()].reduce((all, minutes) => all + Math.ceil(minutes / EACH_MINUTES), 0)
  let spent = facts.kinds.reduce((all, kind) => all + had.get(kind.id)! * kind.minutes, 0)
  let picked = settled.length
  while (able.length > 0) {
    const claim = (kind: Kind) => weights.get(kind.id)! / (had.get(kind.id)! + 0.5)
    const next = able.reduce((best, kind) => (claim(kind) > claim(best) ? kind : best))
    if (picked > 0 && (picked === most || spent + next.minutes > budget)) break
    had.set(next.id, had.get(next.id)! + 1)
    spent += next.minutes
    picked++
  }
  return Object.fromEntries([...had].filter(([, count]) => count > 0))
}

// The latest ones go first.
function dropExtra(plan: Plan, { id, from, picked }: Upcoming) {
  const mine = plan.items.filter(({ interviewId, state, slot }) => interviewId === id && state !== 'missed' && slot >= from)
  const extra = new Set<Item>()
  for (const item of mine.toSorted((a, b) => b.slot.localeCompare(a.slot))) {
    const have = mine.filter((one) => one.kind === item.kind && !extra.has(one)).length
    if (item.state === 'planned' && !item.kept && have > (picked![item.kind] ?? 0)) extra.add(item)
  }
  plan.items = plan.items.filter((item) => !extra.has(item))
}

function place(plan: Plan, interview: Upcoming, facts: Facts) {
  const { id, date, from, rounds } = interview
  const { today, kinds } = facts
  const kindBy = new Map(kinds.map((kind) => [kind.id, kind]))
  const isHeavy = (item: Item) => kindBy.get(item.kind)?.heavy ?? false
  // Everything that uses up time, in the order of the days.
  const line = plan.items.filter(({ state }) => state !== 'missed').sort((a, b) => (a.slot < b.slot ? -1 : a.slot > b.slot ? 1 : 0))
  const mine = line.filter(({ interviewId }) => interviewId === id)
  const since = mine.filter(({ slot }) => slot >= from)
  const others = bySlot(line.filter(({ interviewId }) => interviewId !== id))
  const there = bySlot(line)
  const room = (day: Day) => roomOn(plan, day, there.get(day))

  const span = daysUntil(from, date)
  const open = new Map(span.map((day) => [day, roomOn(plan, day, others.get(day))]))
  const left = new Map(
    kinds.map((kind) => {
      const [all, have] = interview.counts ? [interview.counts, mine] : [interview.picked!, since]
      return [kind.id, Math.max(0, (all[kind.id] ?? 0) - have.filter((item) => item.kind === kind.id).length)]
    }),
  )

  const wanted = kinds.filter((kind) => left.get(kind.id)! > 0 || since.some((item) => item.kind === kind.id))
  const total = new Map(wanted.map((kind) => [kind.id, left.get(kind.id)! + since.filter((item) => item.kind === kind.id).length]))
  const usable = new Map(span.map((day) => [day, wanted.some((kind) => fits(plan, kind, day, open.get(day)!)) ? open.get(day)! : 0]))
  const allRoom = [...usable.values()].reduce((all, minutes) => all + minutes, 0)
  const allMinutes = sum(since) + wanted.reduce((all, kind) => all + left.get(kind.id)! * kind.minutes, 0)
  const added: Item[] = []

  // Where the ones after this day begin.
  function after(day: Day) {
    const next = line.findIndex(({ slot }) => slot > day)
    return next === -1 ? line.length : next
  }

  const ids = new Set(plan.items.map((item) => item.id))
  function put(kind: Kind, day: Day) {
    let n = 1
    while (ids.has(`${id}-${kind.id}-${n}`)) n++
    ids.add(`${id}-${kind.id}-${n}`)
    const item: Item = {
      id: `${id}-${kind.id}-${n}`,
      kind: kind.id,
      minutes: kind.minutes,
      day,
      slot: day,
      interviewId: id,
      packId: null,
      why: '',
      state: 'planned',
      kept: false,
      sessionId: null,
    }
    plan.items.push(item)
    added.push(item)
    line.splice(after(day), 0, item)
    there.set(day, [...(there.get(day) ?? []), item])
    left.set(kind.id, left.get(kind.id)! - 1)
  }

  const besideHeavy = (day: Day) => {
    const next = after(day)
    return [line[next - 1], line[next]].some((item) => item && isHeavy(item))
  }

  // Where this kind's next turn would be if all of them were spread evenly, from 0 to 1.
  function turn(kind: Kind, day: Day) {
    const had = [...since, ...added].filter((item) => item.kind === kind.id && item.slot <= day).length
    const even = (had + 0.5) / total.get(kind.id)!
    return rounds.length === 0 ? even : even ** (rounds.includes(kind.id) ? 1 / PULL : PULL)
  }

  const lowest = wanted.find((kind) => isLowest(kind, facts))
  function choose(day: Day): Kind | undefined {
    const able = wanted.filter((kind) => left.get(kind.id)! > 0 && fits(plan, kind, day, room(day)))
    const count = (heavy: boolean) => wanted.filter((kind) => kind.heavy === heavy).reduce((all, kind) => all + left.get(kind.id)!, 0)
    // One light one is saved for the day before.
    const eve = addDays(date, -1)
    const light = count(false) - (day < eve && usable.get(eve)! > 0 ? 1 : 0)
    const beside = besideHeavy(day)
    const better = able.filter(({ heavy }) => (beside ? !heavy && light > 0 : count(true) > light ? heavy : true))
    const last = line.findLast(({ slot }) => slot <= day)?.kind
    const again = ({ id }: Kind) => Number(id === last)
    const weak = (kind: Kind) => Number(kind === lowest)
    return (better.length > 0 ? better : able).toSorted(
      (a, b) => again(a) - again(b) || turn(a, day) - turn(b, day) || weak(b) - weak(a),
    )[0]
  }

  const before = bySlot(since)
  let passed = 0
  let placed = 0
  for (const day of span) {
    passed += usable.get(day)!
    placed += sum(before.get(day) ?? [])
    if (day < today) continue
    while (placed / allMinutes < passed / allRoom - 1e-9) {
      const kind = choose(day)
      if (!kind) break
      put(kind, day)
      placed += kind.minutes
    }
  }

  // Whatever found no place in its turn goes where there is still the most room.
  for (const kind of wanted) {
    const worse = (day: Day) => Number(kind.heavy && besideHeavy(day))
    while (left.get(kind.id)! > 0) {
      const [day] = span
        .filter((day) => day >= today && fits(plan, kind, day, room(day)))
        .map((day) => ({ day, worse: worse(day), free: room(day) }))
        .sort((a, b) => a.worse - b.worse || b.free - a.free)
        .map(({ day }) => day)
      if (!day) break
      put(kind, day)
    }
  }
}

function countUp(plan: Plan, interview: Upcoming, facts: Facts): Count[] {
  return facts.kinds
    .map((kind): Count => {
      const times = (state: Item['state']) => plan.items.filter((item) => item.interviewId === interview.id && item.kind === kind.id && item.state === state).length
      const [done, planned, skipped] = [times('done'), times('planned'), times('skipped')]
      return {
        kind: kind.id,
        done,
        planned,
        skipped,
        // The planner's own numbers are only what fits.
        out: Math.max(0, (interview.counts?.[kind.id] ?? 0) - done - planned - skipped),
        why: whyOf(kind, interview, facts),
      }
    })
    .filter(({ done, planned, skipped, out }) => done + planned + skipped + out > 0)
}

// The average of the last two that were graded.
function lately(kind: string, sessions: Practised[]) {
  const scores = sessions
    .filter((one) => one.kind === kind && one.score !== null && !one.old)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 2)
    .map(({ score }) => score!)
  return scores.length > 0 ? scores.reduce((all, score) => all + score, 0) / scores.length : null
}

// Lower than every other kind that has a score.
function isLowest(kind: Kind, { kinds, sessions }: Facts) {
  const own = lately(kind.id, sessions)
  const rest = kinds.filter(({ id }) => id !== kind.id).flatMap(({ id }) => lately(id, sessions) ?? [])
  return own !== null && rest.length > 0 && rest.every((average) => own < average)
}

// How big a share a kind gets when the planner decides.
function weightOf(kind: Kind, rounds: string[], facts: Facts) {
  if (rounds.length > 0 ? !rounds.includes(kind.id) : kind.id === 'leetcode' && !kind.ready) return 0
  const last = lately(kind.id, facts.sessions)
  const need = 1 + (last === null ? 0.5 : (10 - last) / 10) + (isLowest(kind, facts) ? 0.5 : 0) + (facts.slips[kind.id] ? 0.5 : 0)
  return (rounds.length > 0 ? 1 : kind.common) * need
}

function whyThen({ kind: id, day, why }: Item, interview: Upcoming, facts: Facts): string {
  const kind = facts.kinds.find((one) => one.id === id)
  if (!kind) return why
  return addDays(day, 1) === interview.date && id === EVE_KIND ? `Something light, the day before ${interview.name}` : whyOf(kind, interview, facts)
}

function whyOf(kind: Kind, interview: Upcoming, facts: Facts): string {
  if (isLowest(kind, facts)) return 'These went worst lately'
  if (facts.slips[kind.id]) return `“${facts.slips[kind.id]}” keeps slipping in these`
  if (interview.rounds.includes(kind.id)) return `${interview.name} has one`
  if (interview.counts) return `You asked for ${interview.counts[kind.id] ?? 0}`
  const graded = facts.sessions.filter(({ score }) => score !== null)
  if (graded.length > 0 && !graded.some((one) => one.kind === kind.id)) return "You haven't been graded on one yet"
  return kind.common > 1 ? 'Most interviews have one' : 'Some interviews have one'
}
