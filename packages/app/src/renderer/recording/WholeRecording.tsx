import type { Report } from '@hotseat/core'
import { useState, type CSSProperties } from 'react'
import { clock } from '../look/index.ts'
import { messageOf } from '../parts.tsx'
import { Ask } from '../personas/Ask.tsx'
import { sizeOf } from './size.ts'
import { WHOLE, type Recording } from './useRecording.ts'
import './recording.css'

// The last part of a report that has a recording.
export function WholeRecording({ recording, report }: { recording: Recording; report: Report }) {
  const [asking, setAsking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const { length, now, bytes, broken, playing } = recording
  const quoted = [...report.areas, ...report.bugs, ...(report.code ?? [])].flatMap(({ evidence }) => evidence.filter(({ until }) => until !== undefined))
  // Someone who starts it at the very end wants to hear it again.
  const start = () => recording.play(WHOLE, now >= length - 0.5 ? 0 : now)

  return (
    <section className="report-part">
      <h2>The whole interview</h2>
      {broken ? (
        <p>The recording of this interview can't be played. Nothing else in the report depends on it.</p>
      ) : (
        <>
          <p>Both of you, from start to end. The marks are where the quotes above are.</p>
          <div className="whole">
            <button className="btn" onClick={playing ? recording.stop : start}>
              {playing ? 'Pause' : 'Play'}
            </button>
            <div className="whole-line">
              {quoted.map(({ at }, i) => (
                <i key={i} style={{ '--at': Math.min(1, at / 1000 / length) } as CSSProperties} />
              ))}
              <input
                type="range"
                aria-label="Where in the interview"
                aria-valuetext={clock(now)}
                min={0}
                max={Math.floor(length)}
                step={1}
                value={now}
                onChange={(event) => recording.seek(Number(event.target.value))}
              />
            </div>
            <span>
              {clock(now)} of {clock(length)}
            </span>
          </div>
        </>
      )}
      <p className="muted">
        It is <code>recording.ogg</code> in this session's folder, {sizeOf(bytes)}. It's only on this computer.{' '}
        <button className="txt" onClick={() => setAsking(true)}>
          Delete the recording
        </button>
      </p>
      {problem && <p className="wrong">{problem}</p>}
      {asking && (
        <Ask question="Delete the recording of this interview? You can't get it back. The report and the transcript stay." onClose={() => setAsking(false)}>
          <button
            className="btn main"
            onClick={() => {
              setAsking(false)
              recording.remove().catch((error) => setProblem(`The recording wasn't deleted. ${messageOf(error)}`))
            }}
          >
            Delete it
          </button>
          <button className="btn" onClick={() => setAsking(false)}>
            Keep it
          </button>
        </Ask>
      )}
    </section>
  )
}
