import { idFrom } from '@hotseat/core/persona-id'
import { useEffect, useId, useState } from 'react'
import type { PersonaDraft, PersonaToEdit } from '../../shared/api.ts'
import { Chair, Choices, Field, Floor, Nav, Slab, Split, Title, useAskBeforeLeaving } from '../look/index.ts'
import { Problems, messageOf } from '../parts.tsx'
import { Ask } from './Ask.tsx'
import { EXAMPLE, WHEN_BROKEN, WHILE_TYPING, silences } from './choices.ts'
import { useFile } from './useFile.ts'

// What the form opens with. The id is null for a new one, and `problems` is what couldn't be read.
export type Start = { id: string | null; draft: PersonaDraft; problems: string[]; fromFile: boolean; fileProblem: string | null }

type Props = { start: Start; onFile(file: PersonaToEdit): void; onClose(): void; onSaved(id: string): void }

function useDraft({ id, draft: before, fromFile }: Start, onSaved: (id: string) => void) {
  const [draft, setDraft] = useState(before)
  const [problem, setProblem] = useState<string | null>(null)

  function change(part: Partial<PersonaDraft>) {
    setDraft({ ...draft, ...part })
    setProblem(null)
  }
  const typed = (Object.keys(draft) as (keyof PersonaDraft)[]).some((key) => draft[key] !== before[key])
  // A file that was only just read in isn't in the list yet, even when nothing was typed.
  const unsaved = fromFile || typed
  const missing = [!draft.name.trim() && 'give them a name', !draft.manner.trim() && 'say who they are'].filter((one) => one !== false)

  useEffect(() => {
    if (!unsaved) return
    // The app asks before it closes the window.
    const hold = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', hold)
    return () => window.removeEventListener('beforeunload', hold)
  }, [unsaved])

  async function save(then?: () => void) {
    try {
      const saved = await window.hotseat.savePersona(id, draft)
      if (then) then()
      else onSaved(saved)
    } catch (error) {
      setProblem(messageOf(error))
    }
  }

  return { draft, change, typed, unsaved, missing, problem, save }
}

export function PersonaForm({ start, onFile, onClose, onSaved }: Props) {
  const { draft, change, typed, unsaved, missing, problem, save } = useDraft(start, onSaved)
  const form = useId()
  // `then` is where to go once it is saved, if not back to the list with this one picked.
  const [leaving, setLeaving] = useState<{ go(): void; then?(): void } | null>(null)
  const [replacing, setReplacing] = useState<PersonaToEdit | null>(null)
  const [fileProblem, setFileProblem] = useState(start.fileProblem)
  const file = useFile((read) => (typed ? setReplacing(read) : onFile(read)), setFileProblem)
  useAskBeforeLeaving(unsaved ? (go) => setLeaving({ go, then: go }) : null)

  const isNew = start.id === null
  const name = draft.name.trim()
  const id = start.id ?? (name && idFrom(name))

  // One that always moved on has no tries to give, and would go on doing that whatever is picked here.
  const pickBroken = (broken_done: PersonaDraft['broken_done']) =>
    change({ broken_done, ...(broken_done !== 'accept' && draft.send_backs === 0 && { send_backs: 2 }) })

  const side = (
    <>
      <div className="side-top">
        <h2>{name || 'Someone new'}</h2>
        <p>Whatever you write, they won't give away answers, and it doesn't touch your score.</p>
        <Problems list={problem ? [problem] : []} />
      </div>
      <Floor>
        <Chair persona={id || null} />
      </Floor>
      {missing.length > 0 ? (
        <Slab is="wait" title={sentence(missing)} note="Then you can save." />
      ) : (
        <Slab title="Save interviewer" note={`Saved as ${id}.md in your interviewers folder.`} form={form} />
      )}
    </>
  )

  return (
    <div {...(isNew && file.handlers)}>
      <Split nav={<Nav at="interviewers" />} side={side}>
        <Title
          right={
            <button className="btn" onClick={() => (unsaved ? setLeaving({ go: onClose }) : onClose())}>
              Cancel
            </button>
          }
        >
          {isNew ? 'Add an interviewer' : `Edit ${start.draft.name}`}
        </Title>
        <form
          id={form}
          className="form"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          {isNew && (
            <div className={file.over ? 'drop over' : 'drop'}>
              <div>
                <h4>Drop a markdown file here</h4>
                {fileProblem ? (
                  <Problems list={[fileProblem]} />
                ) : (
                  <p>Any file that describes a person works. It fills in everything below.</p>
                )}
              </div>
              <button type="button" className="btn" onClick={file.choose}>
                Choose a file
              </button>
            </div>
          )}
          {start.problems.length > 0 && (
            <div>
              <p>Not all of this file could be used. What could be read is below. Put the rest right and save it.</p>
              <Problems list={start.problems} />
            </div>
          )}
          <div className="side-by-side">
            <Field label="Name">
              {(props) => <input {...props} autoComplete="off" value={draft.name} onChange={(event) => change({ name: event.target.value })} />}
            </Field>
            <Field label="In one line" hint="Shown under the name. Without it, that's the first sentence of the text.">
              {(props) => <input {...props} autoComplete="off" value={draft.blurb} onChange={(event) => change({ blurb: event.target.value })} />}
            </Field>
          </div>
          <Field
            label="Who they are and how they talk"
            hint="Things they would really say help the most. Then what they pick at, and what they do when you're wrong or stuck."
          >
            {(props) => (
              <textarea {...props} rows={12} placeholder={EXAMPLE} value={draft.manner} onChange={(event) => change({ manner: event.target.value })} />
            )}
          </Field>
          <Choices label="When you say you're done and it's broken, they" options={WHEN_BROKEN} value={draft.broken_done} onChange={pickBroken} />
          <div className="persona-pace">
            <Choices
              label="They let a silence run for"
              options={silences(start.draft.pause_seconds)}
              value={draft.pause_seconds}
              onChange={(pause_seconds) => change({ pause_seconds })}
            />
            <Choices label="While you type, they" options={WHILE_TYPING} value={draft.cuts_in} onChange={(cuts_in) => change({ cuts_in })} />
          </div>
        </form>
        {leaving && (
          <Ask question={`${name || 'This interviewer'} isn't saved yet.`} onClose={() => setLeaving(null)}>
            <button
              className="btn"
              disabled={missing.length > 0}
              onClick={() => {
                setLeaving(null)
                void save(leaving.then)
              }}
            >
              Save
            </button>
            <button className="btn" onClick={leaving.go}>
              Don't save
            </button>
            <button className="btn main" onClick={() => setLeaving(null)}>
              Keep editing
            </button>
          </Ask>
        )}
        {replacing && (
          <Ask question="Replace what you wrote with this file?" onClose={() => setReplacing(null)}>
            <button className="btn" onClick={() => onFile(replacing)}>
              Replace it
            </button>
            <button className="btn main" onClick={() => setReplacing(null)}>
              Keep mine
            </button>
          </Ask>
        )}
      </Split>
    </div>
  )
}

const sentence = (parts: string[]) => {
  const words = parts.join(' and ')
  return words[0]!.toUpperCase() + words.slice(1)
}
