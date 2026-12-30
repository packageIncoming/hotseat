import type { Evidence, Report } from '@hotseat/core'
import { ScoreChart } from './ScoreChart.tsx'
import './report.css'

type Stage = Report['stages'][number]
type Tone = 'good' | 'warn' | 'bad' | 'off'

const ENDED = { finished: 'every stage done', time: 'time ran out', stopped: 'you stopped it' }
const LEVEL: Record<string, Tone> = { miss: 'bad', thin: 'warn', solid: 'good', strong: 'good' }
const MOVED: Record<string, { tone: Tone; text: string }> = {
  passed: { tone: 'good', text: 'Hidden tests passed' },
  broken: { tone: 'bad', text: 'Moved on with hidden tests failing' },
  untested: { tone: 'off', text: 'No hidden tests ran' },
}
const CASE: Record<string, Tone> = { pass: 'good', fail: 'bad', skipped: 'off' }
const OUTCOME = {
  caught: { tone: 'good', text: 'You caught it' },
  told: { tone: 'warn', text: 'You had to be told' },
  'never knew': { tone: 'bad', text: 'You never knew' },
} as const

export function ReportView({ report }: { report: Report }) {
  const { areas, stages, bugs, neverAsked } = report
  return (
    <article className="report">
      <header className="report-top">
        <div>
          <h2>{report.packTitle}</h2>
          <p className="report-meta">
            {new Date(report.date).toLocaleDateString(undefined, { dateStyle: 'long' })}, {report.styleName},{' '}
            {report.minutes < 1 ? 'under a minute' : `${Math.round(report.minutes)} minutes`}, {ENDED[report.why]}
          </p>
          <p className="report-score">
            <strong>{report.score.toFixed(1)}</strong> out of 10
          </p>
          <p>{report.summary}</p>
        </div>
        <ScoreChart areas={areas} />
      </header>

      <section>
        <h3>Areas</h3>
        {areas.map((area) => (
          <div className="report-row" key={area.id}>
            <div>
              <h4>{area.name}</h4>
              <Mark tone={LEVEL[area.level]!}>
                {area.level}, {area.score.toFixed(1)}
              </Mark>
            </div>
            <div>
              <p>{area.why}</p>
              <Quotes list={area.evidence} />
              {area.evidence.length === 0 && area.level !== 'miss' && <p className="report-note">Nothing you said or wrote was quoted for this.</p>}
            </div>
          </div>
        ))}
      </section>

      <section>
        <h3>Stages</h3>
        {stages.map((stage) => (
          <div className="report-row" key={stage.startedAt + stage.title}>
            <div>
              <h4>{stage.title}</h4>
              <p className="report-note">
                {clock(stage.startedAt)} {stage.doneAt === null ? 'on' : `to ${clock(stage.doneAt)}`}
              </p>
            </div>
            <StageResult stage={stage} />
          </div>
        ))}
      </section>

      {bugs.length > 0 && (
        <section>
          <h3>Bugs</h3>
          {bugs.map((bug, i) => (
            <div className="report-row" key={i}>
              <div>
                <h4>{clock(bug.at)}</h4>
                <Mark tone={OUTCOME[bug.outcome].tone}>{OUTCOME[bug.outcome].text}</Mark>
              </div>
              <div>
                <p>{bug.what}</p>
                <Quotes list={bug.evidence} />
              </div>
            </div>
          ))}
        </section>
      )}

      {neverAsked.length > 0 && (
        <section>
          <h3>What you should have asked</h3>
          {neverAsked.map((question, i) => (
            <div className="report-row" key={i}>
              <div>
                <h4>{question.about}</h4>
                <p className="report-note">{question.stage}</p>
              </div>
              <p>{question.answer}</p>
            </div>
          ))}
        </section>
      )}

      <section>
        <h3>The one fix</h3>
        <p className="report-fix">{report.fix}</p>
      </section>
    </article>
  )
}

function StageResult({ stage: { doneAt, moved, tests } }: { stage: Stage }) {
  const how = doneAt === null ? { tone: 'off' as const, text: 'Not finished' } : MOVED[moved ?? 'untested']!
  return (
    <div>
      <Mark tone={how.tone}>{how.text}</Mark>
      {tests && !tests.built && (
        <>
          <p>The code did not build, so no hidden test ran.</p>
          <pre>{tests.buildOutput}</pre>
        </>
      )}
      {tests?.built && (
        <ul className="report-cases">
          {tests.cases.map((c) => (
            <li key={c.name}>
              <Mark tone={CASE[c.status]!}>{c.status}</Mark>
              <div>
                {c.try}
                {c.status !== 'pass' && c.detail && <pre>{c.detail}</pre>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Mark({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return <p className={`report-mark ${tone}`}>{children}</p>
}

function Quotes({ list }: { list: Evidence[] }) {
  return list.map((e, i) => (
    <figure className="report-quote" key={i}>
      <figcaption>{clock(e.at)}</figcaption>
      {e.kind === 'code' ? <pre>{e.quote}</pre> : <blockquote>{e.quote}</blockquote>}
    </figure>
  ))
}

const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`
