import { API, connect, type Failure, failure, type Link } from './elevenlabs.ts'
import { type Ears, type EarsEvents, MIC_RATE } from './types.ts'

const MODEL = 'scribe_v3_live'

// A final comes after 0.4 s of silence when the sentence sounds finished, and after 1.5 s when it doesn't.
// One that comes too early costs little: the reply is dropped if they go on before it makes a sound.
const FINISHED_SILENCE_MS = 400
const UNFINISHED_SILENCE_S = 1.5

const MAX_TERMS = 100
const MAX_TERM_CHARACTERS = 1000

// The microphone sends 0.1 s pieces.
const PIECE_MS = 100
const SILENCE = new Uint8Array((MIC_RATE * 2 * PIECE_MS) / 1000)
// While nobody talks, what went out this long ago isn't kept. A dead connection takes up to 10 s to be
// noticed, and the start of a word can be from before that.
const ARRIVED_AFTER_MS = 12_000
// The limit while talking, or without a connection, is 5 minutes.
const MOST_PIECES = 3000
// What was sent while a final was on its way isn't in it.
const ON_ITS_WAY_MS = 500
// Missed audio is sent at 6 times real speed. ElevenLabs drops a session at about 8 times.
const CATCH_UP_PIECES = 6

// ElevenLabs hangs up after 15 s without audio.
const FILL_AFTER_MS = 5000

const ANSWER_MS = 10_000
// Shorter gaps than this are made up for before anybody notices.
const QUIET_ABOUT_MS = 5000
const SLOWEST_RETRY_MS = 5000
// For what doesn't pass by itself, such as an account without credit.
const REFUSED_RETRY_MS = 30_000

export function createEars(apiKey: string, host = API): Ears {
  let hear = (_pcm: Uint8Array) => {}
  let stop = () => {}

  return {
    start(keyTerms, events) {
      stop()
      return new Promise((resolve) => {
        const session = listen(listenUrl(host, keyTerms), listenUrl(host, []), apiKey, events, resolve)
        hear = session.hear
        stop = session.stop
      })
    },
    hear: (pcm) => hear(pcm),
    async stop() {
      stop()
    },
  }
}

// Never gives up by itself, since what they say in the meantime would be lost.
// `plainUrl` has no terms in it, for when ElevenLabs won't take one of them.
function listen(url: string, plainUrl: string, apiKey: string, events: EarsEvents, onStarted: () => void) {
  let link: Link
  let over = false

  // Audio that hasn't become a final yet. The first `sent` pieces went out on the current connection.
  // A new connection knows nothing of the old one, so it gets all of them again.
  const pieces: { pcm: Uint8Array; sentAt: number }[] = []
  let sent = 0
  let talking = false

  let readyAt: number | null = null
  let troubleSince = performance.now()
  let wait = 0
  let heardAt = performance.now()
  let retryTimer: NodeJS.Timeout | undefined
  let catchUpTimer: NodeJS.Timeout | undefined
  let answerTimer: NodeJS.Timeout | undefined

  const fillTimer = setInterval(() => {
    if (readyAt !== null && performance.now() - heardAt > FILL_AFTER_MS) hear(SILENCE)
  }, FILL_AFTER_MS)

  function open() {
    link = connect(url, apiKey, onMessage, onFail)
    answerTimer = setTimeout(() => link.fail({ message: 'ElevenLabs is not answering.', retry: true }), ANSWER_MS)
  }

  function onMessage(message: any) {
    switch (message.message_type) {
      case 'session_started':
        clearTimeout(answerTimer)
        readyAt = performance.now()
        onStarted()
        return send()
      case 'partial_transcript':
        talking = hasWords(message.text)
        return events.onPartial(talking ? message.text : '')
      case 'committed_transcript':
        while (sent > 0 && performance.now() - pieces[0]!.sentAt >= ON_ITS_WAY_MS) {
          pieces.shift()
          sent--
        }
        talking = false
        // A cough can start a partial that ends as nothing, and nobody should wait for the rest of it.
        if (hasWords(message.text)) events.onFinal(message.text.trim())
        else events.onPartial('')
        return
      case 'invalid_request':
        if (url !== plainUrl) {
          url = plainUrl
          return link.fail({ message: `ElevenLabs didn't take the list of terms to listen for: ${message.error}`, retry: true })
        }
      // falls through
      default:
        if (typeof message.error === 'string') link.fail(failure(message.message_type, message.error))
    }
  }

  function onFail(reason: Failure) {
    const now = performance.now()
    // A connection that held for a while means whatever was wrong before is over.
    if (readyAt !== null && now - readyAt > QUIET_ABOUT_MS) {
      troubleSince = now
      wait = 0
    }
    readyAt = null
    sent = 0
    clearTimeout(answerTimer)
    clearTimeout(catchUpTimer)
    catchUpTimer = undefined

    if (!reason.retry || now - troubleSince >= QUIET_ABOUT_MS) events.onTrouble(reason.message)
    retryTimer = setTimeout(open, reason.retry ? wait : REFUSED_RETRY_MS)
    wait = Math.min(wait * 2 || 500, SLOWEST_RETRY_MS)
  }

  function send() {
    if (readyAt === null || catchUpTimer) return
    for (let i = 0; i < CATCH_UP_PIECES && sent < pieces.length; i++) {
      const piece = pieces[sent++]!
      piece.sentAt = performance.now()
      const { pcm } = piece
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
    while (pieces.length > MOST_PIECES || (!talking && pieces.length > 0 && performance.now() - pieces[0]!.sentAt > ARRIVED_AFTER_MS)) {
      pieces.shift()
      sent--
    }
  }

  function hear(pcm: Uint8Array) {
    if (over) return
    heardAt = performance.now()
    pieces.push({ pcm, sentAt: 0 })
    if (readyAt === null && pieces.length > MOST_PIECES) pieces.shift()
    send()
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
  return { hear, stop }
}

const hasWords = (text: string) => /[\p{L}\p{N}]/u.test(text)

function listenUrl(host: string, keyTerms: string[]) {
  const query = new URLSearchParams({
    model_id: MODEL,
    audio_format: `pcm_${MIC_RATE}`,
    language_code: 'en',
    commit_strategy: 'turn_prediction',
    end_of_turn_silence_ms: String(FINISHED_SILENCE_MS),
    vad_silence_threshold_secs: String(UNFINISHED_SILENCE_S),
  })
  for (const term of fitTerms(keyTerms)) query.append('keyterms', term)
  return `${host.replace(/^http/, 'ws')}/v1/speech-to-text/realtime?${query}`
}

function fitTerms(keyTerms: string[]) {
  // ElevenLabs refuses terms with these characters, and C++ names are full of them.
  const cleaned = keyTerms.map((term) => term.replace(/[<>{}[\]\\]/g, ' ').replace(/\s+/g, ' ').trim())
  let characters = 0
  return [...new Set(cleaned)]
    .filter((term) => term && (characters += term.length) <= MAX_TERM_CHARACTERS)
    .slice(0, MAX_TERMS)
}
