import type { SessionPatterns } from '../progress/types.ts'
import type { Rematch } from './types.ts'

// What a session counts for in progress. The report can show the same weak point that the
// interviewer was after, and the closer look at it wins, so that each counts once and the two never
// say different things.
export function withRematch(read: SessionPatterns | null, rematch: Rematch | null): SessionPatterns | null {
  if (!read || !rematch?.found) return read
  const { found } = rematch
  return {
    patterns: [
      ...read.patterns.filter(({ name }) => !found.some((f) => f.name === name)),
      ...found.flatMap(({ name, kind, outcome, what, evidence }) =>
        outcome === 'never came up' ? [] : [{ name, kind, outcome, what, evidence }],
      ),
    ],
  }
}
