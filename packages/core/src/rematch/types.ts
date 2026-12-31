import type { Moment, Pattern } from '../progress/types.ts'
import type { Evidence } from '../report/types.ts'

// A weak point the interviewer goes after. Settled before the interview starts.
export type Target = Pick<Pattern, 'name' | 'kind'> & {
  // The latest time it came up. Only for the comparison afterwards, so the interviewer never gets it.
  last: Pick<Moment, 'date' | 'outcome' | 'what'>
  // Where in this interview it can show.
  moment: string
  // What the interviewer does there, or leaves alone, so that it shows by itself.
  setup: string
  // What they do if they hold up, and what counts as a slip.
  holding: string
}

export type Found = Pick<Pattern, 'name' | 'kind' | 'what' | 'evidence'> & {
  outcome: Pattern['outcome'] | 'never came up'
  // This time next to last time, in one sentence. Null when it never came up.
  compared: string | null
}

export type Rematch = {
  // Empty when none of the weak points fit the interview.
  targets: Target[]
  // Null until the session has been gone over.
  found: Found[] | null
}
