import { useState } from 'react'
import type { PersonaDraft, PersonaToEdit } from '../../shared/api.ts'
import { NEW } from './choices.ts'
import { PersonaForm, type Start } from './PersonaForm.tsx'
import { Wall } from './Wall.tsx'
import './personas.css'

export function PersonasPage() {
  const [picked, setPicked] = useState<string | null>(null)
  const [form, setForm] = useState<(Start & { turn: number }) | null>(null)

  // Another file starts the form over.
  const open = (start: Partial<Start>) =>
    setForm((before) => ({ id: null, draft: NEW, problems: [], fromFile: false, fileProblem: null, ...start, turn: (before?.turn ?? 0) + 1 }))
  const openFile = (file: PersonaToEdit) => open({ ...file, fromFile: true })

  if (form) {
    return (
      <PersonaForm
        key={form.turn}
        start={form}
        onFile={openFile}
        onClose={() => setForm(null)}
        onSaved={(id) => {
          setPicked(id)
          setForm(null)
        }}
      />
    )
  }
  return (
    <Wall
      picked={picked}
      onPick={setPicked}
      onAdd={() => open({})}
      onEdit={(id, file) => open({ id, ...file })}
      // The name has to be a new one, so it isn't filled in.
      onCopy={(draft: PersonaDraft) => open({ draft: { ...draft, name: '' } })}
      onFile={openFile}
      onFileProblem={(fileProblem) => open({ fileProblem })}
    />
  )
}
