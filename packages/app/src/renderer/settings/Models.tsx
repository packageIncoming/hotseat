import type { Role } from '@hotseat/core'
import { Field } from '../look/index.ts'
import type { SectionProps } from './section.ts'

export const ROLES: { role: Role; label: string; does: string }[] = [
  { role: 'background', label: 'Background', does: 'Watches your code and decides what is worth asking.' },
  { role: 'speaker', label: 'Speaker', does: 'Talks with you. A faster model answers sooner.' },
  { role: 'grader', label: 'Grader', does: 'Writes the report when the interview is over.' },
  { role: 'writer', label: 'Writer', does: 'Makes new interviews. A stronger model makes fewer mistakes and costs more.' },
  { role: 'assistant', label: 'Assistant', does: 'Helps you with the code, in interviews that allow one. A faster model answers sooner.' },
]

export const ModelsNow = ({ settings }: SectionProps) => [...new Set(Object.values(settings.models))].join(', ')

export function Models({ settings, change, models }: SectionProps) {
  return (
    <div className="side-scroll settings-side">
      <h2>Models</h2>
      {models.problem && <p className="wrong">Couldn't get the list of models. {models.problem}</p>}
      {ROLES.map(({ role, label, does }) => {
        const chosen = settings.models[role]
        const all = models.value ?? []
        return (
          <Field key={role} label={label} hint={does}>
            {(props) => (
              <select {...props} value={chosen} onChange={(event) => change({ models: { ...settings.models, [role]: event.target.value } })}>
                {/* The saved choice is always offered, even when the list couldn't be loaded. */}
                {(all.includes(chosen) ? all : [chosen, ...all]).map((id) => (
                  <option key={id}>{id}</option>
                ))}
              </select>
            )}
          </Field>
        )
      })}
    </div>
  )
}
