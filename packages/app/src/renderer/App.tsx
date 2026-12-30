import type { PackCard } from '@hotseat/core'
import { useEffect, useState } from 'react'
import type { KeyName } from '../shared/api.ts'
import { Home } from './Home.tsx'
import { FirstKeys } from './Keys.tsx'
import { ReportPage } from './ReportPage.tsx'
import { Session } from './Session.tsx'
import { SettingsPage } from './SettingsPage.tsx'
import { Problems } from './parts.tsx'

type Screen =
  | { at: 'home' }
  | { at: 'settings' }
  | { at: 'session'; sessionId: string; card: PackCard; stopMic: () => void; listen: (hear: Hear) => void }
  | { at: 'report'; sessionId: string }

export type Hear = (pcm: Uint8Array) => void

export function App() {
  const [keys, setKeys] = useState<Record<KeyName, boolean> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [screen, setScreen] = useState<Screen>({ at: 'home' })

  const loadKeys = () => window.hotseat.hasKeys().then(setKeys, (e: Error) => setError(e.message))
  useEffect(() => void loadKeys(), [])

  const home = () => setScreen({ at: 'home' })

  if (error) return <Problems list={[error]} />
  if (!keys) return null
  if (!keys.anthropic || !keys.elevenlabs) return <FirstKeys have={keys} onSaved={loadKeys} />

  switch (screen.at) {
    case 'home':
      return (
        <Home
          onSettings={() => setScreen({ at: 'settings' })}
          onReport={(sessionId) => setScreen({ at: 'report', sessionId })}
          onOpened={(opened) => setScreen({ at: 'session', ...opened })}
        />
      )
    case 'settings':
      return <SettingsPage onBack={home} />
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
      return <ReportPage sessionId={screen.sessionId} onBack={home} />
  }
}
