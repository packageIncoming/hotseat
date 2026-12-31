import type { Level } from '../pack/schema.ts'
import type { TestResult } from '../run/types.ts'

export type Evidence = {
  // Id of a `said` or `code` event.
  from: string
  at: number
  kind: 'words' | 'code'
  quote: string
}

export type AreaGrade = {
  id: string
  name: string
  weight: number
  level: Level
  // Out of 10, from the level alone.
  score: number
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
  why: 'finished' | 'time' | 'stopped'
  score: number
  summary: string
  areas: AreaGrade[]
  stages: { title: string; startedAt: number; doneAt: number | null; moved: string | null; tests: TestResult | null }[]
  bugs: Bug[]
  // Pieces of their own code that they were asked to explain. Only in a round about their projects.
  code?: Explained[]
  neverAsked: { stage: string; about: string; answer: string }[]
  fix: string
}
