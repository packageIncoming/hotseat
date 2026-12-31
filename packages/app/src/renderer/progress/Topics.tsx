import type { Topic } from '@hotseat/core'
import type { ReactNode } from 'react'
import { Disc, PickRow, Quote } from '../look/index.ts'
import { longDay } from './dates.ts'

const Slipped = () => <Disc full={0} tone="bad" />
const Held = () => <Disc full={1} tone="good" />

export const Key = () => (
  <p className="book-key">
    <span>
      <Slipped /> Slipped
    </span>
    <span>
      <Held /> Held
    </span>
  </p>
)

type TopicsProps = {
  times: 'slipped' | 'handled'
  topics: Topic[]
  // Where each session's column is.
  columns: Map<string, number>
  picked: string | undefined
  onPick(topicName: string): void
}

// Once isn't a pattern, so what has happened again comes first and the rest is kept apart.
export function Topics({ times, topics, columns, picked, onPick }: TopicsProps) {
  const again = topics.filter((topic) => topic[times] > 1)
  const once = topics.filter((topic) => topic[times] === 1)
  const verb = times === 'slipped' ? 'slipped' : 'held'
  const rows = (some: Topic[]) => (
    <div className="list">
      {some.map((topic) => (
        <PickRow key={topic.name} name="topic" checked={topic.name === picked} onPick={() => onPick(topic.name)}>
          <span className="book-name">
            <b>{topic.name}</b>
            <small>{tally(topic)}</small>
          </span>
          {topic.moments.map(({ sessionId, outcome }) => (
            <span key={sessionId} className="cell" style={{ gridColumn: columns.get(sessionId) }}>
              {outcome === 'slipped' ? <Slipped /> : <Held />}
            </span>
          ))}
        </PickRow>
      ))}
    </div>
  )
  if (again.length === 0) {
    return (
      <>
        <p className="book-note">
          Nothing has {verb} twice yet. {once.length === 1 ? 'This' : 'These'} {verb} once, and once isn't a pattern.
        </p>
        {rows(once)}
      </>
    )
  }
  return (
    <>
      {rows(again)}
      {once.length > 0 && (
        <details>
          <summary>
            {once.length} more {verb} once
          </summary>
          {rows(once)}
        </details>
      )}
    </>
  )
}

const heldSince = ({ moments }: Topic) => moments.findIndex(({ outcome }) => outcome === 'slipped')

function tally(topic: Topic) {
  const { kind, improving, slipped, handled, moments } = topic
  const often = improving ? `held the last ${heldSince(topic)}` : `${slipped > 0 ? 'slipped' : 'held'} ${slipped || handled} of ${moments.length}`
  return `${kind === 'concept' ? 'Concept' : 'Habit'}, ${often}`
}

function inWords(topic: Topic): string {
  const { improving, slipped, moments } = topic
  if (moments.length === 1) return `It ${slipped ? 'slipped' : 'held'} in the one session where it came up.`
  const every = moments.length === 2 ? 'both' : `all ${moments.length}`
  if (slipped === 0) return `It held in ${every} sessions where it came up.`
  const since = improving ? `, and held the last ${heldSince(topic)} times` : ''
  return `It slipped in ${slipped === moments.length ? every : `${slipped} of the ${moments.length}`} sessions where it came up${since}.`
}

export function Moments({ topic, onOpen, children }: { topic: Topic; onOpen(sessionId: string): void; children?: ReactNode }) {
  return (
    // A new one starts at its top.
    <div className="side-scroll moments" key={topic.name}>
      <h2>{topic.name}</h2>
      <p>{inWords(topic)}</p>
      {children}
      <ol>
        {topic.moments.map(({ sessionId, packTitle, date, outcome, what, evidence }) => (
          <li key={sessionId}>
            <h3>
              {outcome === 'slipped' ? <Slipped /> : <Held />}
              <span>
                {outcome === 'slipped' ? 'Slipped' : 'Held'}, {longDay(date)},{' '}
                <button className="txt" onClick={() => onOpen(sessionId)}>
                  {packTitle}
                </button>
              </span>
            </h3>
            <p>{what}</p>
            {evidence
              .toSorted((a, b) => a.at - b.at)
              .map(({ at, kind, quote, assistant }, i) => (
                <Quote key={i} at={at} code={kind !== 'words'} assistant={assistant}>
                  {quote}
                </Quote>
              ))}
          </li>
        ))}
      </ol>
    </div>
  )
}
