import https from 'node:https'
import WebSocket from 'ws'
import { turnedAway, whyUnreachable } from '../network.ts'

export const API = 'https://api.elevenlabs.io'

export type Failure = {
  message: string
  // Trying again might work.
  retry: boolean
  // It hung up, which can also be its way to say no.
  hungUp?: boolean
}

export const NO_NETWORK: Failure = {
  message: whyUnreachable('ElevenLabs', null),
  retry: true,
}

// These have a clearer wording where a key is being entered.
export const SAID = {
  voice:
    'This ElevenLabs account cannot use the chosen voice. Pick another one in Settings, or add this one to My Voices at elevenlabs.io. Free accounts cannot use library voices.',
  permission: 'The ElevenLabs key is missing a permission. At elevenlabs.io, let it use Text to Speech, Speech to Text and Voices.',
  key: 'ElevenLabs refused the API key. Put in another one in Settings.',
}

const REFUSALS: [RegExp, string][] = [
  [
    /insufficient_credits|quota_exceeded|payment_required/,
    'The ElevenLabs account is out of credit. Add some at elevenlabs.io, then try again.',
  ],
  [/voice/, SAID.voice],
  [
    /unaccepted_terms/,
    'ElevenLabs wants its Speech to Text terms accepted first. Sign in at elevenlabs.io and accept them.',
  ],
  [
    /subscription_required|feature_not_available|model_access_denied/,
    'Your ElevenLabs plan does not include the voice models Hotseat needs. Check your plan at elevenlabs.io.',
  ],
  [/permission|forbidden/, SAID.permission],
  [/auth|api_key|sign_in/, SAID.key],
]

const PERMANENT = /invalid|input_error|chunk_size_exceeded|not_found/

// `code` is the machine-readable name ElevenLabs gives an error.
export function failure(code: string, detail: string): Failure {
  const known = REFUSALS.find(([pattern]) => pattern.test(code))
  if (known) return { message: known[1], retry: false }
  const message = detail ? `ElevenLabs reported a problem: ${detail}` : 'ElevenLabs had a problem on its side. Try again in a minute.'
  return { message, retry: !PERMANENT.test(code) }
}

export function httpFailure(status: number, body: string): Failure {
  let answer: { detail?: { code?: string; status?: string; message?: string } } | null = null
  try {
    answer = JSON.parse(body)
  } catch {
    // Not every refusal comes with a JSON body.
  }
  const detail = answer?.detail
  const code = detail?.code ?? detail?.status
  if (code) return failure(code, detail?.message ?? '')
  if (status === 401 || (status === 403 && answer)) return failure('auth', '')
  if (status === 402) return failure('payment_required', '')
  if (status === 408 || status === 429 || (status >= 500 && status !== 511)) return failure('server', '')
  return { message: answer ? `ElevenLabs answered with error ${status}. Try again in a minute.` : turnedAway('ElevenLabs', status), retry: false }
}

export type Link = {
  // Anything sent before the connection is up waits for it.
  send(message: object): void
  fail(failure: Failure): void
  close(): void
  // Whether it is still there, as far as anybody can tell this soon.
  answers(): boolean
}

// It is asked every second.
export const DEAD_AFTER_MS = 8000
const ANSWERS_WITHIN_MS = 2500

// `onFail` is called at most once, for any reason the connection ended other than `close`.
export function connect(
  url: string,
  apiKey: string,
  onMessage: (message: any) => void,
  onFail: (failure: Failure) => void,
  headers: Record<string, string> = {},
): Link {
  // The one that knows about a proxy, which it would go past without.
  const agent = url.startsWith('wss:') ? https.globalAgent : undefined
  const socket = new WebSocket(url, { agent, headers: { ...headers, 'xi-api-key': apiKey }, handshakeTimeout: 10_000 })
  const waiting: string[] = []
  let over = false
  let answeredAt = Date.now()
  let heartbeat: NodeJS.Timeout | undefined

  function close() {
    over = true
    clearInterval(heartbeat)
    socket.terminate()
  }
  function fail(failure: Failure) {
    if (over) return
    close()
    onFail(failure)
  }

  socket.on('open', () => {
    answeredAt = Date.now()
    for (const text of waiting.splice(0)) socket.send(text)
    // A dead network does not close the socket by itself for many minutes.
    heartbeat = setInterval(() => {
      if (Date.now() - answeredAt > DEAD_AFTER_MS) return fail(NO_NETWORK)
      socket.ping()
    }, 1000)
  })
  socket.on('pong', () => (answeredAt = Date.now()))
  socket.on('message', (data) => {
    answeredAt = Date.now()
    if (over) return
    let message
    try {
      message = JSON.parse(String(data))
      if (typeof message !== 'object' || message === null) throw new Error('Not a message.')
    } catch {
      return fail({ message: 'ElevenLabs sent something unreadable.', retry: true })
    }
    onMessage(message)
  })
  socket.on('unexpected-response', (_request, response) => {
    let body = ''
    response.on('data', (chunk) => (body += chunk))
    response.on('close', () => fail(httpFailure(response.statusCode ?? 0, body)))
  })
  socket.on('error', (error) => fail({ message: whyUnreachable('ElevenLabs', error), retry: true }))
  socket.on('close', (_code, reason) =>
    fail({ ...(reason.length ? { message: `ElevenLabs closed the connection: ${reason}`, retry: true } : NO_NETWORK), hungUp: true }),
  )

  return {
    send(message) {
      const text = JSON.stringify(message)
      if (socket.readyState === WebSocket.OPEN) socket.send(text)
      else if (!over) waiting.push(text)
    },
    fail,
    close,
    answers: () => socket.readyState === WebSocket.OPEN && Date.now() - answeredAt < ANSWERS_WITHIN_MS,
  }
}

const MAX_TERMS = 100
const MAX_TERM_CHARACTERS = 1000

// The terms to listen for, as ElevenLabs takes them. For sound that is sent whole, each has to be shorter.
export function fitTerms(keyTerms: string[], longest = { characters: MAX_TERM_CHARACTERS, words: Infinity }): string[] {
  // It refuses terms with these characters, and C++ names are full of them.
  const cleaned = keyTerms.map((term) => term.replace(/[<>{}[\]\\]/g, ' ').replace(/\s+/g, ' ').trim())
  const fits = (term: string) => term && term.length <= longest.characters && term.split(' ').length <= longest.words
  let characters = 0
  return [...new Set(cleaned)].filter((term) => fits(term) && (characters += term.length) <= MAX_TERM_CHARACTERS).slice(0, MAX_TERMS)
}
