import { createOgg, TAGS } from './ogg.ts'
import { VOICE_RATE } from './player.ts'

const BITS_PER_SECOND = 40_000
const PACKET_MS = 20
const PACKETS_A_PAGE = 1000 / PACKET_MS
// The microphone comes in pieces of this long.
const PIECE_MS = 100
const PIECE = (VOICE_RATE * PIECE_MS) / 1000
// Sound this close to what came before it goes right after it.
const JOINED = PIECE
const LONGEST_GAP = (60 * 60 * 1000) / PIECE_MS
const SETTLED_MS = 1000

type Heard = { from: number; samples: Int16Array }

// Both voices as one track, where every moment is as far in as it was after `startedAt`, by performance.now. `save` gets
// a second of it at a time, and what it got so far is a whole file.
export function createRecorder(startedAt: number, save: (sound: Uint8Array) => void, onFail: (error: Error) => void) {
  const page = createOgg()
  const packets: Uint8Array[] = []
  let theirs: Heard[] = []
  let pieces = 0
  // The least that sound was missing, since when.
  let missingMs = Infinity
  let since = 0
  let last = 0

  function write() {
    if (packets.length > 0) save(page(packets, packets.length * PACKET_MS))
    packets.length = 0
  }

  const encoder = new AudioEncoder({
    error: onFail,
    output(chunk, about) {
      const head = about?.decoderConfig?.description
      if (head) {
        save(page([ArrayBuffer.isView(head) ? new Uint8Array(head.buffer, head.byteOffset, head.byteLength) : new Uint8Array(head)], 0))
        save(page([TAGS], 0))
      }
      const packet = new Uint8Array(chunk.byteLength)
      chunk.copyTo(packet)
      packets.push(packet)
      if (packets.length === PACKETS_A_PAGE) write()
    },
  })
  encoder.configure({ codec: 'opus', sampleRate: VOICE_RATE, numberOfChannels: 1, bitrate: BITS_PER_SECOND })

  function encode(yours: Int16Array | null) {
    const from = pieces * PIECE
    const mixed = new Int16Array(PIECE)
    if (yours) {
      // Up to the rate of their voice, with a straight line from each sample to the next.
      const step = yours.length / PIECE
      for (let i = 0; i < PIECE; i++) {
        const at = (i + 1) * step - 1
        const before = Math.floor(at)
        const a = before < 0 ? last : yours[before]!
        mixed[i] = a + ((yours[before + 1] ?? a) - a) * (at - before)
      }
    }
    last = yours?.at(-1) ?? 0
    for (const one of theirs) {
      const start = Math.max(0, one.from - from)
      const end = Math.min(PIECE, one.from + one.samples.length - from)
      for (let i = start; i < end; i++) mixed[i] = Math.max(-32768, Math.min(32767, mixed[i]! + one.samples[from + i - one.from]!))
    }
    theirs = theirs.filter((one) => one.from + one.samples.length > from + PIECE)
    const timestamp = pieces++ * PIECE_MS * 1000
    const sound = new AudioData({ format: 's16', sampleRate: VOICE_RATE, numberOfChannels: 1, numberOfFrames: PIECE, timestamp, data: mixed })
    encoder.encode(sound)
    sound.close()
  }

  const working = () => encoder.state === 'configured'
  const sampleNow = () => ((performance.now() - startedAt) * VOICE_RATE) / 1000

  return {
    // The next piece from the microphone.
    you(pcm: Uint8Array) {
      if (!working()) return
      encode(new Int16Array(pcm.buffer, pcm.byteOffset, pcm.byteLength >> 1))
      // Sound goes missing while the computer sleeps or is too busy. Pieces can also just be handled
      // late, many at once, so only what stays missing for a second counts.
      const now = performance.now()
      if (missingMs === Infinity) since = now
      missingMs = Math.min(missingMs, now - startedAt - pieces * PIECE_MS)
      if (now - since < SETTLED_MS) return
      for (let left = Math.min(Math.floor(missingMs / PIECE_MS), LONGEST_GAP); left > 0; left--) encode(null)
      missingMs = Infinity
    },
    // Their voice, which starts to play in so many seconds.
    them(samples: Int16Array, startsIn: number) {
      const before = theirs.at(-1)
      const next = before ? before.from + before.samples.length : -Infinity
      const from = Math.round(sampleNow() + startsIn * VOICE_RATE)
      theirs.push({ from: Math.abs(from - next) < JOINED ? next : from, samples })
    },
    // They were cut off, and nothing after this moment is heard.
    cut() {
      const now = Math.round(sampleNow())
      theirs = theirs.map(({ from, samples }) => ({ from, samples: samples.subarray(0, Math.max(0, now - from)) }))
    },
    async stop() {
      if (!working()) return
      await encoder.flush().catch(() => {})
      write()
      if (working()) encoder.close()
    },
  }
}
