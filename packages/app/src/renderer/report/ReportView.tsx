import type { Evidence, Report } from '@hotseat/core'
import { createContext, Fragment, useContext, type CSSProperties, type ReactNode } from 'react'
import { BoardQuote, Boards, BoardThen, LastBoard } from '../board/index.ts'
import { clock, Disc, NotRun, Quote, type Tone } from '../look/index.ts'
import type { Recording } from '../recording/index.ts'
import './report.css'

type Stage = Report['stages'][number]
type Case = NonNullable<Stage['tests']>['cases'][number]

const LEVELS = {
  miss: { full: 0, word: 'Miss' },
  thin: { full: 0.25, word: 'Thin' },
  solid: { full: 0.5, word: 'Solid' },
  strong: { full: 1, word: 'Strong' },
}
const OUTCOMES: Record<Report['bugs'][number]['outcome'], { full: number; tone: Tone; word: string }> = {
  caught: { full: 1, tone: 'good', word: 'You caught it' },
  told: { full: 0.5, tone: 'warn', word: 'You were told' },
  'never knew': { full: 0, tone: 'bad', word: 'You never knew' },
}
const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']

// Everything under the score. The chart and the one thing to fix are next to it, in the page.
// `children` go after the bugs.
export function ReportView({ report, children }: { report: Report; children?: ReactNode }) {
  const { areas, stages, bugs, code = [], neverAsked, why, written } = report
  const judged = areas.filter(({ level }) => level)
  const leftOut = areas.filter(({ level }) => !level)
  const allWeight = judged.reduce((sum, area) => sum + area.weight, 0)
  // A round that is only talk has no hidden tests to say anything about.
  const tested = stages.some((stage) => stage.tests)
  return (
    <Boards value={report.boards ?? []}>
      <LastBoard />
      <section className="report-part">
        <h2>Area by area</h2>
        {written && <p>{written}</p>}
        {judged.map((area) => (
          <Row
            key={area.id}
            mark={
              <>
                <strong>{area.score!.toFixed(1)}</strong>
                <span>
                  <Disc full={LEVELS[area.level!].full} />
                  {LEVELS[area.level!].word}
                </span>
                {report.score !== null && <span>{Math.round((100 * area.weight) / allWeight)}% of the score</span>}
              </>
            }
          >
            <h4>{area.name}</h4>
            <p>{area.why}</p>
            <Quotes list={area.evidence} />
          </Row>
        ))}
        {/* The same thing often kept several from coming up. */}
        {[...new Set(leftOut.map(({ why }) => why))].map((reason) => (
          <Row
            key={reason}
            mark={
              <span>
                <NotRun />
                Not in the score
              </span>
            }
          >
            <h4>{leftOut.filter((area) => area.why === reason).map(({ name }) => name).join(', ')}</h4>
            <p>{reason}</p>
          </Row>
        ))}
      </section>

      {bugs.length > 0 && (
        <section className="report-part">
          <h2>
            {COUNT[bugs.length] ?? bugs.length} {bugs.length === 1 ? 'bug' : 'bugs'}
          </h2>
          {bugs.length > 1 && <p>{tally(bugs)}</p>}
          <BugLine bugs={bugs} length={report.minutes * 60_000} />
          {bugs.map((bug, i) => (
            <Row
              key={i}
              mark={
                <>
                  <strong className="when">{at(bug.at)}</strong>
                  <span>
                    <Disc {...OUTCOMES[bug.outcome]} />
                    {OUTCOMES[bug.outcome].word}
                  </span>
                </>
              }
            >
              <p className="bug-what">{bug.what}</p>
              <Quotes list={bug.evidence} />
            </Row>
          ))}
        </section>
      )}

      {code.length > 0 && (
        <section className="report-part">
          <h2>Your code</h2>
          {code.map((one) => (
            <Row
              key={one.at}
              mark={
                <>
                  <strong className="when">{at(one.at)}</strong>
                  <span>{one.first === one.last ? `Line ${one.first}` : `Lines ${one.first} to ${one.last}`}</span>
                </>
              }
            >
              <h4 className="report-file">
                <code>{one.path}</code>
              </h4>
              <p>
                <b>You said:</b> {one.said}
              </p>
              <Quotes list={one.evidence} />
              <p>
                <b>It does:</b> {one.does}
              </p>
              {one.differs && (
                <p>
                  <b>Where that doesn't fit:</b> {one.differs} <code>{one.line}</code>
                </p>
              )}
              {one.resume && (
                <p>
                  <b>Your resume:</b> {one.resume}
                </p>
              )}
            </Row>
          ))}
        </section>
      )}

      {children}

      <section className="report-part">
        <h2>How the time went</h2>
        {stages.map((stage) => (
          <Row
            key={stage.startedAt + stage.title}
            mark={
              <span>
                <b>{at(stage.startedAt)}</b> to {stage.doneAt === null ? 'the end' : at(stage.doneAt)}
              </span>
            }
          >
            <h4>{stage.title}</h4>
            <p>{howItEnded(stage, why, tested)}</p>
            <Tests stage={stage} />
          </Row>
        ))}
      </section>

      {neverAsked.length > 0 && (
        <section className="report-part">
          <h2>What you never asked</h2>
          {neverAsked.map((question, i) => (
            <Row key={i} mark={question.stage}>
              <h4>{question.about}</h4>
              <p>{question.answer}</p>
            </Row>
          ))}
        </section>
      )}
    </Boards>
  )
}

const Row = ({ mark, children }: { mark: ReactNode; children: ReactNode }) => (
  <div className="report-row">
    <div className="report-mark">{mark}</div>
    <div>{children}</div>
  </div>
)

function tally(bugs: Report['bugs']) {
  const count = (outcome: string) => bugs.filter((bug) => bug.outcome === outcome).length
  const [caught, told, never] = [count('caught'), count('told'), count('never knew')]
  const parts = [caught && `caught ${caught}`, told && `were told about ${told}`, never && `never knew about ${never}`].filter(Boolean)
  return `You ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]}.`
}

// How close two can be, in percent of the line, before the later one moves up a step.
const APART = 5

// Where in the interview each bug first showed up.
function BugLine({ bugs, length }: { bugs: Report['bugs']; length: number }) {
  const lastIn: number[] = []
  const spots = bugs.map((bug) => {
    const left = Math.min(100, (100 * bug.at) / Math.max(length, bug.at, 1))
    let step = lastIn.findIndex((last) => left - last >= APART)
    if (step < 0) step = lastIn.length
    lastIn[step] = left
    return { bug, left, step }
  })
  return (
    <div className="bug-line" style={{ '--steps': lastIn.length } as CSSProperties} aria-hidden="true">
      <div className="bug-line-rail">
        {spots.map(({ bug, left, step }, i) => (
          <span key={i} style={{ '--left': `${left}%`, '--step': step } as CSSProperties}>
            <Disc {...OUTCOMES[bug.outcome]} />
          </span>
        ))}
      </div>
      <span>0:00</span>
      <span>{at(length)}</span>
    </div>
  )
}

const counted = ({ tests }: Stage) => (tests?.built ? tests.cases.filter((one) => one.status !== 'skipped') : [])

function howItEnded(stage: Stage, why: Report['why'], tested: boolean) {
  const { doneAt, moved, tests } = stage
  const ran = counted(stage)
  const failed = ran.filter((one) => one.status === 'fail').length
  if (doneAt === null) {
    const how = why === 'time' ? 'Not finished in time.' : 'Not finished.'
    if (tests && !tests.built) return `${how} Your last code didn't build, so no hidden test ran.`
    return ran.length > 0 ? `${how} Your last code passes ${ran.length - failed} of ${ran.length} hidden tests.` : how
  }
  if (moved === 'skipped') return 'You skipped the rest of it.'
  if (tests && !tests.built) return "You moved on with code that didn't build."
  if (moved === 'broken') return `You moved on with ${failed === 1 ? 'a hidden test' : 'hidden tests'} failing.`
  if (moved === 'passed') return 'Hidden tests passed.'
  return tested ? 'No hidden tests ran.' : 'You finished it.'
}

function Tests({ stage }: { stage: Stage }) {
  const { tests } = stage
  if (!tests) return null
  if (!tests.built) return <pre>{tests.buildOutput}</pre>
  if (tests.cases.length === 0) return null
  if (tests.cases.some((one) => one.status !== 'pass')) return <Cases list={tests.cases} />
  // Good news is one line, with the details for whoever wants them.
  return (
    <details>
      <summary>
        <span className="discs">
          {tests.cases.map((one) => (
            <Disc key={one.name} full={1} tone="good" />
          ))}
        </span>
        All {tests.cases.length} passed
      </summary>
      <Cases list={tests.cases} />
    </details>
  )
}

const Cases = ({ list }: { list: Case[] }) => (
  <ul className="cases">
    {list.map((one) => (
      <li key={one.name}>
        {one.status === 'skipped' ? <NotRun /> : <Disc full={one.status === 'pass' ? 1 : 0} tone={one.status === 'pass' ? 'good' : 'bad'} />}
        <b>{{ pass: 'Passed', fail: 'Failed', skipped: 'Not run' }[one.status]}</b>
        <div>
          {one.try}
          {one.status === 'fail' && one.detail && <pre>{one.detail}</pre>}
          {one.status === 'skipped' && <p className="muted">It depends on an answer you never got.</p>}
        </div>
      </li>
    ))}
  </ul>
)

// Null where there is nothing to hear.
export const Heard = createContext<Recording | null>(null)

const RUN_UP_S = 1.5
const AFTER_S = 0.5

export function Quotes({ list }: { list: Evidence[] }) {
  const recording = useContext(Heard)
  function playOf({ at, until, quote }: Evidence) {
    if (!recording || recording.broken || until === undefined) return undefined
    const name = `${at} ${quote}`
    const on = recording.playing === name
    return { on, onClick: () => (on ? recording.stop() : recording.play(name, at / 1000 - RUN_UP_S, until / 1000 + AFTER_S)) }
  }
  return list
    .toSorted((a, b) => a.at - b.at)
    .map((one, i) =>
      one.kind === 'board' ? (
        <BoardQuote key={i} evidence={one} />
      ) : (
        <Fragment key={i}>
          <Quote at={one.at} code={one.kind === 'code'} assistant={one.assistant} play={playOf(one)}>
            {one.quote}
          </Quote>
          <BoardThen evidence={one} />
        </Fragment>
      ),
    )
}

const at = (ms: number) => clock(ms / 1000)
