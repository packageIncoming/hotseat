import { z } from 'zod'
import type { Note } from './types.ts'

const listWith = <Status extends Note['status']>(statuses: Status[]) =>
  z.object({
    notes: z.array(
      z.object({
        id: z.string(),
        kind: z.enum(['bug', 'question', 'strength']),
        where: z.string(),
        what: z.string(),
        ask: z.string(),
        status: z.enum(statuses),
      }),
    ),
  })

export const NoteList = listWith(['open', 'raised', 'gone'])
export const NoteListWithLater = listWith(['open', 'later', 'raised', 'gone'])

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
