import { createEars } from './ears.ts'
import { API, SAID } from './elevenlabs.ts'
import { createMouth } from './mouth.ts'
import type { Mouth } from './types.ts'
import { DEFAULT_VOICE_ID, listVoices } from './voices.ts'

const LONGEST_MS = 20_000
const NO_SOUND = 'No sound came back from ElevenLabs. Try again in a minute.'

// Saying one word finds a bad key, a plan without this voice or an empty account.
export async function tryVoice(mouth: Mouth): Promise<void> {
  for await (const _ of mouth.speak(words('Hello.'), AbortSignal.timeout(LONGEST_MS))) return
  throw new Error(NO_SOUND)
}

export async function sampleVoice(apiKey: string, voiceId: string, host = API): Promise<Uint8Array> {
  const pieces: Uint8Array[] = []
  const line = words("Hi, good to meet you. Take a moment to read it, and tell me when you're ready.")
  for await (const piece of createMouth(apiKey, voiceId, host).speak(line, AbortSignal.timeout(LONGEST_MS))) pieces.push(piece)
  if (pieces.length === 0) throw new Error(NO_SOUND)
  return Buffer.concat(pieces)
}

// Does each of the three things that an interview needs the key for. It costs the credits of one word.
export async function tryElevenLabsKey(apiKey: string, host = API): Promise<void> {
  const ears = createEars(apiKey, host)
  const uses = {
    'Text to Speech': tryVoice(createMouth(apiKey, DEFAULT_VOICE_ID, host)),
    'Speech to Text': new Promise<void>((resolve, reject) => {
      const onTrouble = (message: string | null) => message && reject(new Error(message))
      ears.start([], { onPartial() {}, onFinal() {}, onLate() {}, onTrouble }).then(resolve)
    }).finally(ears.stop),
    Voices: listVoices(apiKey, host),
  }
  const done = await Promise.allSettled(Object.values(uses))
  const problems = done.map((use) => (use.status === 'rejected' ? (use.reason as Error).message : null))

  const problem = problems.find((message) => message !== null && message !== SAID.permission)
  if (problem === SAID.key) throw new Error("ElevenLabs didn't accept this key. Copy all of it again, or make a new one.")
  if (problem === SAID.voice) {
    throw new Error("This ElevenLabs account can't use the interviewer's voice. The free plan can't, and the Starter plan can.")
  }
  if (problem) throw new Error(problem)

  const locked = Object.keys(uses).filter((_, i) => problems[i] === SAID.permission)
  if (locked.length > 0) {
    const list = new Intl.ListFormat('en').format(locked)
    throw new Error(`This key isn't allowed to use ${list}. Turn that on for it at elevenlabs.io, then save it again.`)
  }
}

async function* words(text: string) {
  yield text
}
