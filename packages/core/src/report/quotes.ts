import { whenSaid } from '../session/spoken.ts'
import { boardsIn, type Line, linesOf } from '../session/board.ts'
import type { SessionEvent } from '../session/types.ts'
import type { Evidence } from './types.ts'

type Drawn = { type: 'board'; id: string; at: number; text: string; lines: Line[] }
export type Quotable = Extract<SessionEvent, { type: 'said' | 'code' | 'asked' | 'decided' }> | Drawn

export function quotablesIn(events: SessionEvent[]): Map<string, Quotable> {
  const drawn = boardsIn(events).map(({ id, at, board }): Drawn => {
    const lines = linesOf(board)
    return { type: 'board', id, at, lines, text: lines.map(({ text }) => text).join('\n') }
  })
  const quotable = events.filter((e) => e.type === 'said' || e.type === 'code' || e.type === 'asked' || e.type === 'decided').filter((e) => e.type !== 'decided' || e.how !== 'rejected')
  return new Map([...quotable, ...drawn].map((one) => [one.id, one]))
}

// Finds a quote in the event it names and returns it as the session has it. Only whitespace, capitals,
// the shape of a mark and the stop at the end may differ, since models tidy those up without noticing.
// It has to be the candidate's: their words, or code on lines they wrote.
export function findQuote(
  events: ReadonlyMap<string, Quotable>,
  from: string,
  quote: string,
): { evidence: Evidence } | { problem: string } {
  const event = events.get(from)
  if (!event) return { problem: `nothing that can be quoted has the id ${from}` }
  const { flat, at } = flatten(event.text)
  const whole = flatten(quote).flat
  const wanted = flat.includes(whole) ? whole : whole.replace(/[.,!?]+$/, '')
  if (!wanted) return { problem: 'the quote is empty' }

  if (event.type === 'board') return fromBoard(event, flat.indexOf(wanted), wanted.length, at)
  let found = false
  for (let i = flat.indexOf(wanted); i !== -1; i = flat.indexOf(wanted, i + 1)) {
    found = true
    const start = at[i]!
    const end = at[i + wanted.length - 1]! + 1
    if (event.type === 'asked' || event.type === 'decided') return { evidence: fromAssistant(event, start, end) }
    if (event.type === 'said' ? event.who === 'you' : wroteAll(event, start, end))
      return {
        evidence: {
          from,
          at: event.at,
          ...(event.type === 'said' && event.spoken && whenSaid({ ...event, spoken: event.spoken }, start, end)),
          kind: event.type === 'said' ? 'words' : 'code',
          quote: event.type === 'said' ? event.text.slice(start, end) : wholeLines(event.text, start, end),
        },
      }
  }
  if (!found) return { problem: `that text is not in ${from}` }
  return { problem: event.type === 'said' ? 'the interviewer said that' : 'some of those lines are not the candidate\'s' }
}

function fromAssistant(event: Extract<Quotable, { type: 'asked' | 'decided' }>, start: number, end: number): Evidence {
  const { id: from, at, text } = event
  if (event.type === 'asked') return { from, at, kind: 'words', assistant: 'asked', quote: text.slice(start, end) }
  return { from, at, kind: 'code', assistant: 'taken', quote: wholeLines(text, start, end) }
}

// Whole lines, since each stands for one thing on the whiteboard.
function fromBoard({ id, at, text, lines }: Drawn, found: number, length: number, places: number[]): ReturnType<typeof findQuote> {
  if (found === -1) return { problem: `that text is not in ${id}` }
  const lineOf = (place: number) => text.slice(0, places[place]).split('\n').length - 1
  const quoted = lines.slice(lineOf(found), lineOf(found + length - 1) + 1)
  return { evidence: { from: id, at, kind: 'board', quote: quoted.map((line) => line.text).join('\n'), marked: quoted.flatMap(({ ids }) => ids) } }
}

const QUOTED = /"([^"\n]+)"|“([^”\n]+)”/g
const CODE_SPAN = /(`[^`]*`)/

// Quotation marks in the grader's own sentences count as quotes too.
export function strayQuotes(prose: string, session: readonly string[]): string[] {
  const outsideCode = prose.split(CODE_SPAN).filter((_, i) => i % 2 === 0)
  return outsideCode.flatMap((part) => [...part.matchAll(QUOTED)].map((m) => (m[1] ?? m[2])!)).filter((q) => !said(q, session))
}

export function unquoteStrays(prose: string, session: readonly string[]): string {
  return prose
    .split(CODE_SPAN)
    .map((part, i) => (i % 2 ? part : part.replace(QUOTED, (all, a, b) => (said(a ?? b, session) ? all : (a ?? b)))))
    .join('')
}

// Every state of the code is in there, so each is only gone through once.
const plainTexts = new WeakMap<readonly string[], string[]>()

function said(quote: string, session: readonly string[]): boolean {
  if (!plainTexts.has(session)) plainTexts.set(session, session.map(plain))
  const wanted = plain(quote).replace(/[.,]$/, '')
  return plainTexts.get(session)!.some((text) => text.includes(wanted))
}

// The same as `flat` below.
const plain = (text: string) => text.trim().replace(/\s+/g, ' ').replace(/[‘’“”–—…]/g, (char) => PLAIN[char]!).toLowerCase()

const PLAIN: Record<string, string> = { '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', '…': '...' }

// `at[i]` is where character i of the flattened text sits in the original.
function flatten(text: string): { flat: string; at: number[] } {
  let flat = ''
  const at: number[] = []
  for (const { 0: word, index } of text.matchAll(/\S+/g)) {
    if (flat) {
      flat += ' '
      at.push(index - 1)
    }
    for (const [i, char] of word.split('').entries()) {
      const plain = PLAIN[char] ?? char.toLowerCase()
      flat += plain
      for (const _ of plain) at.push(index + i)
    }
  }
  return { flat, at }
}

function wroteAll(event: Extract<Quotable, { type: 'code' }>, start: number, end: number): boolean {
  const first = event.text.slice(0, start).split('\n').length - 1
  const lines = event.text.slice(start, end).split('\n')
  return lines.every((line, i) => !line.trim() || event.authors[first + i] === 'you')
}

// Keeps the first line's indent when the quote starts at its first word, then shifts everything left.
function wholeLines(text: string, start: number, end: number): string {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1
  const from = text.slice(lineStart, start).trim() ? start : lineStart
  const lines = text.slice(from, end).split('\n')
  const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => l.length - l.trimStart().length))
  return lines.map((l) => l.slice(indent)).join('\n')
}
