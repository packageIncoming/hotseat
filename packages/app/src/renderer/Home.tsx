import type { PackCard } from '@hotseat/core'
import { useEffect, useState } from 'react'
import type { PackEntry, PastSession } from '../shared/api.ts'
import type { Hear } from './App.tsx'
import { startMic } from './audio/index.ts'
import { Page, Problems, messageOf } from './parts.tsx'

const TYPES: Record<PackCard['type'], string> = { coding: 'Coding', technical: 'Technical, no code', repo: 'Inside a repo' }
const LEVELS: Record<PackCard['difficulty'], string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' }

export type Opened = { sessionId: string; card: PackCard; stopMic: () => void; listen: (hear: Hear) => void }

type Props = { onSettings(): void; onReport(sessionId: string): void; onOpened(opened: Opened): void }

export function Home({ onSettings, onReport, onOpened }: Props) {
  const [packs, setPacks] = useState<PackEntry[] | null>(null)
  const [styles, setStyles] = useState<{ id: string; name: string; blurb: string }[]>([])
  const [past, setPast] = useState<PastSession[]>([])
  const [packId, setPackId] = useState<string | null>(null)
  const [styleId, setStyleId] = useState<string | null>(null)
  const [problems, setProblems] = useState<string[]>([])
  const [opening, setOpening] = useState(false)

  useEffect(() => {
    const failed = (error: unknown) => setProblems((list) => [...list, messageOf(error)])
    window.hotseat.packs().then(setPacks, failed)
    window.hotseat.pastSessions().then(setPast, failed)
    window.hotseat.styles().then(setStyles, failed)
  }, [])

  const cards = packs?.flatMap((entry) => entry.card ?? []) ?? []
  const refused = packs?.flatMap((entry) => (entry.card ? [] : entry)) ?? []

  async function start() {
    if (!packId || !styleId) return
    setOpening(true)
    setProblems([])
    let stopMic = () => {}
    try {
      // The microphone comes first, so a missing one is found before anything else is spent.
      let hear: Hear = () => {}
      stopMic = await startMic((pcm) => hear(pcm)).catch((error) => Promise.reject(new Error(micProblem(error))))
      const opened = await window.hotseat.open(packId, styleId)
      if (opened.ok) {
        onOpened({ sessionId: opened.sessionId, card: opened.card, stopMic, listen: (next) => (hear = next) })
        return
      }
      setProblems(opened.problems)
    } catch (error) {
      setProblems([messageOf(error)])
    }
    stopMic()
    setOpening(false)
  }

  return (
    <Page title="Hotseat" right={<button disabled={opening} onClick={onSettings}>Settings</button>}>
      <div className="home">
        <main>
          <section>
            <h2>Interviews</h2>
            {cards.length > 0 && (
              <table className="packs">
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Type</th>
                    <th>Problem</th>
                    <th>Pair</th>
                    <th>Length</th>
                    <th>Difficulty</th>
                  </tr>
                </thead>
                <tbody>
                  {cards.map((card) => (
                    <tr key={card.id} className={card.id === packId ? 'chosen' : ''} onClick={() => !opening && setPackId(card.id)}>
                      <td>
                        <label>
                          <input
                            type="radio"
                            name="pack"
                            checked={card.id === packId}
                            disabled={opening}
                            onChange={() => setPackId(card.id)}
                          />
                          {card.title}
                        </label>
                      </td>
                      <td>{TYPES[card.type]}</td>
                      <td>{card.statement === 'shown' ? 'On screen' : 'Spoken only'}</td>
                      <td>{card.pair ? 'Yes' : 'No'}</td>
                      <td>{card.minutes} min</td>
                      <td>{LEVELS[card.difficulty]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {packs && cards.length === 0 && (
              <p className="muted">No interviews found. Put a pack folder in your packs folder, then come back here.</p>
            )}
            {refused.map((entry) => (
              <details key={entry.id} className="refused">
                <summary>
                  {entry.id} can't be used, {entry.problems.length === 1 ? '1 problem' : `${entry.problems.length} problems`}
                </summary>
                <Problems list={entry.problems} />
              </details>
            ))}
          </section>

          <section>
            <h2>Past sessions</h2>
            {past.length === 0 ? (
              <p className="muted">None yet. Each finished interview is kept here with its score and report.</p>
            ) : (
              <table className="past">
                <tbody>
                  {past.map((session) => (
                    <tr key={session.id}>
                      <td className="score">{session.score === null ? '' : session.score.toFixed(1)}</td>
                      <td>{session.packTitle}</td>
                      <td className="muted">{formatDate(session.date)}</td>
                      <td className="actions">
                        <button className="link" onClick={() => onReport(session.id)}>
                          {session.score === null ? 'Grade it' : 'Read report'}
                        </button>
                        <button
                          className="link"
                          onClick={() => window.hotseat.showFolder(session.id).catch((e) => setProblems([messageOf(e)]))}
                        >
                          Open folder
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </main>

        <aside>
          <fieldset disabled={opening}>
            <legend>Interviewer</legend>
            {styles.map((style) => (
              <label key={style.id} className={style.id === styleId ? 'style chosen' : 'style'}>
                <input type="radio" name="style" checked={style.id === styleId} onChange={() => setStyleId(style.id)} />
                <span>
                  <b>{style.name}</b>
                  {style.blurb}
                </span>
              </label>
            ))}
          </fieldset>
          <Problems list={problems} />
          <button className="primary" disabled={!packId || !styleId || opening} onClick={start}>
            {opening ? 'Getting ready' : 'Start interview'}
          </button>
          <p className="muted" aria-live="polite">
            {opening
              ? "Checking the pack. The first time, its own solutions are built and tested, which can take a minute."
              : packId && styleId
                ? 'The interviewer starts talking right away. You answer out loud.'
                : 'Pick an interview and an interviewer.'}
          </p>
        </aside>
      </div>
    </Page>
  )
}

function micProblem(error: unknown) {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotFoundError') return 'No microphone was found. Plug one in, then try again.'
  if (name === 'NotAllowedError')
    return 'Your computer is blocking the microphone. On Windows, open Settings, Privacy & security, Microphone, and let desktop apps use it.'
  return `The microphone could not be turned on. ${messageOf(error)}`
}

const formatDate = (date: string) =>
  new Date(date).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
