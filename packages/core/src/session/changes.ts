import type { Change, Edit } from './types.ts'

// What the assistant sends: lines of a file, and what should be there instead.
export type Rewrite = { path: string; old: string[]; text: string[] }

type Difference = { at: number; was: string[]; now: string[] }

// Two changes with no more than this many lines between them are judged as one.
const NEAR = 2

const bare = (line: string) => line.trimEnd()

export const usablePath = (path: string) => !/[\\:]/.test(path) && path.split('/').every((part) => !['', '.', '..'].includes(part.trim()))

// The same name for a file and a folder could never be built.
export const isInTheWay = (path: string, paths: Iterable<string>) => [...paths].some((other) => other.startsWith(`${path}/`) || path.startsWith(`${other}/`))

// Splits an edit into the parts that change something. The file has to have the old lines exactly
// once, or nobody knows where it goes.
export function changesIn({ path, old, text }: Rewrite, file: string[] | undefined): Omit<Change, 'id'>[] {
  const lost = [{ path, line: 1, was: old, now: text, fits: false }]
  if (!usablePath(path)) return lost
  if (!old.length && !text.length) return []
  if (!old.length) return !file?.some((line) => line.trim()) ? [{ path, line: 1, was: [], now: text, fits: true }] : lost
  if (!file) return lost

  const places: number[] = []
  for (let at = 0; at + old.length <= file.length; at++) {
    if (old.every((line, i) => bare(line) === bare(file[at + i]!))) places.push(at)
  }
  if (places.length !== 1) return lost
  const [start] = places as [number]
  const there = file.slice(start, start + old.length)
  return near(differences(there, text), there).map((d) => ({ path, line: start + d.at + 1, was: d.was, now: d.now, fits: true }))
}

// The lines that differ, by the longest run of lines that both have.
export function differences(was: string[], now: string[]): Difference[] {
  let top = 0
  while (top < was.length && top < now.length && was[top] === now[top]) top++
  let below = 0
  while (below < Math.min(was.length, now.length) - top && was.at(-1 - below) === now.at(-1 - below)) below++
  const a = was.slice(top, was.length - below)
  const b = now.slice(top, now.length - below)

  // same[i][j] is how many lines a from i and b from j on have in common.
  const same = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      same[i]![j] = a[i] === b[j] ? same[i + 1]![j + 1]! + 1 : Math.max(same[i + 1]![j]!, same[i]![j + 1]!)
    }
  }
  const found: Difference[] = []
  let open: Difference | null = null
  for (let i = 0, j = 0; i < a.length || j < b.length; ) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      open = null
      i++
      j++
      continue
    }
    if (!open) found.push((open = { at: top + i, was: [], now: [] }))
    if (j >= b.length || (i < a.length && same[i + 1]![j]! >= same[i]![j + 1]!)) open.was.push(a[i++]!)
    else open.now.push(b[j++]!)
  }
  return found
}

function near(found: Difference[], was: string[]): Difference[] {
  const joined: Difference[] = []
  for (const next of found) {
    const last = joined.at(-1)
    const end = last ? last.at + last.was.length : 0
    if (!last || next.at - end > NEAR) joined.push({ ...next })
    else {
      const between = was.slice(end, next.at)
      last.was = [...last.was, ...between, ...next.was]
      last.now = [...last.now, ...between, ...next.now]
    }
  }
  return joined
}

// Where a change goes in the file as it is, and the text that does it. Whole lines come and go with
// a line break: the one after them, or at the end of the file the one before.
export function placeFor({ line, was, now }: Pick<Change, 'line' | 'was' | 'now'>, file: string[]): Omit<Edit, 'path' | 'who'> {
  const next = line + was.length
  const widthOf = (n: number) => file[n - 1]!.length + 1
  if (was.length && (now.length || (line === 1 && next > file.length)))
    return { startLine: line, startColumn: 1, endLine: next - 1, endColumn: widthOf(next - 1), text: now.join('\n') }
  if (next <= file.length)
    return { startLine: line, startColumn: 1, endLine: next, endColumn: 1, text: now.map((one) => `${one}\n`).join('') }
  return {
    startLine: line - 1,
    startColumn: widthOf(line - 1),
    endLine: file.length,
    endColumn: widthOf(file.length),
    text: now.map((one) => `\n${one}`).join(''),
  }
}

// Lines of code in an answer that aren't in any file yet. Pasted in, they are still the assistant's.
export function shownIn(answer: string, changes: Change[], files: Iterable<{ lines: string[] }>): string[] {
  const blocks = [...answer.matchAll(/^[ \t]*```.*\n([^]*?)^[ \t]*```/gm)].flatMap(([, code]) => code!.split('\n'))
  const there = new Set([...files].flatMap(({ lines }) => lines.map((line) => line.trim())))
  const lines = [...blocks, ...changes.flatMap(({ now }) => now)].map((line) => line.trim())
  return [...new Set(lines)].filter((line) => /\w.*\w/.test(line) && !there.has(line))
}
