import { z } from 'zod'
import type { LookUp } from '../repo/lines.ts'
import type { Lines } from '../repo/types.ts'
import type { Note } from './types.ts'

const listWith = <Status extends Note['status']>(statuses: Status[]) =>
  z.object({ notes: z.array(noteWith(statuses)) })

const noteWith = <Status extends Note['status']>(statuses: Status[]) =>
  z.object({
    id: z.string(),
    kind: z.enum(['bug', 'question', 'strength']),
    where: z.string(),
    what: z.string(),
    ask: z.string(),
    status: z.enum(statuses),
  })

export const NoteList = listWith(['open', 'raised', 'gone'])
export const NoteListWithLater = listWith(['open', 'later', 'raised', 'gone'])

// With their own code there, a note can point at lines, and more of it can be asked for.
const LinesReply = z.object({ path: z.string(), first: z.number(), last: z.number() })
export const NoteListOnCode = z.object({
  notes: z.array(noteWith(['open', 'later', 'raised', 'gone']).extend({ lines: LinesReply.nullable() })),
  look_up: z.array(z.object({ read: z.string().nullable(), from: z.number().nullable(), search: z.string().nullable() })),
})
// For when a picture of the whiteboard goes along.
export const withSketch = (list: typeof NoteList | typeof NoteListWithLater | typeof NoteListOnCode) => z.object({ ...list.shape, sketch: z.string() })
export type Found = { notes: Note[]; look_up?: LookUp[] }

// What doesn't fit the code may only be brought up with lines behind it that were really read.
export function backedByCode(notes: Note[], seen: Lines[]): Note[] {
  const wasRead = ({ path, first, last }: Lines) => first <= last && seen.some((one) => one.path === path && one.first <= first && last <= one.last)
  return notes.flatMap((note) => {
    if (!note.lines || wasRead(note.lines)) return [note]
    return note.kind === 'bug' ? [] : [{ ...note, lines: null }]
  })
}

// The app hands out ids and remembers what was raised, so neither depends on the model.
export function mergeNotes(old: Note[], found: Note[], newId: () => string): Note[] {
  const known = new Map(old.map((note) => [note.id, note]))
  const kept = found.flatMap((note): Note[] => {
    const before = known.get(note.id)
    known.delete(note.id)
    if (!before) return note.status === 'gone' ? [] : [{ ...note, id: newId(), status: note.status === 'later' ? 'later' : 'open' }]
    const raised = before.status === 'raised' || note.status === 'raised'
    return [{ ...note, status: note.status === 'gone' ? 'gone' : raised ? 'raised' : note.status }]
  })
  return [...kept, ...[...known.values()].map((note): Note => ({ ...note, status: 'gone' }))]
}
