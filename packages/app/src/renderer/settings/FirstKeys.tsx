import { useRef, useState } from 'react'
import type { KeyName } from '../../shared/api.ts'
import { Chair, Floor, MyChair, Nav, Slab, Split, Title } from '../look/index.ts'
import { messageOf } from '../parts.tsx'
import { KeyField, KEYS } from './KeyField.tsx'

const NONE = { anthropic: null, elevenlabs: null }

export function FirstKeys({ have, onSaved }: { have: Record<KeyName, boolean>; onSaved(): void }) {
  const [values, setValues] = useState<Record<KeyName, string>>({ anthropic: '', elevenlabs: '' })
  const [problems, setProblems] = useState<Record<KeyName, string | null>>(NONE)
  const [saved, setSaved] = useState(have)
  const [saving, setSaving] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const asked = KEYS.filter(({ name }) => !have[name])
  const empty = asked.some(({ name }) => !values[name].trim())

  async function save() {
    if (saving) return
    if (empty) return form.current?.querySelector<HTMLInputElement>('input:placeholder-shown')?.focus()
    setSaving(true)
    setProblems(NONE)
    // Both are tried even if the first is wrong, so there is only one round of fixing.
    let wrong = false
    for (const { name } of asked) {
      if (saved[name]) continue
      try {
        await window.hotseat.saveKey(name, values[name])
        setSaved((now) => ({ ...now, [name]: true }))
      } catch (error) {
        wrong = true
        setProblems((now) => ({ ...now, [name]: messageOf(error) }))
      }
    }
    if (!wrong) return onSaved()
    setSaving(false)
  }

  return (
    <Split
      nav={<Nav />}
      side={
        <>
          <div className="side-top">
            <h2>They ask. You answer out loud, and write the code while they watch.</h2>
            <p>Afterwards you get a score out of 10 and the exact words that earned it.</p>
          </div>
          <Floor>
            <MyChair />
            <Chair persona="direct" />
          </Floor>
          {saving ? (
            <Slab title="Trying your keys" note="A few words to each service, to see that everything works." is="busy" />
          ) : (
            <Slab
              title="Save keys"
              note={empty ? 'Paste both first.' : 'Next is a sound check, then your first interview.'}
              is={empty ? 'wait' : 'ready'}
              form="keys"
            />
          )}
        </>
      }
    >
      <Title>{asked.length === 2 ? 'Two keys, once' : 'One more key'}</Title>
      <form
        id="keys"
        className="form first-keys"
        ref={form}
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <p className="lead">
          The interviewer thinks with Anthropic's models, and talks and listens through ElevenLabs. Hotseat is free and
          uses your own account with each.
        </p>
        {asked.map((about, index) => (
          <KeyField
            key={about.name}
            about={about}
            value={values[about.name]}
            onType={(value) => setValues({ ...values, [about.name]: value })}
            problem={problems[about.name]}
            saved={saved[about.name]}
            input={{ autoFocus: index === 0, readOnly: saving, placeholder: ' ' }}
          />
        ))}
        <p>
          Both are tried out before they're saved, then locked with your computer's own password store. Your code and what
          is said go to Anthropic, and the sound of your microphone to ElevenLabs.
        </p>
      </form>
    </Split>
  )
}
