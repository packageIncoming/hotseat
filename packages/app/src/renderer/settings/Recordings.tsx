import { useEffect, useState } from 'react'
import { Choices } from '../look/index.ts'
import { messageOf } from '../parts.tsx'
import { Ask } from '../personas/Ask.tsx'
import { sizeOf } from '../recording/index.ts'
import type { SectionProps } from './section.ts'

export const RecordingsNow = ({ settings }: SectionProps) => (settings.keepRecordings ? 'Kept on this computer' : 'Off')

export function Recordings({ settings, change }: SectionProps) {
  const [size, setSize] = useState<number | null>(null)
  const [asking, setAsking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const failed = (error: unknown) => setProblem(messageOf(error))
  const measure = () => window.hotseat.recordingsSize().then(setSize, failed)
  useEffect(() => void measure(), [])

  function deleteAll() {
    setAsking(false)
    setProblem(null)
    window.hotseat.deleteRecordings().catch(failed).finally(measure)
  }

  return (
    <div className="side-scroll settings-side">
      <h2>Recordings</h2>
      <Choices
        label="Record both voices"
        options={[
          { value: true, label: 'On' },
          { value: false, label: 'Off' },
        ]}
        value={settings.keepRecordings}
        onChange={(keepRecordings) => change({ keepRecordings })}
        fit
      />
      <div>
        <p>You can play any quote in the report, or the whole interview. An hour takes up to 20 MB, as recording.ogg in the session's folder.</p>
        <p className="hint">
          Recordings stay on this computer. On or off, ElevenLabs still gets your microphone's sound during an interview, to turn it into words.
        </p>
      </div>
      {size !== null && (
        <div>
          <h3>What you have</h3>
          {size === 0 ? (
            <p>No recordings.</p>
          ) : (
            <div className="folder">
              <span>All your recordings take up {sizeOf(size)}.</span>
              <button type="button" className="btn" onClick={() => setAsking(true)}>
                Delete all
              </button>
            </div>
          )}
        </div>
      )}
      {problem && <p className="wrong">{problem}</p>}
      {asking && (
        <Ask question="Delete every recording? You can't get them back. The reports and transcripts stay." onClose={() => setAsking(false)}>
          <button className="btn main" onClick={deleteAll}>
            Delete all
          </button>
          <button className="btn" onClick={() => setAsking(false)}>
            Keep them
          </button>
        </Ask>
      )}
    </div>
  )
}
