import { z } from 'zod'
import type { Day } from './days.ts'

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'write days like 2027-01-12')

// The whole plan, as it is in plan.json.
export const PlanFile = z.object({
  // Minutes for each weekday, Sunday first. 0 is a day off.
  minutes: z.array(z.number().int().min(0)).length(7),
  interviews: z.array(
    z.object({
      id: z.string(),
      name: z.string().min(1),
      date: day,
      // The kinds it will have. Empty when the person doesn't know.
      rounds: z.array(z.string()),
      // How many of each kind until then. Null lets the planner decide.
      counts: z.record(z.string(), z.number().int().min(0)).nullable(),
      // What the planner decided on, to tell when it would decide something else. Older plans don't have it.
      picked: z.record(z.string(), z.number().int().min(0)).nullable().default(null),
      // Its practice is spread evenly from this day to the date. It moves up to today when a day was
      // missed. If it moved every day, the next session would always be tomorrow's.
      from: day,
    }),
  ),
  items: z.array(
    z.object({
      id: z.string(),
      kind: z.string(),
      minutes: z.number(),
      day,
      // The day whose room it uses: the one the planner gave it, also after it was moved or done
      // early. That way neither of those moves anything else.
      slot: day,
      // Null when the person added it by hand.
      interviewId: z.string().nullable(),
      // Null is a surprise.
      packId: z.string().nullable(),
      why: z.string(),
      state: z.enum(['planned', 'done', 'missed', 'skipped']),
      // The person put it there, so the planner leaves it alone.
      kept: z.boolean(),
      sessionId: z.string().nullable(),
    }),
  ),
  // When the newest finished session that was counted began. Older ones tick nothing off.
  seenUpTo: z.string(),
})

export type Plan = z.infer<typeof PlanFile>
export type Upcoming = Plan['interviews'][number]
export type Item = Plan['items'][number]

export type Kind = {
  id: string
  name: string
  // How long one usually is.
  minutes: number
  // Not two of these in a row.
  heavy: boolean
  // How often interviews have one, for when nobody knows what is coming.
  common: number
  // There is something to start.
  ready: boolean
}

export type Practised = {
  id: string
  packId: string
  kind: string
  day: Day
  // ISO date and time.
  at: string
  // Null until it is graded.
  score: number | null
  // From before grading got stricter, so the planner doesn't hold it against newer ones.
  old?: boolean
  // False for one that is still going, or was given up early. It ticks nothing off.
  counts: boolean
  // A round of an onsite, which stands in the calendar as one thing. While the day goes on nobody
  // knows yet whether it will be whole or counts as single rounds.
  round?: 'going' | 'whole'
}

// Everything the planner goes by besides the plan itself.
export type Facts = {
  today: Day
  kinds: Kind[]
  sessions: Practised[]
  // The weak point that keeps slipping most in each kind.
  slips: Record<string, string>
}

// How many of one kind for one interview.
export type Count = {
  kind: string
  done: number
  planned: number
  skipped: number
  // Asked for, but there is no room.
  out: number
  why: string
}

export type InterviewDraft = Pick<Upcoming, 'name' | 'date' | 'rounds' | 'counts'> & { id: string | null; minutes: number[] }
