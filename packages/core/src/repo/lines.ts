import type { Lines } from './types.ts'

type Files = Record<string, string>

export const linesIn = (text: string) => text.replace(/\n$/, '').split('\n')

export const isThere = (files: Files, { path, first, last }: Lines) =>
  Object.hasOwn(files, path) && Number.isInteger(first) && Number.isInteger(last) && first >= 1 && first <= last && last <= linesIn(files[path]!).length

// With their numbers, as they are on the screen.
export function numberedLines(text: string, first = 1, last = Infinity): string {
  return linesIn(text)
    .slice(first - 1, last)
    .map((line, i) => `${first + i}| ${line}`)
    .join('\n')
}

export const codeAt = (files: Files, at: Lines, around = 0) =>
  `${at.path}\n${numberedLines(files[at.path]!, Math.max(1, at.first - around), at.last + around)}`

// ---- Looking something up in the middle of an interview

export type LookUp = { read: string | null; from: number | null; search: string | null }

const MOST_LOOKUPS = 4
const MOST_LINES = 200
const MOST_HITS = 40
const LONGEST_LINE = 300

// Only ever finds what is in the kept copy. `seen` is what the model has now read of it.
export function lookUp(files: Files, asked: LookUp[]): { text: string; seen: Lines[] } {
  const seen: Lines[] = []
  const show = (path: string, first: number, last: number) => {
    const lines = linesIn(files[path]!)
    const end = Math.min(last, lines.length)
    if (first <= end) seen.push({ path, first, last: end })
    return lines.slice(first - 1, end).map((line, i) => `${first + i}| ${line.slice(0, LONGEST_LINE)}`).join('\n')
  }
  const parts = asked.slice(0, MOST_LOOKUPS).map(({ read, from, search }) => {
    if (read) {
      if (!Object.hasOwn(files, read)) return `There is no file ${read} in what you were given of their code. It may have been left out.`
      const first = Math.max(1, Math.trunc(from ?? 1))
      return `${read}, ${linesIn(files[read]!).length} lines:\n${show(read, first, first + MOST_LINES - 1) || '(nothing there)'}`
    }
    const wanted = search?.trim().toLowerCase()
    if (!wanted) return 'There was nothing to look for.'
    const hits = Object.entries(files).flatMap(([path, text]) => linesIn(text).flatMap((line, i) => (line.toLowerCase().includes(wanted) ? [{ path, line: i + 1 }] : [])))
    const some = hits.slice(0, MOST_HITS).map(({ path, line }) => `${path}: ${show(path, line, line)}`)
    return `"${search}" is on ${hits.length} lines${hits.length > MOST_HITS ? `. The first ${MOST_HITS}` : ''}:\n${some.join('\n') || '(none, in what you were given of their code)'}`
  })
  return { text: parts.join('\n\n'), seen }
}
