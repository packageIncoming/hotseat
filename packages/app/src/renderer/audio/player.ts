import type { SoundDevice } from '../../shared/api.ts'
import { findDevice, listDevices, oneAtATime } from './devices.ts'
import { setTrouble } from './trouble.ts'

export const VOICE_RATE = 24000

// A little slack before the first piece, so the second one has time to arrive.
const HEAD_START_S = 0.05

const RETRY_MS = 500
const START_MS = 1500

export const NOT_PLAYING = "Your computer isn't playing Hotseat's sound. Check your speakers or headphones, or pick another speaker."

type Utterance = { playing: number; ended: boolean }

let context: AudioContext | undefined
let wanted: SoundDevice | null = null
let retry: ReturnType<typeof setTimeout> | undefined

function output() {
  if (!context) {
    context = new AudioContext({ sampleRate: VOICE_RATE })
    // The context stops when its device fails. What it had left to play waits until it runs again.
    context.onerror = tryAgain
    navigator.mediaDevices.addEventListener('devicechange', () => void tune())
  }
  return context
}

function tryAgain() {
  clearTimeout(retry)
  retry = setTimeout(() => void tune(), RETRY_MS)
}

// Moves the sound to the chosen speaker, or to the system's default when that one isn't connected.
// Returns what keeps it from being heard, or null.
const tune = oneAtATime(async (): Promise<string | null> => {
  const speakers = output()
  const list = await listDevices('audiooutput')
  const id = findDevice(list, wanted)?.id ?? ''
  if (speakers.sinkId !== id) await speakers.setSinkId(id).catch(() => speakers.setSinkId('')).catch(() => {})
  // Starting never finishes while there is nothing to play through.
  await Promise.race([speakers.resume().catch(() => {}), new Promise((done) => setTimeout(done, START_MS))])

  const problem =
    list.standard === null ? 'No speaker or headphones were found. Plug some in.' : speakers.state !== 'running' ? NOT_PLAYING : null
  setTrouble('speaker', problem ? { message: problem, broken: true } : null)
  if (problem) tryAgain()
  return problem
})

// `onPlayed` is called when an utterance has been heard to its end. One cut off by `stop` never is.
// Uses the speaker saved in Settings unless given another one. `onSound` gets everything that is
// played, and in how many seconds it starts.
export function createPlayer(
  onPlayed: (utteranceId: string) => void,
  choice?: SoundDevice | null,
  onSound?: (samples: Int16Array, startsIn: number) => void,
) {
  const speakers = output()
  const utterances = new Map<string, Utterance>()
  const sources = new Set<AudioBufferSourceNode>()
  let nextStart = 0

  async function choose() {
    wanted = choice === undefined ? (await window.hotseat.settings()).speaker : choice
    return tune()
  }

  function utterance(id: string) {
    let found = utterances.get(id)
    if (!found) utterances.set(id, (found = { playing: 0, ended: false }))
    return found
  }

  function check(id: string, { playing, ended }: Utterance) {
    if (playing > 0 || !ended) return
    utterances.delete(id)
    onPlayed(id)
  }

  return {
    // What keeps the chosen speaker from being heard, or null once sound can play.
    ready: choose(),
    push(utteranceId: string, pcm: Uint8Array) {
      if (pcm.length < 2) return
      const samples = new Int16Array(pcm.slice().buffer, 0, pcm.length >> 1)
      const buffer = speakers.createBuffer(1, samples.length, VOICE_RATE)
      buffer.getChannelData(0).set(Float32Array.from(samples, (sample) => sample / 32768))

      const source = speakers.createBufferSource()
      source.buffer = buffer
      source.connect(speakers.destination)
      if (nextStart < speakers.currentTime) nextStart = speakers.currentTime + HEAD_START_S
      source.start(nextStart)
      onSound?.(samples, nextStart - speakers.currentTime)
      nextStart += buffer.duration

      const owner = utterance(utteranceId)
      owner.playing++
      sources.add(source)
      source.onended = () => {
        sources.delete(source)
        owner.playing--
        check(utteranceId, owner)
      }
    },
    end(utteranceId: string) {
      const owner = utterance(utteranceId)
      owner.ended = true
      check(utteranceId, owner)
    },
    stop() {
      for (const source of sources) {
        source.onended = null
        source.stop()
        source.disconnect()
      }
      sources.clear()
      utterances.clear()
      nextStart = 0
    },
  }
}
