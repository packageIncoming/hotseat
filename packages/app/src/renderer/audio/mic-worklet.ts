// Runs on the audio thread, whose globals TypeScript's DOM types leave out.
declare class AudioWorkletProcessor {
  readonly port: MessagePort
}
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void

const PIECE = 1600

class Mic extends AudioWorkletProcessor {
  piece = new Int16Array(PIECE)
  filled = 0

  process([input]: Float32Array[][]) {
    for (const sample of input?.[0] ?? []) {
      this.piece[this.filled++] = Math.max(-1, Math.min(1, sample)) * 32767
      if (this.filled === PIECE) {
        this.port.postMessage(this.piece.buffer, [this.piece.buffer])
        this.piece = new Int16Array(PIECE)
        this.filled = 0
      }
    }
    return true
  }
}

registerProcessor('mic', Mic)
