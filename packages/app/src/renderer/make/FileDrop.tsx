import { useId, useRef, useState, type DragEvent } from 'react'
import type { PersonsFile } from '../../shared/api.ts'
import { messageOf } from '../parts.tsx'

const READABLE = /\.(pdf|docx|md|markdown|txt)$/i
const MOST_BYTES = 20 * 1024 * 1024

type Props = {
  label: string
  empty: string
  // The names of those that are there.
  files: string[]
  about?: string
  most: number
  onFiles(files: PersonsFile[]): void
  onRemove(name: string): void
}

// Files that are dropped here or chosen. With room for one, another takes its place.
export function FileDrop({ label, empty, files, about, most, onFiles, onRemove }: Props) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const full = most > 1 && files.length >= most

  async function add(list: File[]) {
    if (list.length === 0) return
    const wrong = refuse(list)
    setProblem(wrong)
    if (wrong) return
    try {
      onFiles(await Promise.all(list.map(async (file) => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }))))
    } catch (error) {
      setProblem(`That could not be read. ${messageOf(error)}`)
    }
  }

  function refuse(list: File[]): string | null {
    const unreadable = list.find(({ name }) => !READABLE.test(name))
    if (unreadable) return `${unreadable.name} can't be read. Use a PDF, .docx, .md or .txt file.`
    const large = list.find(({ size }) => size > MOST_BYTES)
    if (large) return `${large.name} is too large. The most is 20 MB, so make one with only the pages about your own work.`
    if (most === 1) return list.length > 1 ? 'Add one file here.' : null
    return new Set([...files, ...list.map(({ name }) => name)]).size > most ? `The most is ${most} files.` : null
  }

  const handlers = {
    onDragOver(event: DragEvent) {
      event.preventDefault()
      setOver(true)
    },
    onDragLeave(event: DragEvent) {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false)
    },
    onDrop(event: DragEvent) {
      event.preventDefault()
      setOver(false)
      void add([...event.dataTransfer.files])
    },
  }

  return (
    <div role="group" aria-labelledby={id}>
      <p className="label" id={id}>
        {label}
      </p>
      <div className={over ? 'drop over' : 'drop'} {...handlers}>
        <div className="make-files">
          {files.length === 0 && <h4>{empty}</h4>}
          {files.map((name) => (
            <div key={name}>
              <h4>{name}</h4>
              <button type="button" className="txt" aria-label={`Remove ${name}`} onClick={() => onRemove(name)}>
                Remove
              </button>
            </div>
          ))}
          <p>{about ?? `PDF, Word (.docx), markdown or plain text${most > 1 ? `, up to ${most}` : ''}.`}</p>
        </div>
        <button type="button" className="btn" disabled={full} onClick={() => input.current?.click()}>
          {files.length === 0 ? 'Choose a file' : most === 1 ? 'Use another' : 'Add another'}
        </button>
        <input
          ref={input}
          type="file"
          hidden
          multiple={most > 1}
          accept=".pdf,.docx,.md,.markdown,.txt"
          onChange={(event) => {
            void add([...(event.target.files ?? [])])
            // The same file can be chosen again after it was removed.
            event.target.value = ''
          }}
        />
      </div>
      {problem && (
        <p className="wrong" role="alert">
          {problem}
        </p>
      )}
    </div>
  )
}
