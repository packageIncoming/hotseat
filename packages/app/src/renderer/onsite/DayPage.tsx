import { useEffect, useMemo, useRef, useState } from 'react'
import type { OnsiteCard } from '../../shared/onsite.ts'
import { Chair, clock, Disc, Floor, Length, MyChair, Nav, Split, Title } from '../look/index.ts'
import { Problems, messageOf } from '../parts.tsx'
import { Ask } from '../personas/Ask.tsx'
import { StartSlab, useStart, type Opened } from '../start/index.ts'
import { useToday } from '../useToday.ts'
import { ScorecardPage } from './Scorecard.tsx'
import { comingUp } from './words.ts'
import './onsite.css'

type Props = {
  id: string
  onBack(): void
  // Opens the pack maker with this as the description.
  onMake(about: string): void
  onOpened(opened: Opened): void
}

// An onsite that has begun: the break before the next round, or the scorecard after the last one.
export function DayPage({ id, onBack, onMake, onOpened }: Props) {
  const [card, setCard] = useState<OnsiteCard | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const take = (asked: Promise<OnsiteCard>) => void asked.then(setCard, (error) => setProblem(messageOf(error)))
  const today = useToday()
  useEffect(() => take(window.hotseat.onsite.card(id)), [id, today])

  if (card && !card.open) return <ScorecardPage card={card} onBack={onBack} onMake={onMake} />
  if (card) return <Break card={card} problem={problem} onLonger={() => take(window.hotseat.onsite.longer(id))} onStop={() => take(window.hotseat.onsite.stop(id))} onRefused={() => take(window.hotseat.onsite.card(id))} onOpened={onOpened} />
  return (
    <Split nav={<Nav at="home" />} side={null}>
      <div className="pad">{problem && <Problems list={[problem]} />}</div>
    </Split>
  )
}

// A round starts by itself only in the moment it is due. Whoever comes back later starts it.
const DUE_MS = 3000

type BreakProps = { card: OnsiteCard; problem: string | null; onLonger(): void; onStop(): void; onRefused(): void; onOpened(opened: Opened): void }

function Break({ card, problem, onLonger, onStop, onRefused, onOpened }: BreakProps) {
  const { opening, problems, start, cancel } = useStart(onOpened)
  const [ending, setEnding] = useState(false)
  const now = useNow()
  const { nextAt, rounds } = card
  const at = comingUp(card)
  const { kind, minutes } = rounds[at]!
  // By a clock that nobody can set during the break.
  const endsAt = useMemo(() => (nextAt === null ? null : performance.now() + nextAt - Date.now()), [card])
  const left = endsAt === null ? 0 : Math.max(0, endsAt - now)

  const begin = () => void start(() => window.hotseat.onsite.next(card.id))
  const due = endsAt !== null && now >= endsAt && now < endsAt + DUE_MS
  const tried = useRef<number | null>(null)
  useEffect(() => {
    // Not over the head of someone who is just being asked if they want to stop.
    if (!due || ending || tried.current === nextAt) return
    tried.current = nextAt
    begin()
  }, [due, ending, nextAt])
  // The day can be over by now, when this was left open.
  useEffect(() => {
    if (problems.length > 0) onRefused()
  }, [problems])

  return (
    <Split
      nav={<Nav at="home" />}
      side={
        <>
          <Floor>
            <MyChair />
            <Chair persona={null} />
          </Floor>
          <StartSlab
            title={left > 0 ? 'Start now' : `Start round ${at + 1}`}
            missing={[]}
            expect={left > 0 ? 'It starts by itself when the break is over.' : 'The next interviewer knows nothing about the rounds before.'}
            onStart={begin}
            opening={opening}
            doing="Checking your microphone, your keys and the next interview."
            onCancel={cancel}
            problems={problems}
          />
        </>
      }
    >
      <Title>{left > 0 ? 'Break' : `Round ${at + 1} is next`}</Title>
      <div className="onsite-break">
        {left > 0 && (
          <p className="onsite-left" role="timer">
            <b>{clock(Math.ceil(left / 1000))}</b>
          </p>
        )}
        <p className="lead">
          Round {at + 1} of {rounds.length}: {kind}, {minutes} minutes.
        </p>
        <p>Your microphone is off. How it went so far comes after the last round.</p>
        {problem && <Problems list={[problem]} />}
        <div className="buttons">
          <button className="btn" disabled={opening} onClick={onLonger}>
            {left > 0 ? 'I need 5 more minutes' : 'Take 5 minutes first'}
          </button>
          <button className="txt" disabled={opening} onClick={() => setEnding(true)}>
            End the onsite here
          </button>
        </div>
      </div>
      <ol className="list onsite-day">
        {rounds.map((round, i) => (
          <li key={i} className="list-row">
            <Disc full={round.done ? 1 : 0} />
            <h3>
              Round {i + 1}: {round.kind}
            </h3>
            <Length minutes={round.minutes} />
            <span className="muted">{round.done ? 'Done' : i === at ? 'Next' : ''}</span>
          </li>
        ))}
      </ol>
      {ending && (
        <Ask question="End the onsite here? The rounds you did get their scorecard, and the others can't be done any more." onClose={() => setEnding(false)}>
          <button className="btn main" onClick={onStop}>
            End it
          </button>
          <button className="btn" onClick={() => setEnding(false)}>
            Keep going
          </button>
        </Ask>
      )}
    </Split>
  )
}

function useNow() {
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(performance.now()), 250)
    return () => clearInterval(timer)
  }, [])
  return now
}
