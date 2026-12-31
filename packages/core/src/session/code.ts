import { withGaps } from './long-code.ts'
import type { Author, Authors, Edit } from './types.ts'

export type CodeFile = {
  lines: string[]
  authors: Authors
  // Lines that were changed or removed, and who wrote them, in case one comes back.
  taken?: Map<string, Author>
  // Lines the assistant showed them, in case one is pasted in.
  offered?: ReadonlySet<string>
  // By line, the number of the change that it is from. Below zero when it was pasted in with many others,
  // and 0 when it was there from the start.
  touched?: number[]
  changes?: number
}

// More lines than this at once are pasted, not written.
const PASTED = 200

const solid = (text: string) => /\S/.test(text)

// The editor leaves out the mark that some Windows programs put at the start of a file.
export const toFile = (text: string, who: Author): CodeFile => {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n')
  return { lines, authors: lines.map(() => who) }
}

export const textOf = (file: CodeFile): string => file.lines.join('\n')

// A line belongs to whoever last changed what it says. Splitting, joining and indenting don't
// change that, and neither does anything that happens to the lines around it.
export function applyEdit(file: CodeFile, edit: Edit): void {
  const { lines, authors } = file
  const row = (line: number) => clamp(line, 1, lines.length) - 1
  const first = row(edit.startLine)
  const last = Math.max(first, row(edit.endLine))
  const from = Math.max(0, edit.startColumn - 1)
  const to = Math.max(0, edit.endColumn - 1)
  const head = lines[first]!.slice(0, from)
  const tail = lines[last]!.slice(to)
  const headLost = solid(lines[first]!.slice(from, first === last ? to : undefined))
  const tailLost = solid(lines[last]!.slice(first === last ? from : 0, to))
  const added = edit.text.replace(/\r\n?/g, '\n').split('\n')

  // Copying a line someone else wrote, moving it, or changing it and back doesn't make it yours.
  const theirs = (index: number): Author | undefined => {
    const line = `${index === 0 ? head : ''}${added[index]}${index === added.length - 1 ? tail : ''}`.trim()
    if (!/\w.*\w/.test(line)) return
    // The other way around, a change that leaves a line in place or only moves it doesn't take it from them.
    if (edit.who !== 'you') return there().get(line) ?? file.taken?.get(line)
    const pasted = added[index]!.trim() === line
    return (pasted ? there().get(line) : undefined) ?? file.taken?.get(line) ?? (pasted && file.offered?.has(line) ? 'assistant' : undefined)
  }

  // Lines that one of these could be a copy of. Looked through once, since thousands can be pasted.
  let found: Map<string, Author> | undefined
  const there = () => {
    if (found) return found
    found = new Map()
    const [from, to] = edit.who === 'you' ? [0, lines.length - 1] : [first, last]
    // From the end, so that the first one counts.
    for (let i = to; i >= from; i--) if (edit.who !== 'you' || authors[i] !== 'you') found.set(lines[i]!.trim(), authors[i]!)
    return found
  }

  const owner = (index: number): Author => {
    if (solid(added[index]!)) return edit.who
    const before = index === 0 && solid(head) ? head : ''
    const after = index === added.length - 1 && solid(tail) ? tail : ''
    // An empty line that lines were put in front of.
    if (!added[index] && index === added.length - 1 && index > 0 && tail === lines[last]) return authors[last]!
    if (!before && !after) return edit.who
    if ((before && headLost) || (after && tailLost)) return edit.who
    return before.trim().length >= after.trim().length ? authors[first]! : authors[last]!
  }

  const owners = edit.authors ?? added.map((_, index) => theirs(index) ?? owner(index))
  for (let i = first; i <= last; i++) {
    // Whatever a line says while somebody is still typing it isn't worth knowing.
    if (authors[i] !== edit.who || last > first || headLost) (file.taken ??= new Map()).set(lines[i]!.trim(), authors[i]!)
  }
  added[0] = head + added[0]!
  added[added.length - 1] += tail
  file.changes = (file.changes ?? 0) + 1
  const change = added.length > PASTED ? -file.changes : file.changes
  const touched = file.touched ?? lines.map(() => 0)
  file.touched = touched.slice(0, first).concat(added.map(() => change), touched.slice(last + 1))
  file.lines = lines.slice(0, first).concat(added, lines.slice(last + 1))
  file.authors = authors.slice(0, first).concat(owners, authors.slice(last + 1))
}

const clamp = (n: number, low: number, high: number) => Math.min(Math.max(n, low), high)

const MARKS: Record<Author, string> = { you: ' ', interviewer: '*', assistant: 'a' }

// The interviewer's lines, and the lines the pack came with, carry a star. The assistant's carry an a.
export function numbered({ lines, authors }: CodeFile, shown?: number[]): string {
  return withGaps(lines, shown, (line, i) => `${i + 1}${MARKS[authors[i]!]}| ${line}`)
}
