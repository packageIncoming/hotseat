import { type BoardAt, boardsIn, changesIn, describeBoard } from '../session/board.ts'
import type { SessionEvent } from '../session/types.ts'
import type { Evidence } from './types.ts'

// Added to what the grader is told about a system design round.
export const DESIGN = `

This was a system design round
- They drew on a whiteboard instead of writing code. The record has it in words: each box with its kind, each arrow with what it goes from and to, text on its own. + is new, - was taken away, ~ was changed. How it was laid out isn't in there, so don't judge that.
- The whiteboard is evidence like their words. In "from" goes the id of its entry, and in "quote" one or more of its lines, copied exactly and without the mark in front. Every line that was there at that moment can be quoted from an entry, also the ones that didn't change.
- A box shows that they drew it, not that they know why. What they said about it shows that. For a level that asks for a reason, a number or a consequence, quote their words.
- What a model made of their drawing by hand is a help for you, not something they said. Never quote it.
- There is no single right design. "Expected" under a question is what a good answer deals with, in whatever way it does. A design you wouldn't have picked, and that holds with the numbers they were given, is no mistake. One that can't hold with those numbers is, and then say in which situation it breaks.
- An estimate counts if it is within about ten times of what the given numbers make it. A slip in the arithmetic that changes no decision doesn't matter.
- Something false about how a machine, a network or a store behaves is false even if the interviewer let it go. Hold it against them only if you are certain, and say in one sentence what is right.
- The interviewer's questions about load, failure and cost are part of the round, not help. Something they brought up before anybody asked is worth more only where a level says so.
- The list of bugs is empty. What is wrong with the design goes in the area it belongs to.`

// What the record says at each saved state, by its id. Moving things around says nothing.
export function boardEntries(events: SessionEvent[]): Map<string, string[]> {
  const states = boardsIn(events)
  return new Map(states.map(({ id, board }, i) => [id, changesIn(states[i - 1]?.board ?? [], board)]))
}

export function finalBoard(events: SessionEvent[]): string | null {
  const last = boardsIn(events).at(-1)
  return last ? `# Whiteboard at the end\n\n[${last.id}]\n${describeBoard(last.board) || 'Nothing on it.'}` : null
}

// As it was when that was said. A line of the candidate's is stamped with when they had finished it.
export function boardWhen(boards: BoardAt[], events: SessionEvent[], from: string): BoardAt | undefined {
  const at = events.find((e) => (e.type === 'said' || e.type === 'board') && e.id === from)?.at
  return at === undefined ? undefined : (boards.find(({ id }) => id === from) ?? boards.findLast((one) => one.at <= at))
}

// The ones that a quote points at, and how it was left.
export function boardsToShow(events: SessionEvent[], evidence: Evidence[]): BoardAt[] | undefined {
  const boards = boardsIn(events)
  if (!boards.length) return
  const used = new Set(evidence.map(({ board }) => board))
  return boards.filter(({ id }, i) => used.has(id) || i === boards.length - 1)
}
