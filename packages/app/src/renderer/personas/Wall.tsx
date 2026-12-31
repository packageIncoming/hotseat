import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import Markdown from 'react-markdown'
import type { PersonaCard, PersonaDraft, PersonaToEdit } from '../../shared/api.ts'
import { Chair, Nav, Slab, Split, Title } from '../look/index.ts'
import { Problems, messageOf } from '../parts.tsx'
import { Ask } from './Ask.tsx'
import { factsOf } from './choices.ts'
import { useFile } from './useFile.ts'

type Props = {
  picked: string | null
  onPick(id: string | null): void
  onAdd(): void
  onEdit(id: string, file: PersonaToEdit): void
  onCopy(draft: PersonaDraft): void
  onFile(file: PersonaToEdit): void
  onFileProblem(problem: string): void
}

export function Wall({ picked, onPick, onAdd, onEdit, onCopy, onFile, onFileProblem }: Props) {
  const [personas, setPersonas] = useState<PersonaCard[]>([])
  const [read, setRead] = useState<{ id: string; file: PersonaToEdit } | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const seat = useRef<HTMLButtonElement>(null)
  const file = useFile(onFile, onFileProblem)

  const failed = (error: unknown) => setProblem(messageOf(error))
  const load = () => window.hotseat.personas().then((list) => flushSync(() => setPersonas(list)), failed)
  useEffect(() => {
    void load().then(() => seat.current?.scrollIntoView({ block: 'nearest' }))
    // Someone who just changed a file comes back to this window and expects to see it.
    window.addEventListener('focus', load)
    return () => window.removeEventListener('focus', load)
  }, [])

  const one = personas.find(({ id }) => id === picked) ?? personas[0]
  useEffect(() => {
    if (!one) return
    let over = false
    window.hotseat.persona(one.id).then((file) => over || setRead({ id: one.id, file }), failed)
    return () => void (over = true)
  }, [one])

  const openFolder = () => void window.hotseat.showPersonasFolder().catch(failed)

  async function remove(id: string) {
    setDeleting(false)
    setProblem(null)
    await window.hotseat.deletePersona(id).catch(failed)
    await load()
    seat.current?.focus()
  }

  const shown = one && read?.id === one.id ? read.file : null
  const side = (
    <>
      <div className="side-scroll persona-read" key={one?.id}>
        {one && <h2>{one.name}</h2>}
        <Problems list={problem ? [problem] : []} />
        {one && shown && (
          <>
            <div className="buttons">
              {one.own ? (
                <>
                  <button className="btn" onClick={() => onEdit(one.id, shown)}>
                    Edit
                  </button>
                  <button className="btn" onClick={() => setDeleting(true)}>
                    Delete
                  </button>
                  {one.problems.length > 0 && (
                    <button className="btn" onClick={openFolder}>
                      Open the folder
                    </button>
                  )}
                </>
              ) : (
                <button className="btn" onClick={() => onCopy(shown.draft)}>
                  Copy into a new one
                </button>
              )}
            </div>
            {one.problems.length > 0 ? (
              <div>
                <p>This one can't be used until its file is put right.</p>
                <Problems list={one.problems} />
              </div>
            ) : (
              <>
                <dl>
                  {factsOf(shown.draft).map(([name, value]) => (
                    <div key={name}>
                      <dt>{name}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
                <article>
                  <Markdown>{shown.draft.manner}</Markdown>
                </article>
              </>
            )}
          </>
        )}
      </div>
      {file.over ? (
        <Slab title="Drop it" note="You can look it over before it's saved." />
      ) : (
        <Slab title="Add an interviewer" note="From a markdown file, or write one here." onClick={onAdd} />
      )}
    </>
  )

  return (
    <div {...file.handlers}>
      <Split nav={<Nav at="interviewers" />} side={side}>
        <Title>Interviewers</Title>
        <div className="wall">
          {personas.map((persona) => (
            <button
              key={persona.id}
              ref={persona === one ? seat : undefined}
              className="seat pickable"
              aria-pressed={persona === one}
              onClick={() => {
                setProblem(null)
                onPick(persona.id)
              }}
            >
              <Chair persona={persona.id} />
              <h3>{persona.name}</h3>
              {persona.problems.length > 0 ? <p className="seat-broken">Can't be used. Its file has a problem.</p> : <p>{persona.blurb}</p>}
            </button>
          ))}
        </div>
        <p className="wall-end">
          Direct, Nudge and Rude come with Hotseat. Yours are markdown files, one each.{' '}
          <button className="txt" onClick={openFolder}>
            Open the folder
          </button>
        </p>
        {deleting && one && (
          <Ask question={`Delete ${one.name}? The file goes to the trash.`} onClose={() => setDeleting(false)}>
            <button className="btn" onClick={() => void remove(one.id)}>
              Delete
            </button>
            <button className="btn main" onClick={() => setDeleting(false)}>
              Keep
            </button>
          </Ask>
        )}
      </Split>
    </div>
  )
}
