import { followPlan, spreadAgain } from './plan.ts'
import type { Day } from './days.ts'
import type { InterviewDraft, Item, Facts, Plan } from './types.ts'

// An hour on weekdays, more on Saturday, and Sunday off.
export const emptyPlan = (now: Date): Plan => ({
  minutes: [0, 60, 60, 60, 60, 60, 120],
  interviews: [],
  items: [],
  seenUpTo: now.toISOString(),
})

const freeId = (start: string, taken: { id: string }[]) => {
  let n = 1
  while (taken.some(({ id }) => id === `${start}${n}`)) n++
  return `${start}${n}`
}

// What the person can change. Each one gives a new plan, which followPlan then fills in.
export type Change =
  | { type: 'interview'; draft: InterviewDraft }
  | { type: 'remove'; interviewId: string }
  | { type: 'move'; itemId: string; day: Day }
  | { type: 'skip'; itemId: string }
  | { type: 'put_back'; itemId: string }
  // Null goes back to a surprise.
  | { type: 'choose'; itemId: string; packId: string | null; minutes: number }
  | { type: 'add'; kind: string; day: Day; minutes: number }

export function changePlan(before: Plan, change: Change, facts: Facts): ReturnType<typeof followPlan> {
  const { today } = facts
  // What was done or missed in the meantime comes first.
  const { plan } = followPlan(before, facts)
  const item = () => {
    const found = 'itemId' in change && plan.items.find(({ id }) => id === change.itemId)
    if (!found) throw new Error('That is no longer in your plan.')
    return found
  }
  const notPast = (day: Day) => {
    if (day < today) throw new Error('That day is over. Pick today or a later one.')
  }

  if (change.type === 'interview') {
    const { id: old, minutes, ...rest } = change.draft
    if (rest.date <= today) throw new Error('Pick a date after today.')
    const id = old ?? freeId('interview', [...plan.interviews, ...plan.items.map((one) => ({ id: one.interviewId ?? '' }))])
    const interview = { id, ...rest, name: rest.name.trim() || 'Interview', from: today }
    plan.interviews = [...plan.interviews.filter((one) => one.id !== id), interview]
    plan.minutes = minutes
    for (const one of plan.interviews) if (one.date > today) spreadAgain(plan, one, today)
  } else if (change.type === 'remove') {
    plan.interviews = plan.interviews.filter(({ id }) => id !== change.interviewId)
    plan.items = plan.items.filter(({ interviewId, state }) => interviewId !== change.interviewId || state === 'done' || state === 'missed')
    for (const one of plan.items) if (one.interviewId === change.interviewId) one.interviewId = null
  } else if (change.type === 'move') {
    notPast(change.day)
    if (item().state === 'planned') Object.assign(item(), { day: change.day, kept: true, ...(item().interviewId === null && { slot: change.day }) })
  } else if (change.type === 'skip') {
    if (item().interviewId === null) plan.items = plan.items.filter((one) => one !== item())
    else item().state = 'skipped'
  } else if (change.type === 'put_back') {
    notPast(item().day)
    Object.assign(item(), { state: 'planned', kept: true })
  } else if (change.type === 'choose') {
    Object.assign(item(), { packId: change.packId, minutes: change.minutes, kept: true })
  } else {
    notPast(change.day)
    const added: Item = {
      id: freeId('own', plan.items),
      kind: change.kind,
      minutes: change.minutes,
      day: change.day,
      slot: change.day,
      interviewId: null,
      packId: null,
      why: 'You added it',
      state: 'planned',
      kept: true,
      sessionId: null,
    }
    plan.items.push(added)
  }
  return followPlan(plan, facts)
}
