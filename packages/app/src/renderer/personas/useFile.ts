import { useState, type DragEvent } from 'react'
import type { PersonaToEdit } from '../../shared/api.ts'
import { messageOf } from '../parts.tsx'

const MARKDOWN = /\.(md|markdown|txt)$/i

// A markdown file, chosen or dropped anywhere on the element that gets `handlers`. Only reads it.
export function useFile(onFile: (file: PersonaToEdit) => void, onProblem: (problem: string) => void) {
  const [over, setOver] = useState(false)

  async function read(files: FileList) {
    const file = files[0]
    if (!file) return
    if (files.length > 1) return onProblem('Drop one file at a time.')
    // Looked at before it is read, since it could be a film.
    if (!MARKDOWN.test(file.name)) return onProblem(`${file.name} isn't a markdown file. The name has to end in .md, .markdown or .txt.`)
    try {
      onFile(await window.hotseat.readPersonaFile(file.name, new Uint8Array(await file.arrayBuffer())))
    } catch (error) {
      onProblem(`${file.name} could not be read. ${messageOf(error)}`)
    }
  }

  const choose = () => void window.hotseat.pickPersonaFile().then((file) => file && onFile(file), (error) => onProblem(messageOf(error)))

  const handlers = {
    onDragOver(event: DragEvent) {
      if (!event.dataTransfer.types.includes('Files')) return
      event.preventDefault()
      setOver(true)
    },
    onDragLeave(event: DragEvent) {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false)
    },
    onDrop(event: DragEvent) {
      event.preventDefault()
      setOver(false)
      void read(event.dataTransfer.files)
    },
  }
  return { over, handlers, choose }
}
