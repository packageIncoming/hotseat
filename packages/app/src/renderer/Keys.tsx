import { useState } from 'react'
import type { KeyName } from '../shared/api.ts'
import { Page, Problems, messageOf } from './parts.tsx'

export const KEYS: { name: KeyName; label: string; sent: string }[] = [
  {
    name: 'anthropic',
    label: 'Anthropic key',
    sent: 'Sent to Anthropic, along with your code and the transcript of what is said.',
  },
  {
    name: 'elevenlabs',
    label: 'ElevenLabs key',
    sent: 'Sent to ElevenLabs, along with your microphone audio and the words the interviewer speaks.',
  },
]

export function FirstKeys({ have, onSaved }: { have: Record<KeyName, boolean>; onSaved: () => void }) {
  const [values, setValues] = useState<Record<KeyName, string>>({ anthropic: '', elevenlabs: '' })
  const [problem, setProblem] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const missing = KEYS.filter((key) => !have[key.name])

  async function save() {
    setSaving(true)
    setProblem(null)
    try {
      for (const { name } of missing) await window.hotseat.saveKey(name, values[name])
      onSaved()
    } catch (error) {
      setProblem(messageOf(error))
      setSaving(false)
    }
  }

  return (
    <Page title="Hotseat">
      <form
        className="first-keys"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <h2>Add your keys</h2>
        <p>
          The interviewer thinks with Anthropic's models and speaks and listens through ElevenLabs. Hotseat uses your
          own account with each. Both charge for use.
        </p>
        {missing.map(({ name, label, sent }) => (
          <label key={name} className="field">
            <span>{label}</span>
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={values[name]}
              onChange={(event) => setValues({ ...values, [name]: event.target.value })}
            />
            <small>{sent}</small>
          </label>
        ))}
        <p className="muted">
          The keys are encrypted with your computer's own password store and kept in Hotseat's settings folder on this
          machine. They go to no one else.
        </p>
        <Problems list={problem ? [problem] : []} />
        <button className="primary" disabled={saving || missing.some(({ name }) => !values[name].trim())}>
          Save keys
        </button>
      </form>
    </Page>
  )
}
