import { API, connect, type Failure, failure } from './elevenlabs.ts'
import { type Mouth, VOICE_RATE } from './types.ts'

const MODEL = 'eleven_v4_turbo'

export function createMouth(apiKey: string, voiceId: string, host = API): Mouth {
  // Eleven v4 streams text in only through this endpoint, even with a single voice.
  const query = new URLSearchParams({
    model_id: MODEL,
    output_format: `pcm_${VOICE_RATE}`,
    apply_text_normalization: 'auto',
  })
  const url = `${host.replace(/^http/, 'ws')}/v1/text-to-dialogue/stream-input?${query}`

  async function* speak(text: AsyncIterable<string>, signal: AbortSignal): AsyncIterable<Uint8Array> {
    if (signal.aborted) return
    const ready: Uint8Array[] = []
    let over = false
    let failed: Error | null = null
    let wake = () => {}

    function finish(error?: Error) {
      if (over) return
      over = true
      failed = error ?? null
      link.close()
      wake()
    }
    function silence() {
      ready.length = 0
      finish()
    }

    // Connecting starts before there is any text, so the two waits overlap.
    const link = connect(
      url,
      apiKey,
      (message) => {
        if (message.audio) ready.push(new Uint8Array(Buffer.from(message.audio, 'base64')))
        if (message.error) return finish(new Error(failure(message.error, message.message ?? '').message))
        if (message.is_final) return finish()
        wake()
      },
      (reason: Failure) => finish(new Error(reason.message)),
    )
    link.send({ voices: [voiceId] })
    signal.addEventListener('abort', silence)

    sendText().catch(finish)

    async function sendText() {
      let said = false
      const say = (words: string) => {
        if (!words.trim()) return
        said = true
        link.send({ inputs: [{ text: words, voice_id: voiceId }] })
      }
      let held = ''
      for await (const piece of text) {
        if (over) return
        // Eleven v4 takes [anything] in brackets as an acting direction, so arr[i] would lose its index.
        held += piece.replace(/[[\]]/g, ' ')
        // Whole words only: models stream text in pieces that split words.
        const end = held.search(/\s\S*$/) + 1
        say(held.slice(0, end))
        held = held.slice(end)
      }
      say(held)
      if (said) link.send({ close_socket: true })
      else finish()
    }

    try {
      while (true) {
        while (ready.length) yield ready.shift()!
        if (failed) throw failed
        if (over) return
        await new Promise<void>((resolve) => (wake = resolve))
      }
    } finally {
      signal.removeEventListener('abort', silence)
      finish()
    }
  }

  return { speak }
}
