import type { Level } from '../pack/schema.ts'
import type { TestResult } from '../run/types.ts'
import type { BoardAt } from '../session/board.ts'

export type Evidence = {
  // Id of a `said`, `code` or `board` event.
  from: string
  // For words this is when the first of them was said, and `until` the last. Sessions from before
  // December 31, 2026 have no `until`, and `at` is when the whole line was finished.
  at: number
  until?: number
  kind: 'words' | 'code' | 'board'
  quote: string
  // Words that were typed to the assistant, or code of the assistant's that they took.
  assistant?: 'asked' | 'taken'
  // The whiteboard at that moment, by its id in the report's `boards`, and what on it was quoted.
  board?: string
  marked?: string[]
}

export type AreaGrade = {
  id: string
  name: string
  weight: number
  // Both null when it never came up because of the app, the network or the interviewer. `why` says what
  // happened then, and it isn't in the report's score.
  level: Level | null
  // Out of 10, from the level alone.
  score: number | null
  why: string
  evidence: Evidence[]
}

export type Bug = {
  what: string
  at: number
  outcome: 'caught' | 'told' | 'never knew'
  evidence: Evidence[]
}

export type Explained = {
  path: string
  first: number
  last: number
  at: number
  said: string
  does: string
  // Where what they said, or a claim in their resume, doesn't fit the lines.
  differs: string | null
  // The line that `differs` hangs on.
  line: string | null
  resume: string | null
  evidence: Evidence[]
}

export type Report = {
  packTitle: string
  personaName: string
  date: string
  minutes: number
  // Lost is when the app was gone before the interview was over.
  why: 'finished' | 'time' | 'stopped' | 'lost'
  // Null when less than half of it could be judged, because of the app, the network or the interviewer.
  score: number | null
  // See SCALE. Without it, the levels were given more easily too.
  scale?: number
  summary: string
  areas: AreaGrade[]
  // Whose code it is, in a round with an assistant.
  written?: string
  stages: { title: string; startedAt: number; doneAt: number | null; moved: string | null; tests: TestResult | null }[]
  bugs: Bug[]
  // Pieces of their own code that they were asked to explain. Only in a round about their projects.
  code?: Explained[]
  // The whiteboard of a design round: how it was left, and as it was at every quote.
  boards?: BoardAt[]
  neverAsked: { stage: string; about: string; answer: string }[]
  fix: string
}
