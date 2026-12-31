import { useState } from 'react'
import { messageOf } from '../parts.tsx'
import type { SectionProps } from './section.ts'

const FOLDERS = [
  {
    which: 'packsDir',
    label: 'Interviews',
    about: "One folder for each. An interview's code runs on this computer with your permissions, so only add ones you trust.",
  },
  { which: 'personasDir', label: 'Interviewers', about: 'One markdown file for each.' },
  { which: 'sessionsDir', label: 'Sessions', about: 'What was said, your code and the report, one folder for each session.' },
] as const

export const FoldersNow = ({ settings }: SectionProps) => <code>{settings.packsDir}</code>

export function Folders({ settings, change }: SectionProps) {
  const [problem, setProblem] = useState<string | null>(null)

  async function pick(which: (typeof FOLDERS)[number]['which']) {
    setProblem(null)
    try {
      const folder = await window.hotseat.chooseFolder()
      if (folder) change({ [which]: folder })
    } catch (error) {
      setProblem(messageOf(error))
    }
  }

  return (
    <div className="side-scroll settings-side">
      <h2>Folders</h2>
      {FOLDERS.map(({ which, label, about }) => (
        <div key={which}>
          <h3>{label}</h3>
          <div className="folder">
            <code>{settings[which]}</code>
            <button type="button" className="btn" aria-label={`Change the ${label.toLowerCase()} folder`} onClick={() => void pick(which)}>
              Change
            </button>
          </div>
          <p className="hint">{about}</p>
        </div>
      ))}
      {problem && <p className="wrong">{problem}</p>}
    </div>
  )
}
