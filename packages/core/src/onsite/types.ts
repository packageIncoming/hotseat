import type { Evidence } from '../report/types.ts'

// Several interviews on one day. Each is an ordinary session with its own folder. This only says which
// ones belong together, and is saved next to them once the first one starts.
export type Onsite = {
  id: string
  date: string
  rounds: OnsiteRound[]
  breakMinutes: number
  // When the next round starts, in milliseconds since 1970. Null when it waits for the person.
  nextAt: number | null
  // They ended it before the last round.
  stopped: boolean
}

export type OnsiteRound = {
  // As in the calendar.
  kind: string
  minutes: number
  packId: string
  personaId: string
  // The interviewer was drawn, so nobody is told who it is before the report.
  drawn: boolean
  // Null until the round starts.
  sessionId: string | null
}

// Something that only shows when the rounds are read together. Rounds count from 1.
export type Finding = {
  what: string
  rounds: number[]
  // Quotes the reports already had. Empty when it rests on something that left no words behind.
  evidence: (Evidence & { round: number })[]
}

export type Scorecard = {
  date: string
  // As in the reports. Left out when a round of it was graded before the scale got stricter.
  scale?: number
  // The average of the rounds that have one, counted by their planned minutes. Null when none does.
  score: number | null
  rounds: {
    round: number
    sessionId: string
    kind: string
    minutes: number
    packTitle: string
    personaName: string
    score: number | null
    line: string
  }[]
  // Rounds that took place and couldn't be graded, with the reason. Left out when there are none.
  missing?: { round: number; sessionId: string; kind: string; minutes: number; why: string }[]
  repeated: Finding[]
  // How the later rounds went next to the earlier ones. Null when there was only one.
  later: Finding | null
  fix: string
}
