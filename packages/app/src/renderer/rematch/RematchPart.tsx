import type { Found } from '@hotseat/core'
import { useEffect, useState } from 'react'
import { Disc, NotRun } from '../look/index.ts'
import { Problems, messageOf } from '../parts.tsx'
import { Quotes } from '../report/ReportView.tsx'
import './rematch.css'

const COUNT = ['nothing', 'one thing', 'two things', 'three things']
const OUTCOMES = {
  handled: { mark: <Disc full={1} tone="good" />, word: 'You held up' },
  slipped: { mark: <Disc full={0} tone="bad" />, word: 'You slipped' },
  'never came up': { mark: <NotRun />, word: 'Never came up' },
}

// What the interviewer was after. Nothing at all when they hadn't read the scorecards.
export function RematchPart({ sessionId }: { sessionId: string }) {
  const [found, setFound] = useState<Found[] | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [again, setAgain] = useState(0)
  useEffect(() => {
    let old = false
    window.hotseat.rematch(sessionId).then(
      (value) => {
        if (old) return
        setFound(value)
        setProblem(null)
      },
      (error) => old || setProblem(messageOf(error)),
    )
    return () => {
      old = true
    }
  }, [sessionId, again])

  if (problem) {
    return (
      <section className="report-part rematch-failed">
        <h2>What they were after</h2>
        <p>They had read your scorecards, but how you did on your weak points couldn't be worked out.</p>
        <Problems list={[problem]} />
        <button className="btn" onClick={() => setAgain(again + 1)}>
          Try again
        </button>
      </section>
    )
  }
  if (!found) return null
  return (
    <section className="report-part">
      <h2>They were after {COUNT[found.length]}</h2>
      {found.length === 0 ? (
        <p>They had read your scorecards, but none of your weak points could show in this interview.</p>
      ) : (
        <p>
          From your earlier scorecards. The score doesn't count them.
          {found.length === 1 && ' The rest of your weak points could not show in this interview.'}
        </p>
      )}
      {found.map(({ name, outcome, what, compared, evidence }) => (
        <div key={name} className="report-row">
          <div className="report-mark">
            <span>
              {OUTCOMES[outcome].mark}
              {OUTCOMES[outcome].word}
            </span>
          </div>
          <div>
            <h4>{name}</h4>
            <p>{what}</p>
            <Quotes list={evidence} />
            {compared && <p className="rematch-compared">{compared}</p>}
          </div>
        </div>
      ))}
    </section>
  )
}
