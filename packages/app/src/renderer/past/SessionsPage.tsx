import type { Report } from '@hotseat/core'
import { useEffect, useRef, useState } from 'react'
import type { PastSession } from '../../shared/api.ts'
import { TYPES } from '../Home.tsx'
import { Floor, MyChair, Nav, Nothing, PickRow, Slab, Split, Title } from '../look/index.ts'
import { Problems, messageOf } from '../parts.tsx'
import { ScoreChart } from '../report/index.ts'
import { dayOf, lengthOf } from '../report/when.ts'
import { DayPage, DayPreview, nameOfDay, whereItIs } from '../onsite/index.ts'
import { ReportPage } from '../ReportPage.tsx'
import type { Opened } from '../start/index.ts'
import { useToday } from '../useToday.ts'
import './sessions.css'

type Props = { onStart(): void; onMake(about: string): void; onOpened(opened: Opened): void }

export function SessionsPage({ onStart, onMake, onOpened }: Props) {
  const { sessions, problem, setProblem, load } = useSessions()
  const [pickedId, setPickedId] = useState<string | null>(null)
  const [reading, setReading] = useState<string | null>(null)
  const slab = useRef<HTMLDivElement>(null)

  function back() {
    setReading(null)
    load()
  }
  // Coming back is to the same place, focus included.
  const wasReading = useRef(false)
  useEffect(() => {
    if (!reading && wasReading.current) slab.current?.querySelector('button')?.focus({ preventScroll: true })
    wasReading.current = reading !== null
  }, [reading])

  if (!sessions) return <Split nav={<Nav at="progress" />} side={null} children={problem && <Problems list={[problem]} />} />
  const picked = sessions.find(({ id }) => id === pickedId) ?? sessions[0]

  return (
    <>
      {reading &&
        (picked?.onsite ? (
          <DayPage id={reading} onBack={back} onMake={onMake} onOpened={onOpened} />
        ) : (
          <ReportPage sessionId={reading} onBack={back} onMake={onMake} />
        ))}
      {/* Kept while a report is open, so that the list is still where it was. */}
      <div className="sessions" hidden={reading !== null}>
        <Split
          nav={<Nav at="progress" />}
          side={
            picked ? (
              <>
                {picked.onsite ? (
                  <DayPreview session={picked} card={picked.onsite} onProblem={setProblem} />
                ) : (
                  <Preview session={picked} onProblem={setProblem} />
                )}
                <div ref={slab}>
                  <Action session={picked} onRead={() => setReading(picked.id)} />
                </div>
              </>
            ) : (
              <>
                <Floor>
                  <MyChair />
                </Floor>
                <Slab title="Pick an interview" onClick={onStart} />
              </>
            )
          }
        >
          <Title>Past sessions</Title>
          {problem && (
            <div className="pad">
              <Problems list={[problem]} />
            </div>
          )}
          {sessions.length === 0 && (
            <Nothing title="None yet">
              <p>Each interview is kept here with its score and report.</p>
            </Nothing>
          )}
          {sessions.length > 0 && (
            <div className="list">
              {sessions.map((session) => (
                <PickRow key={session.id} name="session" checked={session === picked} onPick={() => setPickedId(session.id)}>
                  <b className="sessions-score">{session.score === null ? '' : session.score.toFixed(1)}</b>
                  <div>
                    <h3>{session.packTitle ?? kindOf(session)}</h3>
                    {session.score === null && <small>{session.graded ? 'No score' : session.grading ? 'Being graded' : session.onsite?.open ? whereItIs(session.onsite) : 'Not graded'}</small>}
                  </div>
                  <span>{startOf(session.date)}</span>
                </PickRow>
              ))}
            </div>
          )}
        </Split>
      </div>
    </>
  )
}

function Action({ session, onRead }: { session: PastSession; onRead(): void }) {
  if (session.onsite?.open) return <Slab title="Pick it up" note="It goes on until the end of the day." onClick={onRead} />
  if (session.graded) return <Slab title={session.onsite ? 'Read the scorecard' : 'Read the report'} onClick={onRead} />
  if (session.grading) return <Slab is="busy" title="Being graded" note="The report shows up here when it's done." />
  return <Slab title="Grade it" note="That takes a minute or two." onClick={onRead} />
}

function Preview({ session, onProblem }: { session: PastSession; onProblem(problem: string): void }) {
  const report = useGraded(session, onProblem)
  const openFolder = () => window.hotseat.showFolder(session.id).catch((error) => onProblem(messageOf(error)))
  return (
    <>
      <div className="side-top">
        <h2>{session.packTitle ?? kindOf(session)}</h2>
        {report && (
          <p>
            {dayOf(report.date, report.personaName)}. {lengthOf(report)}
          </p>
        )}
        {!session.graded && <p>{dayOf(session.date)}. What it was called shows in the report.</p>}
        <div>
          <button className="txt" onClick={openFolder}>
            Open folder
          </button>
        </div>
      </div>
      <div className="chart-room">
        <ScoreChart areas={report?.areas ?? []} />
      </div>
    </>
  )
}

// Only ever for one that is graded, since asking for any other would start grading it.
function useGraded({ id, graded }: PastSession, onProblem: (problem: string) => void) {
  const [found, setFound] = useState<{ id: string; report: Report } | null>(null)
  useEffect(() => {
    if (!graded) return
    let over = false
    window.hotseat.report(id).then(
      (report) => over || setFound({ id, report }),
      (error) => over || onProblem(messageOf(error)),
    )
    return () => void (over = true)
  }, [id, graded])
  return found?.id === id ? found.report : null
}

function useSessions() {
  const [sessions, setSessions] = useState<PastSession[] | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const load = () => void window.hotseat.pastSessions().then(setSessions, (error) => setProblem(messageOf(error)))
  useEffect(load, [useToday()])
  // The one about the sessions comes first, and without that folder some of them are missing here.
  useEffect(() => void window.hotseat.troubles().then(([first]) => first && setProblem(first)), [])

  const grading = sessions?.some((session) => session.grading) ?? false
  useEffect(() => {
    if (!grading) return
    const timer = setInterval(load, 3000)
    return () => clearInterval(timer)
  }, [grading])

  return { sessions, problem, setProblem, load }
}

const kindOf = ({ type, onsite }: PastSession) => (onsite ? nameOfDay(onsite) : type ? TYPES[type] : 'Interview')

const startOf = (date: string) =>
  new Date(date).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
