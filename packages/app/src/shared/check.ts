import type { Role } from '@hotseat/core'

// `window.hotseat.check`: tries what an interview needs, for real. Each gives up after a minute and fails with
// what is wrong and what to do. Nothing of it is kept.
export type CheckApi = {
  // Lets ElevenLabs hear what sampleVoice gave.
  hearing(sample: Uint8Array): Promise<void>
  // Asks for everything that a model is ever asked for in that role. Returns what only worked in another way
  // than it was meant to, or null.
  role(role: Role): Promise<string | null>
  // Builds, runs, stops and tests a small C++ program.
  code(): Promise<void>
  folders(): Promise<void>
  // Ends the ones that are going on.
  stop(): Promise<void>
  // The same text without the keys, the LeetCode session and the name of the home folder.
  clean(text: string): Promise<string>
}
