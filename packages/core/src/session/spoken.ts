// How much of a sentence had come in, and when, as it was being said. It counts only letters and
// digits, because speech recognition settles punctuation, capitals and spaces at the end.
export type Spoken = [at: number, letters: number][]

export const lettersIn = (text: string) => text.match(/[\p{L}\p{N}]/gu)?.length ?? 0

// What comes in can also be a shorter version of what was there, or the start of something new.
export function hearMore(spoken: Spoken, at: number, text: string): Spoken {
  const count = lettersIn(text)
  return [...spoken.filter(([, before]) => before < count), [at, count]]
}

// Words come in a moment after they are said, and several at once.
const BEHIND_MS = 1000

// When the words from `start` to `end` were said, or as good as.
export function whenSaid(said: { at: number; text: string; spoken: Spoken }, start: number, end: number) {
  const before = lettersIn(said.text.slice(0, start))
  const cameIn = (count: number) => said.spoken.find(([, so]) => so >= count)?.[0] ?? said.at
  const previous = said.spoken.findLast(([, so]) => so <= before)?.[0] ?? 0
  return { at: Math.max(previous, cameIn(before + 1) - BEHIND_MS), until: cameIn(lettersIn(said.text.slice(0, end))) }
}
