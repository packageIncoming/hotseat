import { useEffect, useState, type ReactNode } from 'react'
import type { Settings, SoundDevice } from '../../shared/api.ts'
import { Chair, Disc, Field, Floor, Meter, Nav, Navigation, Slab, Split, Title } from '../look/index.ts'
import { messageOf } from '../parts.tsx'
import { type DeviceList, findDevice, listDevices } from './devices.ts'
import { type SoundChoice, useSound } from './useSound.ts'
import './sound.css'

type Props = {
  choice: SoundChoice
  onChange(choice: SoundChoice): void
  sound: ReturnType<typeof useSound>
  // The slab.
  children: ReactNode
}

const NOTHING: DeviceList = { standard: '', devices: [] }
const WINDOWS = navigator.userAgent.includes('Windows')

// The whole right side of a screen.
export function SoundCheck({ choice, onChange, sound, children }: Props) {
  const { mic, speaker } = choice
  const mics = useDevices('audioinput')
  const speakers = useDevices('audiooutput')

  const inUse = (list: DeviceList, picked: SoundDevice | null) => findDevice(list, picked)?.label ?? list.standard ?? ''
  // Windows names them this way. Elsewhere the names don't say.
  const bluetooth = [inUse(mics, mic), inUse(speakers, speaker)].every((name) => name.includes('(Bluetooth)'))

  return (
    <>
      <div className="side-top sound-top">
        <h2>Sound check</h2>
        <Field
          label="Microphone"
          problem={sound.micProblem}
          hint={
            sound.micNews ??
            (bluetooth &&
              "A Bluetooth headset sounds worse, or goes silent, while its own microphone is on. If you can't hear the test, pick another microphone.")
          }
        >
          {(props) => <Picker {...props} list={mics} choice={mic} onPick={(device) => onChange({ mic: device, speaker })} />}
        </Field>
        <Field
          label="Headphones or speakers"
          problem={sound.testProblem}
          hint={
            sound.test === 'played' && !sound.testProblem ? (
              <>
                Did you hear three notes? If not, turn the volume up or pick other speakers.
                {WINDOWS && ' Windows can also send one app somewhere else: look for Hotseat or Electron in Windows Settings, System, Sound, Volume mixer.'}
              </>
            ) : (
              'The test is three soft notes.'
            )
          }
        >
          {(props) => (
            <div className="pick-and-play">
              <Picker {...props} list={speakers} choice={speaker} onPick={(device) => onChange({ mic, speaker: device })} />
              <button type="button" className="btn" aria-disabled={sound.test === 'playing'} onClick={() => void sound.play()}>
                Play a test
              </button>
            </div>
          )}
        </Field>
      </div>
      <Floor>
        <Meter meter={sound.meter} off={sound.micProblem !== null} />
        <Chair persona="direct" is={sound.test === 'playing' ? 'live' : 'quiet'} />
      </Floor>
      {children}
    </>
  )
}

function useDevices(kind: 'audioinput' | 'audiooutput') {
  const [list, setList] = useState(NOTHING)
  useEffect(() => {
    const load = () => void listDevices(kind).then(setList)
    load()
    navigator.mediaDevices.addEventListener('devicechange', load)
    return () => navigator.mediaDevices.removeEventListener('devicechange', load)
  }, [])
  return list
}

type PickerProps = {
  id: string
  className: string
  list: DeviceList
  choice: SoundDevice | null
  onPick(device: SoundDevice | null): void
}

function Picker({ list, choice, onPick, ...props }: PickerProps) {
  const found = findDevice(list, choice)
  return (
    <select
      {...props}
      value={found?.id ?? choice?.id ?? ''}
      onChange={(event) => onPick(list.devices.find(({ id }) => id === event.target.value) ?? null)}
    >
      <option value="">{list.standard ? `System default: ${list.standard}` : 'System default'}</option>
      {choice && !found && <option value={choice.id}>{choice.label} (not connected)</option>}
      {list.devices.map(({ id, label }) => (
        <option key={id} value={id}>
          {label}
        </option>
      ))}
    </select>
  )
}

// Comes right after the keys are first saved.
export function FirstSoundCheck({ onDone }: { onDone(): void }) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const failed = (error: unknown) => setProblem(messageOf(error))
  useEffect(() => void window.hotseat.settings().then(setSettings, failed), [])

  function change(choice: SoundChoice) {
    const next = { ...settings!, ...choice }
    setSettings(next)
    setProblem(null)
    window.hotseat.saveSettings(next).catch(failed)
  }

  return (
    <Navigation value={null}>
      {settings ? (
        <FirstCheck choice={settings} onChange={change} problem={problem} onDone={onDone} />
      ) : (
        <Split nav={<Nav />} side={<Slab title="Continue" onClick={onDone} is="wait" />}>
          <Title>Can you hear each other?</Title>
          {problem && <p className="wrong pad">{problem}</p>}
        </Split>
      )}
    </Navigation>
  )
}

type FirstProps = { choice: SoundChoice; onChange(choice: SoundChoice): void; problem: string | null; onDone(): void }

function FirstCheck({ choice, onChange, problem, onDone }: FirstProps) {
  const sound = useSound(choice)
  const played = sound.test === 'played' && !sound.testProblem
  const done = sound.heard && played
  return (
    <Split
      nav={<Nav />}
      side={
        <SoundCheck choice={choice} onChange={onChange} sound={sound}>
          <Slab
            title="Continue"
            note={done ? 'On to your first interview.' : 'Try both first. This check is in Settings too, under Sound.'}
            is={done ? 'ready' : 'wait'}
            onClick={onDone}
          />
        </SoundCheck>
      }
    >
      <Title>Can you hear each other?</Title>
      <div className="form">
        <p className="lead">Everything in an interview is said out loud, so this has to work.</p>
        <ul className="checks">
          <li>
            <Disc full={sound.heard ? 1 : 0} />
            <div>
              <h2>It hears you</h2>
              <p role="status">{sound.heard ? 'Hotseat hears you.' : 'Say something. Your chair fills up as you talk.'}</p>
            </div>
          </li>
          <li>
            <Disc full={played ? 1 : 0} />
            <div>
              <h2>You hear it</h2>
              <p>Play a test, and listen for three soft notes. The chair across from you lights up while it plays.</p>
            </div>
          </li>
        </ul>
        <p className="lead">Wear headphones if you can. They keep the interviewer from hearing itself.</p>
        <p className="lead">
          Interviews are recorded so you can hear yourself back in the report. Recordings stay on this computer and are never sent
          anywhere. You can turn them off in Settings, under Recordings.
        </p>
        {problem && <p className="wrong">That choice wasn't saved. {problem}</p>}
      </div>
    </Split>
  )
}
