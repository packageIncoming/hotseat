import type { Report } from '@hotseat/core'
import { useEffect, useState } from 'react'
import { Page, Problems, messageOf } from './parts.tsx'
import { ReportView } from './report/index.ts'

type Props = { sessionId: string; onBack(): void }

export function ReportPage({ sessionId, onBack }: Props) {
  const [report, setReport] = useState<Report | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  function load() {
    setProblem(null)
    window.hotseat.report(sessionId).then(setReport, (error) => setProblem(messageOf(error)))
  }
  useEffect(load, [sessionId])

  return (
    <Page
      title={report ? 'Report' : 'Grading'}
      left={<button onClick={onBack}>Back</button>}
      right={
        <button onClick={() => window.hotseat.showFolder(sessionId).catch((error) => setProblem(messageOf(error)))}>
          Open folder
        </button>
      }
    >
      {problem && (
        <div className="grading">
          <Problems list={[problem]} />
          {!report && (
            <>
              <p>The interview itself is saved. You can grade it now or later from the list of past sessions.</p>
              <button className="primary" onClick={load}>
                Try again
              </button>
            </>
          )}
        </div>
      )}
      {!report && !problem && (
        <div className="grading" aria-live="polite">
          <p>Reading back what you said, what you wrote and how the tests went. This takes a minute or two.</p>
          <div className="busy" />
          <p className="muted">You can go back. The report will be in the list of past sessions when it's done.</p>
        </div>
      )}
      {report && <ReportView report={report} />}
    </Page>
  )
}
