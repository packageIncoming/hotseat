import type { Authors, Edit, Who } from './types.ts'

export type CodeFile = {
  lines: string[]
  authors: Authors
  // Lines of the interviewer's that the candidate changed or removed, in case one comes back.
  taken?: Map<string, Who>
}

const solid = (text: string) => /\S/.test(text)

export const toFile = (text: string, who: Who): CodeFile => {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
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
  const theirs = (index: number): Who | undefined => {
    const line = `${index === 0 ? head : ''}${added[index]}${index === added.length - 1 ? tail : ''}`.trim()
    if (edit.who !== 'you' || !/\w.*\w/.test(line)) return
    const pasted = added[index]!.trim() === line
    const at = pasted ? lines.findIndex((other, i) => authors[i] !== 'you' && other.trim() === line) : -1
    return at < 0 ? file.taken?.get(line) : authors[at]
  }

  const owner = (index: number): Who => {
    if (solid(added[index]!)) return edit.who
    const before = index === 0 && solid(head) ? head : ''
    const after = index === added.length - 1 && solid(tail) ? tail : ''
    if (!before && !after) return edit.who
    if ((before && headLost) || (after && tailLost)) return edit.who
    return before.trim().length >= after.trim().length ? authors[first]! : authors[last]!
  }

  const owners = added.map((_, index) => theirs(index) ?? owner(index))
  for (let i = first; i <= last; i++) {
    if (edit.who === 'you' && authors[i] !== 'you') (file.taken ??= new Map()).set(lines[i]!.trim(), authors[i]!)
  }
  added[0] = head + added[0]!
  added[added.length - 1] += tail
  lines.splice(first, last - first + 1, ...added)
  authors.splice(first, last - first + 1, ...owners)
}

const clamp = (n: number, low: number, high: number) => Math.min(Math.max(n, low), high)

// The interviewer's lines, and the lines the pack came with, carry a star.
export function numbered(file: CodeFile): string {
  return file.lines.map((line, i) => `${i + 1}${file.authors[i] === 'interviewer' ? '*' : ' '}| ${line}`).join('\n')
}
