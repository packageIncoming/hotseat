import { useEffect, useState, type ReactNode } from 'react'
import type { PersonaCard } from '../../shared/api.ts'
import { Chair, Floor, MyChair } from '../look/index.ts'
import { Problems, messageOf } from '../parts.tsx'
import './start.css'

type Props = {
  // Null is a surprise. Undefined means that nobody is picked yet.
  picked: string | null | undefined
  onPick(personaId: string | null): void
  disabled: boolean
  // Goes to the interviewers.
  onAdd?(): void
  // Goes under what is said about them.
  children?: ReactNode
}

// The upper part of the right side: everyone who can sit across from you, and the two chairs.
export function PickInterviewer({ picked, onPick, disabled, onAdd, children }: Props) {
  const [personas, setPersonas] = useState<PersonaCard[] | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    const load = () => void window.hotseat.personas().then(setPersonas, (error) => setProblem(messageOf(error)))
    load()
    // Someone who just put a file in the folder comes back to this window and expects to see it.
    window.addEventListener('focus', load)
    return () => window.removeEventListener('focus', load)
  }, [])

  const usable = personas?.filter(({ problems }) => problems.length === 0) ?? []
  const broken = (personas?.length ?? 0) - usable.length
  // One that was picked before and has gone since counts as nobody. While they load, nobody is gone.
  const gone = personas !== null && typeof picked === 'string' && !usable.some(({ id }) => id === picked)
  const seated = gone ? undefined : picked
  const all = [{ id: null, name: 'Surprise me', blurb: 'One of the others. The report tells you who it was.' }, ...usable]

  return (
    <>
      <fieldset className="who" disabled={disabled}>
        <legend className="unseen">Interviewer</legend>
        <div className="who-head">
          <h2>Pick an interviewer</h2>
          {onAdd && (
            <button type="button" className="txt" disabled={disabled} onClick={onAdd}>
              {broken > 0 ? `${broken} can't be used` : 'Add one'}
            </button>
          )}
        </div>
        <div className="who-list">
          {all.map(({ id, name }) => (
            <label key={id} className="pickable">
              <input type="radio" name="interviewer" checked={id === seated} onChange={() => onPick(id)} />
              <Chair persona={id} />
              <span>{name}</span>
            </label>
          ))}
        </div>
        <p className="who-blurb" aria-live="polite">{all.find(({ id }) => id === seated)?.blurb ?? 'They give the same interview. They differ in how they treat you.'}</p>
        <Problems list={problem ? [problem] : []} />
        {children}
      </fieldset>
      <Floor>
        <MyChair />
        {seated !== undefined && <Chair persona={seated} />}
      </Floor>
    </>
  )
}
