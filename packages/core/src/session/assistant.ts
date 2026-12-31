import type { Models, Prompt } from '../models/types.ts'
import type { RunResult } from '../run/types.ts'
import { asDiff, ASSISTANT, asking, atTheStart, lines } from './assistant-prompts.ts'
import { changesIn, isInTheWay, type Rewrite, shownIn } from './changes.ts'
import { type CodeFile, textOf } from './code.ts'
import { linesToSend, withGaps } from './long-code.ts'
import { clip, describeRun } from './prompts.ts'
import { steady } from './stream.ts'
import type { Change, Clock, Decision, SessionUpdate } from './types.ts'
import { messageOf } from './utterance.ts'

// It thinks before the first word, so it gets longer than whoever is talking.
const STALL_MS = 90_000
// Characters of code that go along with a question, and of a question itself.
const MOST_CODE = 100_000
const MOST_ASKED = 50_000

type Parts = {
  models: Models
  clock: Clock
  files: ReadonlyMap<string, CodeFile>
  lastRun(): RunResult | null
  onUpdate(update: SessionUpdate): void
  onEvent(event: Logged): void
  // What the interviewer gets to see of it. The half that talks only gets the short one.
  onSeen(short: string, full: string): void
  // They have decided on everything in an answer, and took some of it.
  onTaken(): void
}

type Logged =
  | { type: 'asked'; id: string; text: string }
  | { type: 'assistant'; to: string; text: string; changes: Change[] }
  | { type: 'decided'; id: string; how: Decision; path: string; text: string }
  | { type: 'problem'; message: string }

type Offer = { change: Change; at: number; how: Decision | null }

const HOW: Record<Decision, string> = { accepted: 'took it as it was', edited: 'changed it and took it', rejected: 'turned it down' }

export class Assistant {
  // Lines it showed them that are in no file yet.
  readonly offered = new Set<string>()
  answeredAt = 0
  #parts: Parts
  #given: Map<string, string>
  #history: Prompt['messages'] = []
  // From the last answer.
  #offers = new Map<string, Offer>()
  #earlier = new Map<string, Offer>()
  #asking: AbortController | null = null
  #ids = { asked: 0, change: 0 }

  constructor(parts: Parts) {
    this.#parts = parts
    this.#given = new Map([...parts.files].map(([path, file]) => [path, textOf(file)]))
  }

  async ask(text: string): Promise<void> {
    const question = clip(text, MOST_ASKED)
    if (!question || this.#asking) return
    const { models, clock, files, onUpdate, onEvent, onSeen } = this.#parts
    const quit = (this.#asking = new AbortController())
    const to = `q${++this.#ids.asked}`
    onEvent({ type: 'asked', id: to, text: question })
    onUpdate({ type: 'asked', id: to, text: question })
    onSeen(`(They typed to the assistant: "${clip(question, 240)}")`, `(They typed to the assistant:\n${clip(question, 1500)})`)

    const became = this.#became()
    const prompt: Prompt = { system: ASSISTANT, messages: [{ role: 'user', content: atTheStart([...this.#given]) }, ...this.#history, { role: 'user', content: this.#turn(question, became) }] }
    for (const [id, offer] of this.#offers) this.#earlier.set(id, offer)
    this.#offers.clear()

    let raw = ''
    let answer = ''
    let problem: string | null = null
    async function* overheard(source: AsyncIterable<string>) {
      for await (const piece of source) {
        raw += piece
        yield piece
      }
    }
    try {
      for await (const part of readAnswer(overheard(steady(clock, STALL_MS, models.stream('assistant', prompt, quit.signal))))) {
        if (typeof part === 'string') {
          answer += part
          onUpdate({ type: 'assistant', to, part })
          continue
        }
        for (const found of changesIn(part, files.get(part.path)?.lines)) {
          const change = { ...found, fits: found.fits && !isInTheWay(part.path, files.keys()), id: `p${++this.#ids.change}` }
          this.#offers.set(change.id, { change, at: clock.now(), how: null })
          answer += `[${change.id}]\n`
          onUpdate({ type: 'assistant', to, part: change })
        }
      }
      if (!raw.trim() && !quit.signal.aborted) problem = 'Nothing came back. Ask again.'
    } catch (error) {
      if (!quit.signal.aborted) problem = messageOf(error)
    }

    const changes = [...this.#offers.values()].map(({ change }) => change)
    const code = shownIn(answer, changes, files.values())
    for (const line of code) this.offered.add(line)
    this.#history.push({ role: 'user', content: [...became, question].join('\n\n') })
    if (raw.trim()) this.#history.push({ role: 'assistant', content: raw.trim() })
    onEvent({ type: 'assistant', to, text: answer.trim(), changes })
    if (problem) onEvent({ type: 'problem', message: `The assistant didn't finish its answer. ${problem}` })
    onUpdate({ type: 'assistant_done', to, problem, code })
    const offers = changes.map((change) => `- ${change.id}: ${change.path}, line ${change.line}, ${lines(change.was.length)} out, ${lines(change.now.length)} in`)
    onSeen(
      `(The assistant answered${changes.length ? ` with ${changes.length === 1 ? 'a change' : `${changes.length} changes`} to their files` : ''}.)`,
      `(The assistant answered:\n${clip(answer, 800)}${offers.length ? `\nIts changes, which are not in the files until they take them:\n${offers.join('\n')}` : ''})`,
    )
    this.#asking = null
    this.answeredAt = clock.now()
  }

  stop(): void {
    this.#asking?.abort()
  }

  decide(id: string, how: Decision, text: string): void {
    const offer = this.#offers.get(id) ?? this.#earlier.get(id)
    if (!offer || offer.how) return
    offer.how = how
    const { change } = offer
    this.#parts.onEvent({ type: 'decided', id, how, path: change.path, text: how === 'rejected' ? '' : text })
    const seconds = Math.round((this.#parts.clock.now() - offer.at) / 1000)
    const where = `${change.path}, line ${change.line}`
    const now = how === 'edited' ? text.split('\n') : change.now
    this.#parts.onSeen(
      `(The assistant's change to ${where}: they ${HOW[how]}, ${seconds} seconds after it came.)`,
      `(The assistant's change ${id} to ${where}: they ${HOW[how]}, ${seconds} seconds after it came.${how === 'rejected' ? '' : ` In their file now:\n${clip(asDiff({ was: change.was, now }), 3000)}`})`,
    )
    const placed = [...this.#offers.values()].filter((one) => one.change.fits)
    if (placed.every((one) => one.how) && placed.some((one) => one.how !== 'rejected')) this.#parts.onTaken()
  }

  #turn(question: string, became: string[]): string {
    const changed = new Map([...this.#parts.files].filter(([path, file]) => this.#given.get(path) !== textOf(file)))
    const parts = linesToSend(changed, MOST_CODE, question)
    const run = this.#parts.lastRun()
    return asking({
      changed: [...changed].map(([path, { lines }]) => [path, withGaps(lines, parts.get(path), (line) => line)]),
      isCut: parts.size > 0,
      run: run && describeRun(run),
      became,
      question,
    })
  }

  #became(): string[] {
    if (!this.#offers.size) return []
    const each = [...this.#offers.values()].map(({ change, how }) => {
      if (!change.fits) return `- ${change.path}: it could not be placed. The old lines aren't in the file, or are in it more than once.`
      return `- ${change.path}, line ${change.line}: ${how ? `they ${HOW[how]}` : 'nothing yet'}`
    })
    return [`What became of the changes in your last answer:\n${each.join('\n')}`]
  }
}

const OPEN = /^[ \t]*<edit path="([^"\n]+)">[ \t]*$/
const CLOSED = /\n[ \t]*<\/edit>[ \t]*(\n|$)/

// Splits an answer into text and edits while it comes in. Text is passed on at once.
export async function* readAnswer(source: AsyncIterable<string>): AsyncGenerator<string | Rewrite> {
  let held = ''
  let lineStart = true
  let inEdit = false

  function* take(ended: boolean): Generator<string | Rewrite> {
    while (held) {
      if (inEdit) {
        const end = CLOSED.exec(held)
        if (!end || (!end[1] && !ended)) return
        const edit = held.slice(0, end.index)
        held = held.slice(end.index + end[0].length)
        inEdit = false
        yield readEdit(edit) ?? `${edit}\n`
        continue
      }
      const end = held.indexOf('\n')
      const line = end < 0 ? held : held.slice(0, end)
      if (lineStart) {
        if (end < 0 && !ended && mayOpen(line)) return
        if (end >= 0 && OPEN.test(line)) {
          inEdit = true
          continue
        }
      }
      yield end < 0 ? line : held.slice(0, end + 1)
      held = end < 0 ? '' : held.slice(end + 1)
      lineStart = end >= 0
    }
  }

  for await (const piece of source) {
    held += piece
    yield* take(false)
  }
  yield* take(true)
  if (inEdit) throw new Error('It broke off in the middle of a change. Ask again, for less at once.')
}

const mayOpen = (line: string) => '<edit '.startsWith(line.trimStart()) || line.trimStart().startsWith('<edit ')

function readEdit(block: string): Rewrite | null {
  const [first, ...rest] = block.split('\n')
  const path = OPEN.exec(first!)?.[1]
  const at = (tag: string) => rest.findIndex((line) => line.trim() === tag)
  // The empty ones are sometimes written on one line.
  const old = at('<old></old>') >= 0 ? [] : rest.slice(at('<old>') + 1, at('</old>'))
  const text = at('<new></new>') >= 0 ? [] : rest.slice(at('<new>') + 1, rest.findLastIndex((line) => line.trim() === '</new>'))
  const whole = (at('<old></old>') >= 0 || (at('<old>') >= 0 && at('</old>') >= 0)) && (at('<new></new>') >= 0 || (at('<new>') >= 0 && at('</new>') >= 0))
  return path && whole ? { path, old, text } : null
}
