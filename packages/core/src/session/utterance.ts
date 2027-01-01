import type { Mouth } from '../speech/types.ts'
import { VOICE_RATE } from '../speech/types.ts'
import { steady, Words } from './stream.ts'
import type { Clock, SessionUpdate } from './types.ts'

const VOICE_STALL_MS = 15_000
// How late the end of the sound may be. Past that, nothing is playing it.
const PLAYBACK_SLACK_MS = 3_000
const HOLD_STEP_MS = 100
const BYTES_PER_MS = (VOICE_RATE * 2) / 1000
// About how long a character takes to say, for when only part of the sound is here.
export const MS_PER_CHARACTER = 65

export type Outcome = { heard: string; rest: string; cut: boolean }

type Options = {
  unprompted: boolean
  uninterruptible: boolean
  // Somebody talks without a pause, so it doesn't wait for one.
  keptOut: boolean
  // When the candidate stopped talking, if this answers them.
  answers: number | null
}

type Outside = {
  mouth: Mouth
  clock: Clock
  startedAt: number
  update(update: SessionUpdate): void
  problem(message: string): void
  onSound(): void
  // Whether the candidate is in the middle of saying something.
  talking(): boolean
}

// One go at speaking: from the model call that words it to the end of playback.
export class Utterance {
  id: string
  options: Options
  words = new Words()
  at: number
  audioAt: number | null = null
  // When the model was asked, when its first word came, and when the first sound was ready.
  askedAt = 0
  wordedAt = 0
  voicedAt = 0
  outcome: Outcome | null = null
  recorded = false
  stopped: Promise<null>
  #abort = new AbortController()
  #outside: Outside
  #soundMs = 0
  // When the sound so far will have played. It stops and waits when the rest is late.
  #playedAt = 0
  #allSound = false
  #shown = ''
  #onPlayed = () => {}
  #early: { sound: AsyncGenerator<Uint8Array>; first: Promise<IteratorResult<Uint8Array>> } | null = null

  constructor(id: string, options: Options, outside: Outside) {
    this.id = id
    this.options = options
    this.#outside = outside
    this.at = outside.clock.now() - outside.startedAt
    this.stopped = new Promise((resolve) => this.signal.addEventListener('abort', () => resolve(null), { once: true }))
  }

  get signal(): AbortSignal {
    return this.#abort.signal
  }

  interrupt(): void {
    if (this.signal.aborted) return
    this.#abort.abort()
    if (this.audioAt !== null && !this.outcome) this.#outside.update({ type: 'audio_stop' })
  }

  played(): void {
    this.#onPlayed()
  }

  // Connects the voice before there are any words, so that wait overlaps with the model's.
  warmUp(): void {
    const sound = this.#sound(this.signal)
    const first = sound.next()
    first.catch(() => {})
    this.#early = { sound, first }
  }

  async speak(): Promise<Outcome> {
    if (!this.signal.aborted) await Promise.race([this.#play(), this.stopped])
    return this.conclude()
  }

  // Settles, once, what was heard of it.
  conclude(): Outcome {
    if (this.outcome) return this.outcome
    const text = this.words.text.trim()
    const cut = this.signal.aborted
    const heard = cut ? this.#heardSoFar(text) : text
    this.#show(heard)
    this.outcome = { heard, rest: text.slice(heard.length).trim(), cut }
    return this.outcome
  }

  #sound(signal: AbortSignal): AsyncGenerator<Uint8Array> {
    return steady(this.#outside.clock, VOICE_STALL_MS, this.#outside.mouth.speak(this.words, signal))
  }

  async #play(): Promise<void> {
    const { clock, update, problem, onSound, startedAt } = this.#outside
    for (let attempt = 1; ; attempt++) {
      const quit = new AbortController()
      const sound = (attempt === 1 && this.#early?.sound) || this.#sound(AbortSignal.any([this.signal, quit.signal]))
      const first = (attempt === 1 && this.#early?.first) || sound.next()
      try {
        for (let next = await first; !next.done; next = await sound.next()) {
          const pcm = next.value
          if (this.audioAt === null) {
            this.voicedAt = clock.now()
            await this.#waitForQuiet()
          }
          if (this.signal.aborted) return
          if (this.audioAt === null) {
            this.audioAt = clock.now()
            this.at = this.audioAt - startedAt
            onSound()
            void this.words.finished.then(() => this.#show(this.words.text.trim()))
          }
          const ms = pcm.byteLength / BYTES_PER_MS
          this.#soundMs += ms
          this.#playedAt = Math.max(this.#playedAt, clock.now()) + ms
          update({ type: 'audio', utteranceId: this.id, pcm })
        }
        if (this.signal.aborted) return
        if (this.audioAt === null) throw new Error('No sound came back.')
        this.#allSound = true
        break
      } catch (error) {
        quit.abort()
        if (this.signal.aborted) return
        if (this.audioAt === null && attempt === 1) continue
        problem(`The interviewer's voice failed. Its words are in the transcript. ${messageOf(error)}`)
        break
      }
    }
    await this.words.finished
    if (this.audioAt === null || this.signal.aborted) return
    update({ type: 'audio_end', utteranceId: this.id })
    await new Promise<void>((resolve) => {
      const cancel = clock.after(Math.max(0, this.#playedAt - clock.now()) + PLAYBACK_SLACK_MS, () => {
        // Speakers that come back later would still play it, over whatever is going on by then.
        if (!this.outcome) update({ type: 'audio_stop' })
        resolve()
      })
      this.#onPlayed = () => {
        cancel()
        resolve()
      }
    })
  }

  async #waitForQuiet(): Promise<void> {
    const { clock, talking } = this.#outside
    while (!this.options.uninterruptible && !this.options.keptOut && !this.signal.aborted && talking())
      await new Promise<void>((resolve) => clock.after(HOLD_STEP_MS, resolve))
  }

  // Puts the words in the transcript on screen.
  #show(text: string): void {
    if (this.outcome || text === this.#shown) return
    this.#shown = text
    this.#outside.update({ type: 'said', id: this.id, who: 'interviewer', text, at: this.at })
  }

  // An estimate, from how much of the sound had been played.
  #heardSoFar(text: string): string {
    if (this.audioAt === null || !this.#soundMs) return ''
    const totalMs = this.#allSound ? this.#soundMs : Math.max(this.#soundMs, text.length * MS_PER_CHARACTER)
    const share = (this.#soundMs - Math.max(0, this.#playedAt - this.#outside.clock.now())) / totalMs
    if (share >= 1) return text
    return text.slice(0, Math.ceil(text.length * share)).replace(/\S*$/, '').trim()
  }
}

export function messageOf(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return /[.!?]$/.test(message) ? message : `${message}.`
}
