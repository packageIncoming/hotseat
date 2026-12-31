import { useEffect, useRef, useState } from 'react'
import type { KeyName } from '../shared/api.ts'
import { FirstSoundCheck } from './audio/index.ts'
import { Broken } from './Broken.tsx'
import { Home, type Picked } from './Home.tsx'
import { LeetcodePage, RanOut } from './leetcode/index.ts'
import { Navigation, type Place } from './look/index.ts'
import { MakePage } from './make/index.ts'
import { lastChoices, rememberChoices, TYPES as MADE } from './make/choices.ts'
import { DayPage, PlanPage } from './onsite/index.ts'
import { PersonasPage } from './personas/PersonasPage.tsx'
import { ProgressPage } from './progress/ProgressPage.tsx'
import { ReportPage } from './ReportPage.tsx'
import { Session } from './Session.tsx'
import { CalendarPage } from './schedule/index.ts'
import { SessionsPage } from './past/SessionsPage.tsx'
import { FirstKeys } from './settings/FirstKeys.tsx'
import { SettingsPage } from './settings/SettingsPage.tsx'
import type { Opened } from './start/index.ts'
import { Problems } from './parts.tsx'
import { useToday } from './useToday.ts'

type Screen =
  | { at: 'home' }
  | { at: 'settings' }
  | { at: 'make'; about?: string; projects?: boolean }
  | { at: 'calendar' }
  | { at: 'personas' }
  | { at: 'leetcode' }
  | { at: 'progress' }
  | { at: 'sessions' }
  | { at: 'sound' }
  | { at: 'onsite' }
  | { at: 'day'; id: string }
  | ({ at: 'session' } & Opened)
  | { at: 'report'; sessionId: string }

const PLACES: Record<Place, Screen> = {
  home: { at: 'home' },
  calendar: { at: 'calendar' },
  interviewers: { at: 'personas' },
  progress: { at: 'progress' },
  settings: { at: 'settings' },
}

export type { Hear } from './start/index.ts'

export function App() {
  const [keys, setKeys] = useState<Record<KeyName, boolean> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [screen, setScreen] = useState<Screen>({ at: 'home' })
  const [picked, setPicked] = useState<Picked>(() => ({ personaId: JSON.parse(localStorage.getItem('interviewer') ?? '"direct"') }))
  const [visit, setVisit] = useState(0)
  const asking = useRef<((leave: () => void) => void) | null>(null)

  // Every page that says today or yesterday is drawn again when that is another day.
  useToday()

  // Until it works, since the password store can need its own password first.
  function loadKeys() {
    window.hotseat.hasKeys().then(
      (have) => {
        setKeys(have)
        setError(null)
      },
      (e: Error) => {
        setError(e.message)
        setTimeout(loadKeys, 2000)
      },
    )
  }
  useEffect(loadKeys, [])
  // The window it asks in can be behind this one.
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 3000)
    return () => clearTimeout(timer)
  }, [])

  const home = () => setScreen({ at: 'home' })
  // Whoever it was last time sits there again, also after a restart.
  function pick(next: Picked) {
    setPicked(next)
    localStorage.setItem('interviewer', JSON.stringify(next.personaId))
  }
  // The form comes with that kind picked.
  function makeOne(kind: string) {
    const type = MADE.find(({ value }) => value === kind)?.value
    if (type) rememberChoices({ ...lastChoices(), type })
    setScreen({ at: 'make', projects: kind === 'projects' })
  }
  function go(place: Place) {
    const leave = () => {
      if (screen.at === 'session') screen.stopMic()
      setScreen(PLACES[place])
      // Going to where you already are starts it over, which is the way out of anything opened in it.
      setVisit((count) => count + 1)
    }
    if (asking.current) asking.current(leave)
    else leave()
  }

  if (error) return <Problems list={[error]} />
  if (!keys) return slow ? <Problems list={["Your computer's password store has your keys and hasn't answered yet. If it asks for its password in another window, type it there."]} /> : null
  if (!keys.anthropic || !keys.elevenlabs) {
    const saved = () => {
      setScreen({ at: 'sound' })
      loadKeys()
    }
    return <FirstKeys have={keys} onSaved={saved} />
  }

  const page = () => {
    switch (screen.at) {
      case 'home':
        return (
          <Home
            picked={picked}
            onPick={pick}
            onMake={() => setScreen({ at: 'make' })}
            onProjects={() => setScreen({ at: 'make', projects: true })}
            onLeetcode={() => setScreen({ at: 'leetcode' })}
            onPersonas={() => setScreen({ at: 'personas' })}
            onSessions={() => setScreen({ at: 'sessions' })}
            onReport={(sessionId) => setScreen({ at: 'report', sessionId })}
            onOnsite={() => setScreen({ at: 'onsite' })}
            onDay={(id) => setScreen({ at: 'day', id })}
            onOpened={(opened) => setScreen({ at: 'session', ...opened })}
          />
        )
      case 'settings':
        return <SettingsPage />
      case 'make':
        return (
          <MakePage
            about={screen.about}
            projects={screen.projects}
            onBack={home}
            onSit={(packId) => {
              setPicked({ ...picked, packId })
              home()
            }}
          />
        )
      case 'leetcode':
        return (
          <LeetcodePage
            personaId={picked.personaId}
            onPersona={(personaId) => pick({ ...picked, personaId })}
            rematch={picked.rematch ?? false}
            onRematch={(rematch) => pick({ ...picked, rematch })}
            onPersonas={() => setScreen({ at: 'personas' })}
            onOpened={(opened) => setScreen({ at: 'session', ...opened })}
          />
        )
      case 'calendar':
        return <CalendarPage />
      case 'personas':
        return <PersonasPage />
      case 'progress':
        return <ProgressPage onHome={home} onSessions={() => setScreen({ at: 'sessions' })} onMake={(about) => setScreen({ at: 'make', about })} />
      case 'sessions':
        return <SessionsPage onStart={home} onMake={(about) => setScreen({ at: 'make', about })} onOpened={(opened) => setScreen({ at: 'session', ...opened })} />
      case 'sound':
        return <FirstSoundCheck onDone={home} />
      case 'onsite':
        return <PlanPage onMake={makeOne} onOpened={(opened) => setScreen({ at: 'session', ...opened })} />
      case 'day':
        return (
          <DayPage
            id={screen.id}
            onBack={home}
            onMake={(about) => setScreen({ at: 'make', about })}
            onOpened={(opened) => setScreen({ at: 'session', ...opened })}
          />
        )
      case 'session':
        return (
          <Session
            sessionId={screen.sessionId}
            card={screen.card}
            listen={screen.listen}
            onEnded={() => {
              screen.stopMic()
              const { onsiteId } = screen.card
              setScreen(onsiteId ? { at: 'day', id: onsiteId } : { at: 'report', sessionId: screen.sessionId })
            }}
            onNeverStarted={() => {
              screen.stopMic()
              home()
            }}
          />
        )
      case 'report':
        return <ReportPage sessionId={screen.sessionId} onBack={home} onMake={(about) => setScreen({ at: 'make', about })} />
    }
  }

  return (
    <Navigation value={{ go, asking }}>
      <Broken key={`${visit} ${screen.at}`}>{page()}</Broken>
      <RanOut />
    </Navigation>
  )
}
