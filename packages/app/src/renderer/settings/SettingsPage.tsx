import { useEffect, useState } from 'react'
import type { Settings } from '../../shared/api.ts'
import { LeetcodeNow, LeetcodeSettings } from '../leetcode/index.ts'
import { Nav, Split, Title } from '../look/index.ts'
import { messageOf } from '../parts.tsx'
import { ThemeMaker, ThemeNow, Themes, type Start } from '../themes/index.ts'
import { Folders, FoldersNow } from './Folders.tsx'
import { Keys, KeysNow } from './Keys.tsx'
import { Models, ModelsNow } from './Models.tsx'
import { Recordings, RecordingsNow } from './Recordings.tsx'
import type { Loaded, Section, SectionProps } from './section.ts'
import { Sound, SoundNow } from './Sound.tsx'
import { TestEverything, TestEverythingNow } from './TestEverything.tsx'
import { Voice, VoiceNow } from './Voice.tsx'
import './settings.css'

const SECTIONS: Section[] = [
  { name: 'Keys', Now: KeysNow, Side: Keys },
  { name: 'Models', Now: ModelsNow, Side: Models },
  { name: 'Voice', Now: VoiceNow, Side: Voice },
  { name: 'Sound', Now: SoundNow, Side: Sound },
  { name: 'Recordings', Now: RecordingsNow, Side: Recordings },
  { name: 'Theme', Now: ThemeNow, Side: Themes },
  { name: 'Folders', Now: FoldersNow, Side: Folders },
  { name: 'LeetCode', Now: LeetcodeNow, Side: LeetcodeSettings },
  { name: 'Test everything', Now: TestEverythingNow, Side: TestEverything },
]

const LOADING = { value: null, problem: null }

export function SettingsPage() {
  const [at, setAt] = useState(SECTIONS[0]!)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [models, setModels] = useState<Loaded<string[]>>(LOADING)
  const [voices, setVoices] = useState<Loaded<{ id: string; name: string }[]>>(LOADING)
  const [problem, setProblem] = useState<string | null>(null)
  const [theme, makeTheme] = useState<Start | null>(null)

  function reload() {
    setModels(LOADING)
    setVoices(LOADING)
    void load(window.hotseat.modelIds()).then(setModels)
    void load(window.hotseat.voices()).then(setVoices)
  }

  useEffect(() => {
    window.hotseat.settings().then(setSettings, (error) => setProblem(`Couldn't read the settings. ${messageOf(error)}`))
    reload()
  }, [])

  function change(some: Partial<Settings>) {
    const before = settings!
    const next = { ...before, ...some }
    setSettings(next)
    setProblem(null)
    window.hotseat.saveSettings(next).catch((error) => {
      setSettings(before)
      setProblem(`That change wasn't saved. ${messageOf(error)}`)
    })
  }

  if (theme) {
    const done = (id: string | null) => {
      makeTheme(null)
      if (id) change({ theme: id })
    }
    return <ThemeMaker start={theme} onDone={done} />
  }

  const props: SectionProps | null = settings && { settings, change, models, voices, reload, makeTheme }
  return (
    <Split nav={<Nav at="settings" />} side={props && <at.Side key={at.name} {...props} />}>
      <Title right={<p className="muted">Changes are saved as you make them.</p>}>Settings</Title>
      {props && (
        <div className="list sections">
          {SECTIONS.map((section) => (
            <button key={section.name} type="button" className="list-row pickable" aria-pressed={section === at} onClick={() => setAt(section)}>
              <b>{section.name}</b>
              <span className="muted">
                <section.Now {...props} />
              </span>
            </button>
          ))}
        </div>
      )}
      {problem && <p className="wrong pad" role="alert">{problem}</p>}
    </Split>
  )
}

const load = <T,>(asked: Promise<T>): Promise<Loaded<T>> =>
  asked.then(
    (value) => ({ value, problem: null }),
    (error) => ({ value: null, problem: messageOf(error) }),
  )
