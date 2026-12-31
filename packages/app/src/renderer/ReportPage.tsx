import type { Report } from '@hotseat/core'
import { useEffect, useRef, useState } from 'react'
import { ProblemLine } from './leetcode/index.ts'
import { Chair, clock, Nav, Slab, Split, Title } from './look/index.ts'
import { Problems, messageOf } from './parts.tsx'
import { useRecording, WholeRecording } from './recording/index.ts'
import { RematchPart } from './rematch/index.ts'
import { Heard, ReportView, ScoreChart } from './report/index.ts'
import { dayOf, lengthOf } from './report/when.ts'

type Props = {
  sessionId: string
  // Left out when there is nothing to go back to, as after an interview.
  onBack?(): void
  // Opens the pack maker with this as the description.
  onMake(about: string): void
}

// A report that is already there comes at once, and shouldn't be announced as being graded.
const SOON_MS = 400

export function ReportPage({ sessionId, onBack, onMake }: Props) {
  const { report, waited, startedAt, problem, load } = useReport(sessionId)
  const recording = useRecording(sessionId, report !== null)
  const [failure, setFailure] = useState<string | null>(null)
  const tools = (
    <div className="buttons report-tools">
      {onBack && (
        <button className="btn" onClick={onBack}>
          Back
        </button>
      )}
      <button className="btn" onClick={() => window.hotseat.showFolder(sessionId).catch((error) => setFailure(messageOf(error)))}>
        Open folder
      </button>
    </div>
  )
  const nav = <Nav at="progress" />
  const failed = failure && (
    <div className="pad">
      <Problems list={[failure]} />
    </div>
  )

  if (report) {
    return (
      <Split
        wide
        nav={nav}
        side={
          <>
            <div className="chart-room">
              <ScoreChart areas={report.areas} />
            </div>
            <div className="the-fix">
              <Slab title="The one thing to fix" note={report.fix}>
                <button className="btn" onClick={() => onMake(`The one thing to fix from my last report: ${report.fix}`)}>
                  Make an interview for this
                </button>
              </Slab>
            </div>
          </>
        }
      >
        {/* Nobody has been told the names until now, so whoever waited for it hears them first. */}
        <Title right={tools}>{waited ? `This was ${report.packTitle}, with ${report.personaName}` : report.packTitle}</Title>
        {failed}
        <Top report={report} named={waited} />
        <ProblemLine sessionId={sessionId} />
        <Heard value={recording}>
          <ReportView report={report}>
            <RematchPart sessionId={sessionId} />
          </ReportView>
        </Heard>
        {recording && <WholeRecording recording={recording} report={report} />}
      </Split>
    )
  }

  if (problem) {
    return (
      <Split wide nav={nav} side={<Side slab={<Slab title="Try again" note="Grading takes a minute or two." onClick={load} />} />}>
        <Title right={tools}>Not graded</Title>
        {failed}
        <div className="report-top">
          <Problems list={[problem]} />
          <p>The interview itself is saved. You can also grade it later, from the list of past sessions.</p>
        </div>
      </Split>
    )
  }

  if (!waited) return <Split wide nav={nav} side={<Side />} children={null} />

  return (
    <Split wide nav={nav} side={<Side slab={<Elapsed since={startedAt} />} />}>
      <Title right={tools}>Being graded</Title>
      {failed}
      <div className="report-top">
        <p className="lead">
          Everything you said and wrote is read back, and each score has to be backed with your own words. That takes a minute
          or two.
        </p>
        <p className="lead">You can leave, and read the report under Past sessions later. It starts with what this interview was called.</p>
      </div>
    </Split>
  )
}

function Top({ report, named }: { report: Report; named: boolean }) {
  const chair = useChair(report.personaName)
  const counted = report.areas.filter(({ level }) => level).length
  return (
    <div className="report-top">
      <p className="report-who lead">
        {chair && <Chair persona={chair} />}
        <span>
          {dayOf(report.date, named ? undefined : report.personaName)}. {lengthOf(report)}
        </span>
      </p>
      {report.score === null ? (
        <p className="lead">
          <b>No score.</b> Too little of it could be judged.
        </p>
      ) : (
        <p className="report-score">
          <b>{report.score.toFixed(1)}</b>
          <span>out of 10</span>
        </p>
      )}
      {report.score !== null && counted < report.areas.length && (
        <p className="muted">
          From {counted} of {report.areas.length} areas. The rest never came up, and that wasn't because of you.
        </p>
      )}
      {!report.scale && (
        <p className="muted">
          This is from before December 31, 2026, when grading was less strict. The score counts the levels as it would now, so it isn't the one you
          saw then, and a new report would probably be harder on you.
        </p>
      )}
      <p className="lead">{report.summary}</p>
    </div>
  )
}

const Side = ({ slab }: { slab?: React.ReactNode }) => (
  <>
    <div className="chart-room">
      <ScoreChart areas={[]} />
    </div>
    {slab}
  </>
)

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [])
  return <Slab is="busy" counts title={`${clock(Math.max(0, now - since) / 1000)} so far`} note="What you said and wrote is already saved." />
}

// When each one that is being graded was first asked for, since people leave and come back.
const askedAt = new Map<string, number>()

function useReport(sessionId: string) {
  const [report, setReport] = useState<Report | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [waited, setWaited] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  function load() {
    setProblem(null)
    if (!askedAt.has(sessionId)) askedAt.set(sessionId, Date.now())
    timer.current = setTimeout(() => setWaited(true), SOON_MS)
    window.hotseat
      .report(sessionId)
      .then(setReport, (error) => setProblem(messageOf(error)))
      .finally(() => {
        clearTimeout(timer.current)
        askedAt.delete(sessionId)
      })
  }
  useEffect(() => {
    load()
    return () => clearTimeout(timer.current)
  }, [sessionId])

  return { report, waited, startedAt: askedAt.get(sessionId) ?? Date.now(), problem, load }
}

// The report has the interviewer's name, and their chair goes by their id. Null when they're gone.
function useChair(personaName: string) {
  const [id, setId] = useState<string | null>(null)
  useEffect(() => {
    window.hotseat.personas().then(
      (personas) => setId(personas.find(({ name }) => name === personaName)?.id ?? null),
      () => {},
    )
  }, [personaName])
  return id
}
