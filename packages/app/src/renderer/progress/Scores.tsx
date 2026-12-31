import type { Progress } from '@hotseat/core'
import { useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { NotRun } from '../look/index.ts'
import { longDay, shortDay, yearOf } from './dates.ts'

type Session = Progress['sessions'][number]
type Type = NonNullable<Session['type']> | 'unknown'

// Filled is with code, hollow is only talk. No circle twice, since those mean slipped and held below.
const KINDS: Record<Type, { name: string; shape: ReactNode }> = {
  coding: { name: 'Coding', shape: <circle cx="7" cy="7" r="5.5" /> },
  repo: { name: 'In a repo', shape: <rect x="2" y="2" width="10" height="10" /> },
  technical: { name: 'Technical', shape: <path className="hollow" d="M7 1.5L12.5 7L7 12.5L1.5 7Z" /> },
  behavioral: { name: 'Behavioral', shape: <path className="hollow" d="M7 2L12.5 12H1.5Z" /> },
  design: { name: 'System design', shape: <rect className="hollow" x="2" y="2" width="10" height="10" /> },
  unknown: { name: 'Type not known', shape: <rect x="1.5" y="5.5" width="11" height="3" /> },
}
const typeOf = ({ type }: Session): Type => type ?? 'unknown'

// Where grading got stricter. 0 when all of them were graded in the same way.
const strictFrom = (sessions: Session[]) => (sessions.at(-1)!.old ? 0 : sessions.findLastIndex(({ old }) => old) + 1)

const Kind = ({ type }: { type: Type }) => (
  <svg className="kind" viewBox="0 0 14 14" aria-hidden="true">
    {KINDS[type].shape}
  </svg>
)

// The first two rows of the book. Every session has a column of the same width, so a day with four
// of them stays readable.
export function Scores({ sessions, onOpen }: { sessions: Session[]; onOpen(sessionId: string): void }) {
  const types = (Object.keys(KINDS) as Type[]).filter((type) => sessions.some((session) => typeOf(session) === type))
  const last = sessions.length - 1
  const strict = strictFrom(sessions)
  const points = useRef<HTMLDivElement>(null)
  const [current, setCurrent] = useState(last)

  // One stop for Tab, and the arrow keys from there.
  function move(event: KeyboardEvent, i: number) {
    const to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: last }[event.key]
    const point = to === undefined ? undefined : points.current!.querySelectorAll('button')[to]
    if (!point) return
    event.preventDefault()
    point.focus()
  }

  return (
    <div className="book-row scores" role="toolbar" aria-label="The score of each session, oldest first" ref={points}>
      <div className="book-name">
        <h2>Score</h2>
        <small>
          {last === 0 ? "Out of 10. One interview says how that day went, not where you're heading." : 'Out of 10, oldest first.'}
          {types.length > 1 && ' Compare like with like.'}
          {strict > 0 && " Grading got stricter at the line, so a drop there doesn't mean you got worse."}
        </small>
        <ul>
          {types.map((type) => (
            <li key={type}>
              <Kind type={type} />
              {KINDS[type].name}
            </li>
          ))}
        </ul>
        {[10, 5, 0].map((score) => (
          <span key={score} className="scores-axis" style={{ '--score': score } as CSSProperties} aria-hidden="true">
            {score}
          </span>
        ))}
      </div>
      {strict > 0 && <span className="scores-line" style={{ gridColumn: strict + 2 }} aria-hidden="true" />}
      {sessions.map((session, i) => {
        const fromEnd = last - i
        const newYear = yearOf(session.date) !== yearOf(sessions[i - 1]?.date ?? new Date().toISOString())
        const score = session.score?.toFixed(1) ?? 'No score'
        const kind = KINDS[typeOf(session)].name
        const column = { gridColumn: i + 2, '--score': session.score ?? 0 } as CSSProperties
        return [
          <button
            key={session.id}
            className={`point ${fromEnd === 0 ? 'last' : ''} ${strict > 0 && session.old ? 'old' : ''}`}
            style={column}
            tabIndex={i === Math.min(current, last) ? 0 : -1}
            onFocus={() => setCurrent(i)}
            onKeyDown={(event) => move(event, i)}
            onClick={() => onOpen(session.id)}
            aria-label={`${score}, ${session.packTitle}, ${kind}, with ${session.personaName}, ${longDay(session.date)}`}
          >
            {session.score === null ? <NotRun /> : <Kind type={typeOf(session)} />}
            <b>{score}</b>
            <span className="point-tip">
              <strong>
                {score}, {session.packTitle}
              </strong>
              <span>
                {kind}, with {session.personaName}
              </span>
              <span>{longDay(session.date)}</span>
            </span>
          </button>,
          <small key={`${session.id} day`} className={`day ${fromEnd % 2 === 0 ? 'half' : ''} ${fromEnd % 3 === 0 ? 'third' : ''}`} style={column}>
            <span>{shortDay(session.date)}</span>
            {newYear && <b>{yearOf(session.date)}</b>}
          </small>,
        ]
      })}
    </div>
  )
}
