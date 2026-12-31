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
  neverAsked: { stage: string; about: string; answer: string }[]
  fix: string
}
