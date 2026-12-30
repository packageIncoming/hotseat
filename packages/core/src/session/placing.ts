import { z } from 'zod'
import type { Typing } from './types.ts'

// What the model is asked for: whole lines, because it can count those.
export const LineEdit = z.object({
  path: z.string(),
  first_line: z.number().int(),
  last_line: z.number().int(),
  replaces: z.string(),
  text: z.string(),
})

// Checks an edit against the real file. A string says what is wrong with it.
export function placeEdit(edit: z.infer<typeof LineEdit>, current: string | undefined): Omit<Typing, 'id'> | string {
  const { path, first_line: first, last_line: last } = edit
  if (current === undefined) return `there is no file called ${path}.`
  const text = edit.text.replace(/\r\n?/g, '\n').replace(/\n$/, '')
  if (!text.trim()) return 'text was empty.'
  const lines = current.split('\n')
  if (first < 1 || first > lines.length + 1 || last < first - 1 || last > lines.length)
    return `${path} has lines 1 to ${lines.length}, not ${first} to ${last}.`

  if (last === first - 1) {
    const atEnd = first > lines.length
    const line = atEnd ? lines.length : first
    const column = atEnd ? lines[line - 1]!.length + 1 : 1
    return { path, startLine: line, startColumn: column, endLine: line, endColumn: column, text: atEnd ? `\n${text}` : `${text}\n` }
  }
  const bare = (some: string) => some.replace(/[ \t\r]+$/gm, '').replace(/\n$/, '')
  if (bare(lines.slice(first - 1, last).join('\n')) !== bare(edit.replaces))
    return `lines ${first} to ${last} of ${path} are not what "replaces" says.`
  return { path, startLine: first, startColumn: 1, endLine: last, endColumn: lines[last - 1]!.length + 1, text }
}
