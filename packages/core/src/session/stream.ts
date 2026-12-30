import type { Clock } from './types.ts'

// What the interviewer is about to say, as it gets written. It can be read again from the
// start, so a failed voice can have another go at it.
export class Words implements AsyncIterable<string> {
  text = ''
  done = false
  finished: Promise<void>
  #parts: string[] = []
  #waiting: (() => void)[] = []
  #finish!: () => void

  constructor() {
    this.finished = new Promise((resolve) => (this.#finish = resolve))
  }

  add(part: string): void {
    this.text += part
    this.#parts.push(part)
    this.#wake()
  }

  end(): void {
    this.done = true
    this.#finish()
    this.#wake()
  }

  async *[Symbol.asyncIterator](): AsyncGenerator<string> {
    for (let next = 0; ; ) {
      while (next < this.#parts.length) yield this.#parts[next++]!
      if (this.done) return
      await new Promise<void>((resolve) => this.#waiting.push(resolve))
    }
  }

  #wake(): void {
    for (const resolve of this.#waiting.splice(0)) resolve()
  }
}

export function within<T>(clock: Clock, ms: number, promise: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const cancel = clock.after(ms, () => reject(new Error(`Nothing came back for ${Math.round(ms / 1000)} seconds.`)))
    promise.then(resolve, reject).then(cancel)
  })
}

// Passes a stream on, and fails when it goes quiet for too long.
export async function* steady<T>(clock: Clock, ms: number, source: AsyncIterable<T>): AsyncGenerator<T> {
  const items = source[Symbol.asyncIterator]()
  while (true) {
    const next = await within(clock, ms, items.next())
    if (next.done) return
    yield next.value
  }
}
