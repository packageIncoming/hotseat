import { Fragment, useEffect, useRef, useState } from 'react'
import type { KeyName } from '../shared/api.ts'
import { FirstSoundCheck } from './audio/index.ts'
import { Home, type Picked } from './Home.tsx'
import { LeetcodePage } from './leetcode/index.ts'
import { Navigation, type Place } from './look/index.ts'
import { MakePage } from './make/index.ts'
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

  const loadKeys = () => window.hotseat.hasKeys().then(setKeys, (e: Error) => setError(e.message))
  useEffect(() => void loadKeys(), [])

  const home = () => setScreen({ at: 'home' })
  // Whoever it was last time sits there again, also after a restart.
  function pick(next: Picked) {
    setPicked(next)
    localStorage.setItem('interviewer', JSON.stringify(next.personaId))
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
  if (!keys) return null
  if (!keys.anthropic || !keys.elevenlabs) {
    const saved = () => {
      setScreen({ at: 'sound' })
      void loadKeys()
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
        return <SessionsPage onStart={home} onMake={(about) => setScreen({ at: 'make', about })} />
      case 'sound':
        return <FirstSoundCheck onDone={home} />
      case 'session':
        return (
          <Session
            card={screen.card}
            listen={screen.listen}
            onEnded={() => {
              screen.stopMic()
              setScreen({ at: 'report', sessionId: screen.sessionId })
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
      <Fragment key={visit}>{page()}</Fragment>
    </Navigation>
  )
}
