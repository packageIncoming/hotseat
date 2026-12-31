import { createEars } from './ears.ts'
import { API, SAID } from './elevenlabs.ts'
import { createMouth } from './mouth.ts'
import { MIC_RATE, type Mouth, VOICE_RATE } from './types.ts'
import { DEFAULT_VOICE_ID, listVoices } from './voices.ts'

const LONGEST_MS = 20_000
const SAMPLE = "Hi, good to meet you. Take a moment to read it, and tell me when you're ready."
const NO_SOUND = 'No sound came back from ElevenLabs. Try again in a minute.'

// Saying one word finds a bad key, a plan without this voice or an empty account.
export async function tryVoice(mouth: Mouth): Promise<void> {
  for await (const _ of mouth.speak(words('Hello.'), AbortSignal.timeout(LONGEST_MS))) return
  throw new Error(NO_SOUND)
}

export async function sampleVoice(apiKey: string, voiceId: string, host = API): Promise<Uint8Array> {
  const pieces: Uint8Array[] = []
  for await (const piece of createMouth(apiKey, voiceId, host).speak(words(SAMPLE), AbortSignal.timeout(LONGEST_MS))) pieces.push(piece)
  if (pieces.length === 0) throw new Error(NO_SOUND)
  return Buffer.concat(pieces)
}

// Lets ElevenLabs hear what sampleVoice gave, so this says nothing about the microphone. Fails if most of it
// isn't understood.
export async function tryHearing(apiKey: string, sample: Uint8Array, signal: AbortSignal, host = API): Promise<void> {
  const ears = createEars(apiKey, host)
  const wanted = wordsIn(SAMPLE)
  let heard = ''
  try {
    await new Promise<void>((resolve, reject) => {
      const late = () =>
        reject(new Error(heard ? `It understood "${heard}" where "${SAMPLE}" was said. Try again.` : 'ElevenLabs heard nothing in a sentence that it had spoken itself. Try again in a minute.'))
      AbortSignal.any([signal, AbortSignal.timeout(LONGEST_MS)]).addEventListener('abort', late, { once: true })
      const onFinal = (text: string) => {
        heard = `${heard} ${text}`.trim()
        const found = wordsIn(heard)
        if (wanted.filter((word) => found.includes(word)).length >= wanted.length * 0.7) resolve()
      }
      // Terms like the ones that an interview sends.
      void ears.start(['Hotseat', 'std::vector<int>'], {
        onPartial() {},
        onFinal,
        onLate: (lines) => onFinal(lines.map(({ text }) => text).join(' ')),
        onTrouble: (message) => message && reject(new Error(message)),
      })
      for (const piece of asFromMic(sample)) ears.hear(piece)
    })
  } finally {
    await ears.stop()
  }
}

const wordsIn = (text: string): string[] => text.toLowerCase().match(/[a-z']+/g) ?? []

// In the rate and the pieces of 0.1 s that the microphone sends, with two seconds of silence at the end.
function asFromMic(sample: Uint8Array): Uint8Array[] {
  const from = new Int16Array(sample.slice().buffer, 0, sample.length >> 1)
  const step = VOICE_RATE / MIC_RATE
  const length = Math.floor(from.length / step)
  const to = new Int16Array(length + 2 * MIC_RATE)
  for (let i = 0; i < length; i++) {
    const at = Math.floor(i * step)
    to[i] = Math.round(from[at]! + ((from[at + 1] ?? 0) - from[at]!) * (i * step - at))
  }
  const piece = MIC_RATE / 10
  return Array.from({ length: Math.ceil(to.length / piece) }, (_, i) => {
    const samples = new Int16Array(piece)
    samples.set(to.subarray(i * piece, (i + 1) * piece))
    return new Uint8Array(samples.buffer)
  })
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
