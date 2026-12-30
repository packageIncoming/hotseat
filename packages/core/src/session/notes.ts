import { z } from 'zod'
import type { Note } from './types.ts'

export const NoteList = z.object({
  notes: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(['bug', 'question', 'strength']),
      where: z.string(),
      what: z.string(),
      ask: z.string(),
      status: z.enum(['open', 'raised', 'gone']),
    }),
  ),
})

// The app hands out ids and remembers what was raised, so neither depends on the model.
export function mergeNotes(old: Note[], found: Note[], newId: () => string): Note[] {
  const known = new Map(old.map((note) => [note.id, note]))
  const kept = found.flatMap((note): Note[] => {
    const before = known.get(note.id)
    known.delete(note.id)
    if (!before) return note.status === 'gone' ? [] : [{ ...note, id: newId(), status: 'open' }]
    const raised = before.status === 'raised' || note.status === 'raised'
    return [{ ...note, status: note.status === 'gone' ? 'gone' : raised ? 'raised' : 'open' }]
  })
  return [...kept, ...[...known.values()].map((note): Note => ({ ...note, status: 'gone' }))]
}
