import { PassingError } from '../models/types.ts'
import { whyUnreachable } from '../network.ts'
import { lettersIn, type Spoken } from '../session/spoken.ts'
import { API, fitTerms, httpFailure } from './elevenlabs.ts'
import { MIC_RATE } from './types.ts'

const MODEL = 'scribe_v2'
const BYTES_PER_MS = (MIC_RATE * 2) / 1000
// A pause this long starts a new line, like it does while somebody listens.
const PAUSE_MS = 1500
// So close to the end, a word can be cut in half.
const CUT_MS = 700

// All times are milliseconds from the start of the sound.
export type Line = { text: string; from: number; until: number; spoken: Spoken }

type Word = { text: string; type: string; start?: number | null; end?: number | null }

// Everything that was said in a stretch of sound, at once and not at the speed of speech. When the sound goes
// on, a word that it may break off in is left for later, and `heard` says up to where it got.
export async function hearWhole(
  apiKey: string,
  pcm: Uint8Array,
  { keyTerms = [], goesOn = false, within = 180_000, host = API }: { keyTerms?: string[]; goesOn?: boolean; within?: number; host?: string } = {},
): Promise<{ lines: Line[]; heard: number }> {
  const length = pcm.byteLength / BYTES_PER_MS
  const form = new FormData()
  form.set('model_id', MODEL)
  form.set('file_format', `pcm_s16le_${MIC_RATE / 1000}`)
  form.set('language_code', 'en')
  form.set('tag_audio_events', 'false')
  for (const term of fitTerms(keyTerms, { characters: 50, words: 5 })) form.append('keyterms', term)
  form.set('file', new Blob([new Uint8Array(pcm)]), 'sound.pcm')

  const response = await fetch(`${host}/v1/speech-to-text`, {
    method: 'POST',
    headers: { 'xi-api-key': apiKey },
    body: form,
    signal: AbortSignal.timeout(within),
  }).catch((error) => {
    throw new PassingError(whyUnreachable('ElevenLabs', error), { cause: error })
  })
  const body = await response.text().catch(() => '')
  if (!response.ok) {
    const { message, retry } = httpFailure(response.status, body)
    throw retry ? new PassingError(message) : new Error(message)
  }
  let words: Word[]
  try {
    words = JSON.parse(body).words.filter(({ type }: Word) => type !== 'audio_event')
  } catch {
    throw new PassingError("What ElevenLabs heard couldn't be read. Try again in a minute.")
  }

  const last = words.findLastIndex(({ type }) => type === 'word')
  const broken = goesOn && last >= 0 && (words[last]!.end ?? 0) * 1000 > length - CUT_MS
  // A little before it, but nothing of the word in front of it.
  const before = words.slice(0, Math.max(last, 0)).findLast(({ type }) => type === 'word')?.end ?? 0
  const heard = broken ? Math.max(before, words[last]!.start! - 0.1) * 1000 : length
  const lines: Line[] = []
  for (const { text, type, start, end } of broken ? words.slice(0, last) : words) {
    let line = lines.at(-1)
    if (type !== 'word') {
      if (line) line.text += text
      continue
    }
    const from = (start ?? 0) * 1000
    const until = (end ?? start ?? 0) * 1000
    if (!line || from - line.until > PAUSE_MS) lines.push((line = { text: '', from, until, spoken: [] }))
    line.text += text
    line.until = until
    line.spoken.push([until, lettersIn(line.text)])
  }
  return { lines: lines.map((line) => ({ ...line, text: line.text.trim() })).filter(({ text }) => lettersIn(text) > 0), heard }
}
