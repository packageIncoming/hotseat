import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { messageOf } from '../parts.tsx'
import { KeyField, KEYS } from './KeyField.tsx'
import type { SectionProps } from './section.ts'

export function KeysNow({ models, voices }: SectionProps) {
  const wrong = [models.problem && 'Anthropic', voices.problem && 'ElevenLabs'].filter(Boolean)
  return wrong.length > 0 ? `Trouble with ${wrong.join(' and ')}` : 'Both saved'
}

export function Keys({ models, voices, reload }: SectionProps) {
  const trouble = { anthropic: models.problem, elevenlabs: voices.problem }
  return (
    <div className="side-scroll settings-side">
      <h2>Keys</h2>
      {KEYS.map((about) => (
        <Key key={about.name} about={about} trouble={trouble[about.name]} onSaved={reload} />
      ))}
    </div>
  )
}

function Key({ about, trouble, onSaved }: { about: (typeof KEYS)[number]; trouble: string | null; onSaved(): void }) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const replace = useRef<HTMLButtonElement>(null)

  function close() {
    // The form is about to go, and the focus with it.
    flushSync(() => setOpen(false))
    replace.current?.focus()
    setValue('')
    setProblem(null)
  }

  async function save() {
    if (saving || !value.trim()) return
    setSaving(true)
    setProblem(null)
    try {
      await window.hotseat.saveKey(about.name, value)
      close()
      onSaved()
    } catch (error) {
      setProblem(messageOf(error))
    }
    setSaving(false)
  }

  if (!open) {
    return (
      <div>
        <h3>{about.label}</h3>
        <div className="saved-key">
          <p>Saved on this computer</p>
          <button type="button" className="btn" ref={replace} onClick={() => setOpen(true)}>
            Replace
          </button>
        </div>
        {trouble && <p className="wrong">{trouble}</p>}
      </div>
    )
  }
  return (
    <form
      onKeyDown={(event) => event.key === 'Escape' && !saving && close()}
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <KeyField about={about} value={value} onType={setValue} problem={problem} input={{ autoFocus: true, readOnly: saving }} />
      <div className="buttons">
        <button className="btn main" disabled={!value.trim()} aria-disabled={saving}>
          {saving ? 'Trying it' : 'Save key'}
        </button>
        <button type="button" className="btn" disabled={saving} onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  )
}
