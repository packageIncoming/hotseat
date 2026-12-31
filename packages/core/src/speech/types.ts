// PCM is signed 16-bit little-endian mono in both directions.
export const MIC_RATE = 16000
export const VOICE_RATE = 24000

export type EarsEvents = {
  // Words so far in the current utterance. Replaces the previous partial.
  onPartial(text: string): void
  // A finished utterance.
  onFinal(text: string): void
  // It can't hear right now. It goes on trying, and then gets to hear what it missed.
  onTrouble(message: string): void
}

export type Ears = {
  // Done once it hears. However long that takes, it gets to hear all of it.
  start(keyTerms: string[], events: EarsEvents): Promise<void>
  hear(pcm: Uint8Array): void
  stop(): Promise<void>
}

export type Mouth = {
  // Yields PCM as soon as the first words are ready.
  speak(text: AsyncIterable<string>, signal: AbortSignal): AsyncIterable<Uint8Array>
}
