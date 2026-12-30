const VOICE_RATE = 24000

// A little slack before the first piece, so the second one has time to arrive.
const HEAD_START_S = 0.05

type Utterance = { playing: number; ended: boolean }

let context: AudioContext | undefined

// `onPlayed` is called when an utterance has been heard to its end. One cut off by `stop` never is.
export function createPlayer(onPlayed: (utteranceId: string) => void) {
  const speakers = (context ??= new AudioContext({ sampleRate: VOICE_RATE }))
  const utterances = new Map<string, Utterance>()
  const sources = new Set<AudioBufferSourceNode>()
  let nextStart = 0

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
