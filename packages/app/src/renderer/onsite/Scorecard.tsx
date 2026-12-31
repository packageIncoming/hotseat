import type { Finding, Scorecard } from '@hotseat/core'
import { useEffect, useRef, useState } from 'react'
import type { PastSession } from '../../shared/api.ts'
import type { OnsiteCard } from '../../shared/onsite.ts'
import { Nav, NotRun, Slab, Split, Title } from '../look/index.ts'
import { Problems, messageOf } from '../parts.tsx'
import { ScoreChart } from '../report/index.ts'
import { Quotes } from '../report/ReportView.tsx'
import { dayOf } from '../report/when.ts'
import { ReportPage } from '../ReportPage.tsx'
import { nameOfDay, whereItIs } from './words.ts'
import './onsite.css'

type Props = { card: OnsiteCard; onBack(): void; onMake(about: string): void }

export function ScorecardPage({ card, onBack, onMake }: Props) {
  const { scorecard, problem, busy, load } = useScorecard(card.id)
  const [reading, setReading] = useState<string | null>(null)
  const from = useRef<HTMLElement | null>(null)
  // Coming back is to the round that was open.
  useEffect(() => {
    if (!reading) from.current?.focus()
  }, [reading])

  const open = (sessionId: string) => (
    <button
      className="btn"
      onClick={({ currentTarget }) => {
        from.current = currentTarget
        setReading(sessionId)
      }}
    >
      Its report
    </button>
  )
  return (
    <>
      {reading && <ReportPage sessionId={reading} onBack={() => setReading(null)} onMake={onMake} />}
      <div className="onsite-card" hidden={reading !== null}>
        <Split wide nav={<Nav at="progress" />} side={<Side scorecard={scorecard} problem={problem} onAgain={() => load()} onMake={onMake} />}>
          <Title
            right={
              <button className="btn" onClick={onBack}>
                Back
              </button>
            }
          >
            {scorecard ? 'Your day' : problem ? 'Not graded' : 'Being graded'}
          </Title>
          {scorecard && <Whole card={card} scorecard={scorecard} open={open} problem={problem} busy={busy} onAgain={() => load(true)} />}
          {!scorecard && (
            <div className="report-top">
              {problem ? (
                <Problems list={[problem]} />
              ) : (
                <p className="lead">Each round is graded by itself, and then the day is read as a whole. You can leave, and find it under Past sessions later.</p>
              )}
            </div>
          )}
          {problem && !scorecard && (
            <ol className="list onsite-day">
              {card.rounds.map(
                ({ kind, sessionId }, i) =>
                  sessionId && (
                    <li key={i} className="list-row">
                      <b>{i + 1}</b>
                      <h3>{kind}</h3>
                      {open(sessionId)}
                    </li>
                  ),
              )}
            </ol>
          )}
        </Split>
      </div>
    </>
  )
}

function Side({ scorecard, problem, onAgain, onMake }: { scorecard: Scorecard | null; problem: string | null; onAgain(): void; onMake(about: string): void }) {
  return (
    <>
      <div className="chart-room">
        <ScoreChart areas={scorecard ? slicesOf(scorecard) : []} />
      </div>
      {scorecard ? (
        <div className="the-fix">
          <Slab title="The one thing to fix" note={scorecard.fix}>
            <button className="btn" onClick={() => onMake(`The one thing to fix from my last onsite: ${scorecard.fix}`)}>
              Make an interview for this
            </button>
          </Slab>
        </div>
      ) : problem ? (
        <Slab title="Try again" note="What is graded already stays as it is." onClick={onAgain} />
      ) : (
        <Slab is="busy" title="Reading the whole day" note="That takes a few minutes. Everything you said and wrote is already saved." />
      )}
    </>
  )
}

const slicesOf = ({ rounds }: Scorecard) => rounds.map(({ round, kind, score }) => ({ id: String(round), name: `${round}. ${kind}`, score }))

type WholeProps = { card: OnsiteCard; scorecard: Scorecard; open(sessionId: string): React.ReactNode; problem: string | null; busy: boolean; onAgain(): void }

function Whole({ card, scorecard, open, problem, busy, onAgain }: WholeProps) {
  const { rounds, missing = [], repeated, later } = scorecard
  const did = rounds.length + missing.length
  const left = card.rounds.length - did
  const scored = rounds.filter(({ score }) => score !== null).length
  return (
    <>
      <div className="report-top">
        <p className="lead">
          {dayOf(scorecard.date)}. {did} {did === 1 ? 'round' : 'rounds'}
          {left > 0 ? ` of the ${card.rounds.length} you planned.` : '.'}
        </p>
        {scorecard.score === null ? (
          <p className="lead">
            <b>No score.</b> Too little of any round could be judged.
          </p>
        ) : (
          <p className="report-score">
            <b>{scorecard.score.toFixed(1)}</b>
            <span>out of 10</span>
          </p>
        )}
        {scored > 0 && (
          <p className="muted">
            {scored === 1
              ? `The score of the one round ${did === 1 ? 'you did' : 'that has one'}.`
              : `The average of the ${scored < did ? 'rounds that have a score' : left > 0 ? 'rounds you did' : 'rounds'}. A longer round counts for more, by the minutes that were planned for it.`}
          </p>
        )}
        {!scorecard.scale && (
          <p className="muted">
            This is from before December 31, 2026, when grading was less strict. The scores count the levels as they would now, so they aren't the
            ones you saw then.
          </p>
        )}
      </div>
      <section className="report-part">
        <h2>Round by round</h2>
        {rounds.map(({ round, sessionId, kind, minutes, packTitle, personaName, score, line }) => (
          <div key={round} className="report-row">
            <div className="report-mark">
              <strong>{score === null ? 'No score' : score.toFixed(1)}</strong>
              <span>{kind}</span>
              <span>{minutes} min</span>
            </div>
            <div className="onsite-round">
              <h4>
                {packTitle}, with {personaName}
              </h4>
              <p>{line}</p>
              {open(sessionId)}
            </div>
          </div>
        ))}
        {missing.map(({ round, kind, minutes, why }) => (
          <div key={round} className="report-row">
            <div className="report-mark">
              <strong>
                <NotRun />
              </strong>
              <span>{kind}</span>
              <span>{minutes} min</span>
            </div>
            <div className="onsite-round">
              <h4>Round {round} isn't graded yet, so the score leaves it out</h4>
              <Problems list={[problem ?? why]} />
              <button className="btn" disabled={busy} onClick={onAgain}>
                {busy ? 'Grading it' : 'Try again'}
              </button>
            </div>
          </div>
        ))}
      </section>
      {rounds.length > 1 && (
        <section className="report-part">
          <h2>What kept coming up</h2>
          {repeated.length === 0 && <p>Nothing showed up in more than one round.</p>}
          {repeated.map((finding, i) => (
            <div key={i} className="report-row">
              <div className="report-mark">
                <b>{roundsIn(finding)}</b>
              </div>
              <Found finding={finding} />
            </div>
          ))}
        </section>
      )}
      {later && (
        <section className="report-part">
          <h2>How you held up</h2>
          <div className="report-row">
            <div className="report-mark">
              <b>Later rounds next to earlier ones</b>
            </div>
            <Found finding={later} />
          </div>
        </section>
      )}
    </>
  )
}

const roundsIn = ({ rounds }: Finding) => `Rounds ${rounds.slice(0, -1).join(', ')} and ${rounds.at(-1)}`

function Found({ finding: { what, evidence } }: { finding: Finding }) {
  return (
    <div>
      <p className="onsite-what">{what}</p>
      {[...new Set(evidence.map(({ round }) => round))].map((round) => (
        <div key={round} className="onsite-quotes">
          <h4>Round {round}</h4>
          <Quotes list={evidence.filter((one) => one.round === round)} />
        </div>
      ))}
    </div>
  )
}

function useScorecard(id: string) {
  const [scorecard, setScorecard] = useState<Scorecard | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  function load(again = false) {
    setProblem(null)
    setBusy(true)
    window.hotseat.onsite.scorecard(id, again).then(setScorecard, (error) => setProblem(messageOf(error))).finally(() => setBusy(false))
  }
  useEffect(() => load(), [id])
  return { scorecard, problem, busy, load }
}

// In the list of past sessions, for the one that is picked.
export function DayPreview({ session, card, onProblem }: { session: PastSession; card: OnsiteCard; onProblem(problem: string): void }) {
  const [found, setFound] = useState<Scorecard | null>(null)
  useEffect(() => {
    // Asking for one that isn't there yet would make it.
    if (!session.graded) return setFound(null)
    let over = false
    window.hotseat.onsite.scorecard(session.id).then(
      (scorecard) => over || setFound(scorecard),
      (error) => over || onProblem(messageOf(error)),
    )
    return () => void (over = true)
  }, [session.id, session.graded])
  return (
    <>
      <div className="side-top">
        <h2>{nameOfDay(card)}</h2>
        <p>
          {dayOf(card.date)}. {card.open ? `${whereItIs(card)}. How it went so far comes after the last one.` : card.rounds.map(({ kind }) => kind).join(', ')}
        </p>
        <div>
          <button className="txt" onClick={() => window.hotseat.showFolder(session.id).catch((error) => onProblem(messageOf(error)))}>
            Open folder
          </button>
        </div>
      </div>
      <div className="chart-room">
        <ScoreChart areas={found ? slicesOf(found) : []} />
      </div>
    </>
  )
}
