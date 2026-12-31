import type { Spoken } from '../session/spoken.ts'

// PCM is signed 16-bit little-endian mono in both directions.
export const MIC_RATE = 16000
export const VOICE_RATE = 24000

export type EarsEvents = {
  // Words so far in the current utterance. Replaces the previous partial.
  onPartial(text: string): void
  // A finished utterance.
  onFinal(text: string): void
  // What it missed while it couldn't hear, all at once.
  onLate(lines: LateLine[]): void
  // It can't hear right now. It goes on trying, and then gets to hear what it missed. Null when it is over.
  onTrouble(message: string | null): void
}

// All times are how long ago something was said, in milliseconds.
export type LateLine = { text: string; ago: number; spoken: Spoken }

export type Ears = {
  // Done once it hears. However long that takes, it gets to hear all of it.
  start(keyTerms: string[], events: EarsEvents): Promise<void>
  hear(pcm: Uint8Array): void
  // The sound that nobody knows the words of yet, and how long ago it starts. Null when there is none.
  // `lost` when not even a part of it was heard.
  unheard(): { pcm: Uint8Array; ago: number; lost: boolean } | null
  stop(): Promise<void>
}

export type Mouth = {
  // Yields PCM as soon as the first words are ready.
  speak(text: AsyncIterable<string>, signal: AbortSignal): AsyncIterable<Uint8Array>
}
