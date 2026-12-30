import type { SessionEvent } from '../session/types.ts'
import type { Evidence } from './types.ts'

export type Quotable = Extract<SessionEvent, { type: 'said' | 'code' }>

// Finds a quote in the event it names and returns it as the session has it. Only whitespace may
// differ, and it has to be the candidate's: their words, or code on lines they wrote.
export function findQuote(
  events: ReadonlyMap<string, Quotable>,
  from: string,
  quote: string,
): { evidence: Evidence } | { problem: string } {
  const event = events.get(from)
  if (!event) return { problem: `there is no said or code event with the id ${from}` }
  const wanted = flatten(quote).flat
  if (!wanted) return { problem: 'the quote is empty' }

  const { flat, at } = flatten(event.text)
  let found = false
  for (let i = flat.indexOf(wanted); i !== -1; i = flat.indexOf(wanted, i + 1)) {
    found = true
    const start = at[i]!
    const end = at[i + wanted.length - 1]! + 1
    if (event.type === 'said' ? event.who === 'you' : wroteAll(event, start, end))
      return {
        evidence: {
          from,
          at: event.at,
          kind: event.type === 'said' ? 'words' : 'code',
          quote: event.type === 'said' ? event.text.slice(start, end) : wholeLines(event.text, start, end),
        },
      }
  }
  if (!found) return { problem: `that text is not in ${from}` }
  return { problem: event.type === 'said' ? 'the interviewer said that' : 'some of those lines are not the candidate\'s' }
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

function said(quote: string, session: readonly string[]): boolean {
  const wanted = flatten(quote).flat.replace(/[.,]$/, '')
  return session.some((text) => flatten(text).flat.includes(wanted))
}

// `at[i]` is where character i of the flattened text sits in the original.
function flatten(text: string): { flat: string; at: number[] } {
  let flat = ''
  const at: number[] = []
  for (const { 0: word, index } of text.matchAll(/\S+/g)) {
    if (flat) {
      flat += ' '
      at.push(index - 1)
    }
    flat += word
    for (let i = 0; i < word.length; i++) at.push(index + i)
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
