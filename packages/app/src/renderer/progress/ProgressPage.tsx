import type { Progress } from '@hotseat/core'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Floor, MyChair, Nav, Nothing, Slab, Split, Title } from '../look/index.ts'
import { Problems, messageOf } from '../parts.tsx'
import { ReportPage } from '../ReportPage.tsx'
import { Scores } from './Scores.tsx'
import { Key, Moments, Topics } from './Topics.tsx'
import './progress.css'

type Props = { onHome(): void; onSessions(): void; onMake(about: string): void }

export function ProgressPage({ onHome, onSessions, onMake }: Props) {
  const { progress, reading, problem, load } = useProgress()
  const [picked, setPicked] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [opened, setOpened] = useState<string | null>(null)
  const opener = useRef<HTMLElement | null>(null)

  function open(sessionId: string) {
    opener.current = document.activeElement as HTMLElement
    opener.current.blur()
    setOpened(sessionId)
  }
  useEffect(() => {
    if (!opened) opener.current?.focus({ preventScroll: true })
  }, [opened])

  function practise(topicName: string) {
    setFailure(null)
    window.hotseat.practise(topicName).then(onMake, (error) => setFailure(messageOf(error)))
  }

  const { sessions = [], weak = [], strong = [], unread = [] } = progress ?? {}
  const first = weak[0] ?? strong[0]
  // Kept by name, so that it stays the same one while more reports are read.
  if (picked === null && first) setPicked(first.name)
  const topic = [...weak, ...strong].find(({ name }) => name === picked) ?? first
  const reports = unread.length === 1 ? 'one report' : `${unread.length} reports`

  let side: ReactNode
  if (!progress) {
    side = problem && <Slab title="Try again" onClick={load} />
  } else if (topic) {
    side = (
      <>
        <Moments topic={topic} onOpen={open} />
        {failure && (
          <div className="side-problem">
            <Problems list={[failure]} />
          </div>
        )}
        {weak.includes(topic) ? (
          <Slab title="Practice this" note="Makes a new interview about it. You can change the details first." onClick={() => practise(topic.name)} />
        ) : (
          <Slab is="wait" title="Nothing to practice here" note="Pick something that slips to get an interview about it." />
        )}
      </>
    )
  } else if (unread.length > 0) {
    side = (
      <>
        <Floor>
          <MyChair />
        </Floor>
        {reading ? (
          <Slab is="busy" title={`Reading ${reports}`} note="For what slipped and what held. It happens once for each interview, and you can leave this page." />
        ) : (
          <Slab title="Try again" note={`Reads ${reports} for what slipped and what held.`} onClick={load} />
        )}
      </>
    )
  } else {
    side = (
      <>
        <Floor>
          <MyChair />
        </Floor>
        <Slab title="Pick an interview" note="Its score and what it shows are added here once it is graded." onClick={onHome} />
      </>
    )
  }

  return (
    <>
      {opened && <ReportPage sessionId={opened} onBack={() => setOpened(null)} onMake={onMake} />}
      {/* Kept while a report is open, so that coming back is to the same place. */}
      <div hidden={opened !== null}>
        <Split nav={<Nav at="progress" />} side={side}>
          <Title right={topic && <Key />}>Progress</Title>
          {problem && unread.length === 0 && (
            <div className="pad">
              <Problems list={[problem]} />
            </div>
          )}
          {progress && sessions.length === 0 && (
            <Nothing title="Nothing here until your first interview is graded">
              <p>Then you see the score of every interview, what keeps slipping, with what you said or wrote each time, and what holds up.</p>
              <p>Anything that slips can be made into a new interview.</p>
            </Nothing>
          )}
          {sessions.length > 0 && (
            <Book count={sessions.length}>
              <Scores sessions={sessions} onOpen={open} />
              {(weak.length > 0 || unread.length === 0) && <h2>What keeps slipping</h2>}
              {unread.length > 0 && topic && reading && (
                <p className="book-note" role="status">
                  Reading {unread.length === 1 ? 'one more report' : `${unread.length} more reports`}. What each one shows is added here as it is read.
                </p>
              )}
              {unread.length > 0 && !reading && (
                <div className="book-note">
                  <Problems list={[`${unread.length === 1 ? "One report hasn't" : `${unread.length} reports haven't`} been read for what slipped. ${problem ?? ''}`]} />
                  {topic && (
                    <button className="btn" onClick={load}>
                      Try again
                    </button>
                  )}
                </div>
              )}
              {weak.length === 0 && unread.length === 0 && <p className="book-note">Nothing so far.</p>}
              {weak.length > 0 && <Topics times="slipped" topics={weak} columns={columnsOf(sessions)} picked={topic?.name} onPick={setPicked} />}
              {strong.length > 0 && <h2>What's holding up</h2>}
              {strong.length > 0 && <Topics times="handled" topics={strong} columns={columnsOf(sessions)} picked={topic?.name} onPick={setPicked} />}
            </Book>
          )}
          {sessions.length > 0 && (
            <div className="pad all-sessions">
              <button className="txt" onClick={onSessions}>
                See all past sessions
              </button>
            </div>
          )}
        </Split>
      </div>
    </>
  )
}

// The first column is for the names.
const columnsOf = (sessions: Progress['sessions']) => new Map(sessions.map(({ id }, i) => [id, i + 2]))

// One column per session, the same all the way down. When they don't fit, it starts at the newest.
function Book({ count, children }: { count: number; children: ReactNode }) {
  const book = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const toNewest = () => void (book.current!.scrollLeft = book.current!.scrollWidth)
    toNewest()
    window.addEventListener('resize', toNewest)
    return () => window.removeEventListener('resize', toNewest)
  }, [count])
  return (
    <div className="book" ref={book} style={{ '--sessions': count } as CSSProperties}>
      <div className="book-inside">{children}</div>
    </div>
  )
}

function useProgress() {
  const [progress, setProgress] = useState<Progress | null>(null)
  const [reading, setReading] = useState(true)
  const [problem, setProblem] = useState<string | null>(null)

  function load() {
    setReading(true)
    setProblem(null)
    window.hotseat
      .progress()
      .then(
        ({ problem, ...progress }) => {
          setProgress(progress)
          setProblem(problem)
        },
        (error) => setProblem(messageOf(error)),
      )
      .finally(() => setReading(false))
  }
  useEffect(load, [])

  // Reading new reports takes a while. Until then this shows what is known, and each one as it is read.
  useEffect(() => {
    if (!reading) return
    let over = false
    const look = () =>
      void window.hotseat.progressSoFar().then(
        (known) => over || setProgress(known),
        () => {},
      )
    look()
    const timer = setInterval(look, 3000)
    return () => {
      over = true
      clearInterval(timer)
    }
  }, [reading])

  return { progress, reading, problem, load }
}
