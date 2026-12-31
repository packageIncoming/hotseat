import { API, connect, DEAD_AFTER_MS, type Failure, failure, fitTerms, type Link } from './elevenlabs.ts'
import { type Ears, type EarsEvents, MIC_RATE } from './types.ts'
import { hearWhole } from './whole.ts'

const MODEL = 'scribe_v3_live'

// A final comes after 0.4 s of silence when the sentence sounds finished, and after 1.5 s when it doesn't.
// One that comes too early costs little: the reply is dropped if they go on before it makes a sound.
const FINISHED_SILENCE_MS = 400
const UNFINISHED_SILENCE_S = 1.5

// The microphone sends 0.1 s pieces.
const PIECE_MS = 100
const PIECE_BYTES = (MIC_RATE * 2 * PIECE_MS) / 1000
const SILENCE = new Uint8Array(PIECE_BYTES)
// While nobody talks, what went out this long ago isn't kept. The start of a word can be from just before
// a dead connection was noticed.
const ARRIVED_AFTER_MS = DEAD_AFTER_MS + 4000
// 15 minutes, for someone who talks on without a connection.
const MOST_PIECES = 9000
// What was sent while a final was on its way isn't in it.
const ON_ITS_WAY_MS = 500
// Missed sound is sent at 6 times the speed of speech, since ElevenLabs drops a session at about 8 times. More
// than 15 s of it goes as a whole, or they would wait half a minute for an answer.
const CATCH_UP_PIECES = 6
const MANY_PIECES = 150
// Room noise stays below it.
const LOUD = 300

// ElevenLabs hangs up after 15 s without audio.
const FILL_AFTER_MS = 5000

const ANSWER_MS = 10_000
// Shorter gaps than this are made up for before anybody notices.
const QUIET_ABOUT_MS = 5000
const SLOWEST_RETRY_MS = 5000
// For what doesn't pass by itself, such as an account without credit.
const REFUSED_RETRY_MS = 30_000

// `end` is where it ends in the sound of the session, in seconds, which only counts what was sent. `known`
// means that its words have come.
type Piece = { pcm: Uint8Array; heardAt: number; sentAt: number; end: number; known: boolean }

export function createEars(apiKey: string, host = API): Ears {
  let ears: Pick<Ears, 'hear' | 'unheard'> & { stop(): void } = { hear() {}, unheard: () => null, stop() {} }

  return {
    start(keyTerms, events) {
      ears.stop()
      return new Promise((resolve) => {
        ears = listen({ apiKey, host, keyTerms }, events, resolve)
      })
    },
    hear: (pcm) => ears.hear(pcm),
    unheard: () => ears.unheard(),
    async stop() {
      ears.stop()
    },
  }
}

// Never gives up by itself, since what they say in the meantime would be lost.
function listen({ apiKey, host, keyTerms }: { apiKey: string; host: string; keyTerms: string[] }, events: EarsEvents, onStarted: () => void) {
  // ElevenLabs may not take all of this together, one of the terms, or going on with a session from this
  // account. So these ask for less and less, and the first one that brings back words is kept. It can't
  // go on with a session that leaves out background voices.
  const urls = [listenUrl(host, keyTerms, { filter_background_audio: 'true' }), listenUrl(host, keyTerms, { enable_session_resume: 'true' }), listenUrl(host, [])]
  let asks = 0
  let proven = false
  let link: Link
  let over = false

  // What ElevenLabs goes on with after the connection was gone. It says up to where it knows the words, so
  // nothing gets lost and nothing comes twice. Null when it can't go on, and then that is worked out here.
  let session: { id: string; token: string; segment: number } | null = null
  let position = 0

  // The first `sent` pieces went out on the current connection.
  let pieces: Piece[] = []
  let sent = 0
  let talking = false
  let hearingWhole = false
  // The last final, and what of it a new connection may hear again, since it can get some of the same audio.
  let last = ''
  let again = ''

  let readyAt: number | null = null
  let troubleSince = performance.now()
  let told = false
  let wait = 0
  let heardAt = performance.now()
  let retryTimer: NodeJS.Timeout | undefined
  let catchUpTimer: NodeJS.Timeout | undefined
  let answerTimer: NodeJS.Timeout | undefined

  const fillTimer = setInterval(() => {
    if (readyAt !== null && performance.now() - heardAt > FILL_AFTER_MS) hear(SILENCE)
  }, FILL_AFTER_MS)

  function open() {
    const goOn = session && { 'xi-session-id': session.id, 'xi-resume-token': session.token, 'xi-resume-last-segment-index': String(session.segment) }
    link = connect(urls[asks]!, apiKey, onMessage, onFail, goOn ?? {})
    answerTimer = setTimeout(() => link.fail({ message: 'ElevenLabs is not answering.', retry: true }), ANSWER_MS)
  }

  function onMessage(message: any) {
    switch (message.message_type) {
      case 'session_started':
        session = message.resume_token ? { id: message.session_id, token: message.resume_token, segment: -1 } : null
        position = 0
        pieces = pieces.filter(({ known }) => !known)
        return ready()
      case 'session_resumed': {
        session!.token = message.resume_token
        const known = message.last_committed_transcript
        if (known) onFinal(known.text, known.segment_index)
        position = message.audio_position_seconds
        pieces = pieces.flatMap((piece) => {
          const left = Math.round((piece.end - position) * MIC_RATE) * 2
          return left <= 0 ? [] : [left < piece.pcm.byteLength ? { ...piece, pcm: piece.pcm.subarray(-left) } : piece]
        })
        return ready()
      }
      case 'partial_transcript':
        proven = true
        talking = hasWords(message.text)
        return events.onPartial(talking ? message.text : '')
      case 'committed_transcript':
        return onFinal(message.text, message.segment_index)
      // One piece that it can't use. If that ends the session, it hangs up.
      case 'input_error':
        return
      default:
        if (typeof message.error === 'string') link.fail(failure(message.message_type, message.error))
    }
  }

  function onFinal(text: string, segment?: number) {
    if (session && segment !== undefined) {
      if (segment <= session.segment) return
      session.segment = segment
    }
    for (const piece of pieces.slice(0, sent)) piece.known ||= performance.now() - piece.sentAt >= ON_ITS_WAY_MS
    talking = false
    // A cough can start a partial that ends as nothing, and nobody should wait for the rest of it.
    const letters = lettersOf(text)
    if (letters && !again.endsWith(letters)) {
      last = letters
      events.onFinal(text.trim())
    } else events.onPartial('')
    again = ''
  }

  function ready() {
    clearTimeout(answerTimer)
    readyAt = performance.now()
    again = session ? '' : last
    sent = 0
    talking = false
    for (const piece of pieces) Object.assign(piece, { known: false, end: Infinity })
    onStarted()
    if (told) events.onTrouble(null)
    told = false
    if (pieces.length > MANY_PIECES && !hearingWhole) void catchUp()
    else send()
  }

  // What a long gap left behind. The end of it, where a word may be cut in half, goes the usual way.
  async function catchUp() {
    hearingWhole = true
    const missed = [...pieces]
    // The usual way takes a sixth of the time it lasted, so there is no point in waiting much longer.
    const within = 10_000 + Math.round((missed.length * PIECE_MS) / CATCH_UP_PIECES)
    try {
      const { lines, heard } = await hearWhole(apiKey, together(missed), { keyTerms, goesOn: true, within, host })
      if (over) return
      const ago = (ms: number) => performance.now() - missed[Math.min(Math.floor(ms / PIECE_MS), missed.length - 1)]!.heardAt
      const done = new Set(missed.slice(0, Math.round(heard / PIECE_MS)))
      pieces = pieces.filter((piece) => !done.has(piece))
      if (lines.length) events.onLate(lines.map(({ text, until, spoken }) => ({ text, ago: ago(until), spoken: spoken.map(([at, letters]) => [ago(at), letters]) })))
    } catch {
      // Then all of it goes the usual way, which only takes longer.
    }
    hearingWhole = false
    send()
  }

  function onFail(reason: Failure) {
    const now = performance.now()
    // A connection that held for a while means whatever was wrong before is over.
    if (readyAt !== null && now - readyAt > QUIET_ABOUT_MS) {
      troubleSince = now
      wait = 0
    }
    readyAt = null
    clearTimeout(answerTimer)
    clearTimeout(catchUpTimer)
    catchUpTimer = undefined
    // It can be the old session that is refused, so a new one gets a try first.
    const goesOn = reason.retry || session !== null
    if (!proven && !session && (!reason.retry || reason.hungUp)) {
      asks = (asks + 1) % urls.length
      if (asks > 0) return open()
    }
    if (!reason.retry) session = null

    if (!goesOn || now - troubleSince >= QUIET_ABOUT_MS) {
      told = true
      events.onTrouble(reason.message)
    }
    retryTimer = setTimeout(open, goesOn ? wait : REFUSED_RETRY_MS)
    wait = Math.min(wait * 2 || 500, SLOWEST_RETRY_MS)
  }

  function send() {
    if (readyAt === null || catchUpTimer || hearingWhole || over) return
    for (let i = 0; i < CATCH_UP_PIECES && sent < pieces.length; i++) {
      const piece = pieces[sent++]!
      const { pcm } = piece
      piece.sentAt = performance.now()
      piece.end = position += pcm.byteLength / 2 / MIC_RATE
      link.send({
        message_type: 'input_audio_chunk',
        audio_base_64: Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString('base64'),
        commit: false,
        sample_rate: MIC_RATE,
      })
    }
    if (sent < pieces.length) {
      catchUpTimer = setTimeout(() => {
        catchUpTimer = undefined
        send()
      }, PIECE_MS)
      return
    }
    const settled = pieces.findIndex((piece) => performance.now() - piece.sentAt <= ARRIVED_AFTER_MS || (talking && !piece.known))
    pieces.splice(0, settled)
    sent = pieces.length
  }

  function hear(pcm: Uint8Array) {
    if (over) return
    heardAt = performance.now()
    pieces.push({ pcm, heardAt, sentAt: Infinity, end: Infinity, known: false })
    if (pieces.length > MOST_PIECES) {
      pieces.shift()
      sent = Math.max(0, sent - 1)
    }
    send()
  }

  function unheard() {
    const works = readyAt !== null && !hearingWhole && sent === pieces.length && link.answers()
    if (works && !talking) return null
    const left = pieces.filter(({ known }) => !known)
    if (!left.some(({ pcm }) => isLoud(pcm))) return null
    return { pcm: together(left), ago: performance.now() - left[0]!.heardAt, lost: !works }
  }

  function stop() {
    over = true
    clearInterval(fillTimer)
    clearTimeout(retryTimer)
    clearTimeout(catchUpTimer)
    clearTimeout(answerTimer)
    link.close()
  }

  open()
  return { hear, unheard, stop }
}

const lettersOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]/gu)?.join('') ?? ''
const hasWords = (text: string) => lettersOf(text) !== ''

const together = (pieces: Piece[]) => Buffer.concat(pieces.map(({ pcm }) => pcm))

function isLoud(pcm: Uint8Array): boolean {
  const samples = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength)
  for (let i = 0; i + 1 < pcm.byteLength; i += 2) if (Math.abs(samples.getInt16(i, true)) > LOUD) return true
  return false
}

function listenUrl(host: string, keyTerms: string[], more: Record<string, string> = {}) {
  const query = new URLSearchParams({
    model_id: MODEL,
    audio_format: `pcm_${MIC_RATE}`,
    language_code: 'en',
    commit_strategy: 'turn_prediction',
    end_of_turn_silence_ms: String(FINISHED_SILENCE_MS),
    vad_silence_threshold_secs: String(UNFINISHED_SILENCE_S),
    ...more,
  })
  for (const term of fitTerms(keyTerms)) query.append('keyterms', term)
  return `${host.replace(/^http/, 'ws')}/v1/speech-to-text/realtime?${query}`
}
