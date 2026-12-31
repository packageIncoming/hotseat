import type { PackMeta } from '../pack/schema.ts'
import type { Evidence } from '../report/types.ts'

// What one session showed about how the person works, named so that it adds up across sessions.
export type Pattern = {
  // Reused word for word when an earlier session showed the same thing.
  name: string
  kind: 'concept' | 'habit'
  outcome: 'slipped' | 'handled'
  // What happened this time, in one sentence.
  what: string
  // Empty when it rests on something that left no words behind, like a question never asked.
  evidence: Evidence[]
}

export type SessionPatterns = { patterns: Pattern[] }

export type Moment = {
  sessionId: string
  packTitle: string
  date: string
  outcome: Pattern['outcome']
  what: string
  evidence: Evidence[]
}

export type Topic = {
  name: string
  kind: Pattern['kind']
  // Newest first.
  moments: Moment[]
  slipped: number
  handled: number
  // Handled in the two latest sessions where it came up, after slipping before.
  improving: boolean
}

export type Progress = {
  // Oldest first.
  sessions: {
    id: string
    packTitle: string
    type: PackMeta['type'] | null
    personaName: string
    date: string
    minutes: number
    // Graded before the scale got stricter.
    old: boolean
    // Null when too little of it could be judged.
    score: number | null
    areas: { id: string; name: string; score: number | null }[]
  }[]
  // The ones that keep happening first.
  weak: Topic[]
  // Handled every time, or improving.
  strong: Topic[]
  // Graded sessions whose patterns haven't been read yet.
  unread: string[]
}
