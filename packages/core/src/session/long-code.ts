import type { CodeFile } from './code.ts'

// Code that is too long to send along with everything they say, as when somebody pastes in a log.

const AROUND = 10
const FIRST = 30
const LAST = 10
const LONGEST_LINE = 300
// What is on more lines than this isn't what they mean by it.
const MOST_NAMED = 20

// With `shown`, only those lines, and how many are left out between them.
export function withGaps(lines: string[], shown: number[] | undefined, print: (line: string, i: number) => string): string {
  if (!shown) return lines.map(print).join('\n')
  const cut = (line: string) => (line.length > LONGEST_LINE ? `${line.slice(0, LONGEST_LINE)} [${line.length - LONGEST_LINE} more characters left out]` : line)
  const parts: string[] = []
  let next = 0
  for (const i of [...shown, lines.length]) {
    if (i > next) parts.push(`[lines ${next + 1} to ${i} left out]`)
    if (i < lines.length) parts.push(print(cut(lines[i]!), i))
    next = i + 1
  }
  return parts.join('\n')
}

// Which lines to send of each file, when all of it is more than `most` characters. A file that isn't in
// here goes whole. Of the others it is how they start and end, what was just talked about, what was
// worked on, the latest first, and what is left of the room goes to all that came in one piece, the
// shortest first: their own code rather than the log they pasted in under it.
export function linesToSend(files: ReadonlyMap<string, CodeFile>, most: number, about: string): Map<string, number[]> {
  const sizes = [...files].map(([path, file]) => ({ path, file, size: file.lines.reduce((sum, line) => sum + line.length + 8, 0) }))
  let left = most
  const parts = new Map<string, number[]>()
  // The short ones first, so that what they don't need goes to the long ones.
  for (const [i, { path, file, size }] of sizes.sort((a, b) => a.size - b.size).entries()) {
    const share = left / (sizes.length - i)
    if (size > share) parts.set(path, pick(file, share, about))
    left -= Math.min(size, share)
  }
  return parts
}

function pick({ lines, touched = [] }: CodeFile, most: number, about: string): number[] {
  const kept = new Set<number>()
  let left = most
  const sizeOf = (i: number) => Math.min(lines[i]!.length, LONGEST_LINE) + 8
  const keep = (from: number, to: number) => {
    for (let i = Math.max(0, from); i <= Math.min(to, lines.length - 1) && left > 0; i++) {
      if (kept.has(i)) continue
      kept.add(i)
      left -= sizeOf(i)
    }
  }
  keep(0, FIRST - 1)
  keep(lines.length - LAST, lines.length - 1)
  const worked = lines.map((_, i) => i).filter((i) => touched[i]! > 0).sort((a, b) => touched[b]! - touched[a]!)
  for (const i of [...named(lines, about), ...worked]) {
    if (left <= 0) break
    keep(i - AROUND, i + AROUND)
  }
  const pieces = new Map<number, number[]>()
  for (let i = 0; i < lines.length; i++) {
    const from = touched[i] ?? 0
    const piece = pieces.get(from)
    if (piece) piece.push(i)
    else pieces.set(from, [i])
  }
  for (const piece of [...pieces.values()].sort((a, b) => a.length - b.length)) {
    if (piece.reduce((sum, i) => sum + sizeOf(i), 0) <= left) for (const i of piece) keep(i, i)
  }
  return [...kept].sort((a, b) => a - b)
}

// Lines they said the number of, or a name in. "Parse header" is parse_header or parseHeader.
function named(lines: string[], about: string): number[] {
  const numbers = [...about.matchAll(/\blines? (\d+)(?:\D{1,5}(\d+))?/gi)].flatMap(([, from, to]) => [from, to]).filter(Boolean).map((n) => Number(n) - 1)
  const words = about.toLowerCase().match(/[a-z0-9]+/g) ?? []
  const names = new Set(words.flatMap((word, i) => [word, word + (words[i + 1] ?? ''), word + (words[i + 1] ?? '') + (words[i + 2] ?? '')]).filter((name) => name.length >= 4))
  const places = new Map<string, number[]>()
  lines.forEach((line, i) => {
    for (const [name] of line.slice(0, LONGEST_LINE).matchAll(/[A-Za-z_]\w{3,}/g)) {
      const bare = name.replaceAll('_', '').toLowerCase()
      if (names.has(bare)) places.set(bare, [...(places.get(bare) ?? []), i].slice(0, MOST_NAMED + 1))
    }
  })
  return [...numbers.filter((i) => i >= 0 && i < lines.length), ...[...places.values()].filter((found) => found.length <= MOST_NAMED).flat()]
}
