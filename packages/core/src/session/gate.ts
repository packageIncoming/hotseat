import type { Persona } from '../persona/persona.ts'

// Nothing is typed, and nobody is talked over, this soon after a keystroke.
export const TYPING_MS = 2000

export type Moment = {
  now: number
  lastSpokeAt: number
  lastTypedAt: number
  questionOpen: boolean
  candidateTalking: boolean
  ending: boolean
}

// Whether the interviewer may say something nobody asked for.
export function mayInterject(persona: Persona, pace: number, m: Moment): boolean {
  if (m.ending || m.candidateTalking || m.questionOpen) return false
  if (m.now - m.lastSpokeAt < persona.gap_seconds * pace * 1000) return false
  return persona.cuts_in || m.now - m.lastTypedAt >= TYPING_MS
}

// Nobody may type while the candidate does.
export const mayType = (now: number, lastTypedAt: number) => now - lastTypedAt >= TYPING_MS
