import type { Role } from '@hotseat/core'
import { useEffect, useState } from 'react'
import type { KeyName, Settings } from '../shared/api.ts'
import { KEYS } from './Keys.tsx'
import { Page, Problems, messageOf } from './parts.tsx'

const ROLES: { role: Role; label: string; does: string }[] = [
  { role: 'background', label: 'Background', does: 'Watches your code and decides what is worth asking.' },
  { role: 'speaker', label: 'Speaker', does: 'Talks with you. A faster model answers sooner.' },
  { role: 'grader', label: 'Grader', does: 'Writes the report when the interview is over.' },
]

export function SettingsPage({ onBack }: { onBack: () => void }) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [models, setModels] = useState<string[]>([])
  const [voices, setVoices] = useState<{ id: string; name: string }[]>([])
  const [problems, setProblems] = useState<string[]>([])

  const failed = (what: string) => (error: unknown) => setProblems((list) => [...list, `${what} ${messageOf(error)}`])

  function loadLists() {
    setProblems([])
    window.hotseat.modelIds().then(setModels, failed("Couldn't get the list of models."))
    window.hotseat.voices().then(setVoices, failed("Couldn't get the list of voices."))
  }

  useEffect(() => {
    window.hotseat.settings().then(setSettings, failed("Couldn't read the settings."))
    loadLists()
  }, [])

  function change(next: Settings) {
    const before = settings
    setSettings(next)
    window.hotseat.saveSettings(next).catch((error) => {
      setSettings(before)
      failed("That change wasn't saved.")(error)
    })
  }

  async function pickFolder(which: 'packsDir' | 'sessionsDir') {
    const folder = await window.hotseat.chooseFolder()
    if (folder && settings) change({ ...settings, [which]: folder })
  }

  if (!settings) return <Page title="Settings" left={<button onClick={onBack}>Back</button>}><Problems list={problems} /></Page>

  // The saved choice is always offered, even when the list couldn't be loaded.
  const modelOptions = (chosen: string) => (models.includes(chosen) ? models : [chosen, ...models])
  const voiceKnown = voices.some((voice) => voice.id === settings.voiceId)

  return (
    <Page title="Settings" left={<button onClick={onBack}>Back</button>}>
      <div className="settings">
        <Problems list={problems} />
        <section>
          <h2>Keys</h2>
          {KEYS.map(({ name, label, sent }) => (
            <ReplaceKey key={name} name={name} label={label} sent={sent} onSaved={loadLists} />
          ))}
        </section>
        <section>
          <h2>Models</h2>
          {ROLES.map(({ role, label, does }) => (
            <label key={role} className="row">
              <span>{label}</span>
              <div>
                <select
                  value={settings.models[role]}
                  onChange={(event) => change({ ...settings, models: { ...settings.models, [role]: event.target.value } })}
                >
                  {modelOptions(settings.models[role]).map((id) => (
                    <option key={id}>{id}</option>
                  ))}
                </select>
                <small>{does}</small>
              </div>
            </label>
          ))}
        </section>
        <section>
          <h2>Voice</h2>
          <label className="row">
            <span>Interviewer's voice</span>
            <div>
              <select value={settings.voiceId} onChange={(event) => change({ ...settings, voiceId: event.target.value })}>
                {!voiceKnown && <option value={settings.voiceId}>{settings.voiceId}</option>}
                {voices.map((voice) => (
                  <option key={voice.id} value={voice.id}>
                    {voice.name}
                  </option>
                ))}
              </select>
            </div>
          </label>
        </section>
        <section>
          <h2>Folders</h2>
          {(['packsDir', 'sessionsDir'] as const).map((which) => (
            <div key={which} className="row">
              <span>{which === 'packsDir' ? 'Packs' : 'Sessions'}</span>
              <div>
                <code>{settings[which]}</code>
                <button onClick={() => void pickFolder(which)}>Change</button>
              </div>
            </div>
          ))}
        </section>
      </div>
    </Page>
  )
}

function ReplaceKey({ name, label, sent, onSaved }: { name: KeyName; label: string; sent: string; onSaved: () => void }) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const [problem, setProblem] = useState<string | null>(null)

  function close() {
    setOpen(false)
    setValue('')
    setProblem(null)
  }

  async function save() {
    try {
      await window.hotseat.saveKey(name, value)
      close()
      onSaved()
    } catch (error) {
      setProblem(messageOf(error))
    }
  }

  return (
    <div className="row">
      <span>{label}</span>
      <div>
        {open ? (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              void save()
            }}
          >
            <input
              type="password"
              aria-label={`New ${label}`}
              autoComplete="off"
              autoFocus
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
            <button className="primary" disabled={!value.trim()}>
              Save key
            </button>
            <button type="button" onClick={close}>
              Cancel
            </button>
          </form>
        ) : (
          <>
            <span className="stored">Saved on this computer</span>
            <button onClick={() => setOpen(true)}>Replace</button>
          </>
        )}
        <Problems list={problem ? [problem] : []} />
        <small>{sent}</small>
      </div>
    </div>
  )
}
