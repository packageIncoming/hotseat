import { useState } from 'react'
import type { RepoCard } from '../../shared/api.ts'
import { Field } from '../look/index.ts'
import { messageOf } from '../parts.tsx'
import { Files } from './Files.tsx'

// With the files that the person left out.
export type Attached = RepoCard & { out: string[] }

type Props = { repos: Attached[]; onAdd(repo: Attached): void; onLeaveOut(id: string, out: string[]): void; onRemove(id: string): void }

const MOST_NAMED = 6

// The code behind their projects, from a link or from this computer.
export function Repos({ repos, onAdd, onLeaveOut, onRemove }: Props) {
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  async function add(doing: string, get: () => Promise<RepoCard | null>) {
    if (busy) return
    setBusy(doing)
    setProblem(null)
    try {
      const repo = await get()
      if (repo) onAdd({ ...repo, out: [] })
      if (repo) setLink('')
    } catch (error) {
      setProblem(messageOf(error))
    }
    setBusy(null)
  }
  const fetchIt = () => (link.trim() ? void add('Getting it', () => window.hotseat.addRepoLink(link)) : undefined)

  return (
    <div className="make-repos">
      <Field
        label="Your code, if you want to be asked about it"
        problem={problem}
        hint="A public repo, or a folder on this computer. It is only read, never run. What it uses goes to Anthropic, so leave out code that isn't yours to share, like an employer's."
      >
        {(props) => (
          <div className="make-link">
            <input
              {...props}
              autoComplete="off"
              spellCheck={false}
              placeholder="https://github.com/you/project"
              value={link}
              onChange={(event) => setLink(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                // It would send the whole form.
                event.preventDefault()
                fetchIt()
              }}
            />
            <button type="button" className="btn" aria-disabled={busy !== null || !link.trim()} onClick={fetchIt}>
              Get it
            </button>
            <button type="button" className="btn" aria-disabled={busy !== null} onClick={() => void add('Reading it', window.hotseat.addRepoFolder)}>
              Choose a folder
            </button>
          </div>
        )}
      </Field>
      <p className="muted" role="status">
        {busy && `${busy}. This can take a minute.`}
      </p>
      {repos.map(({ id, name, files, out, secrets, tooLong }) => (
        <div key={id} className="make-repo">
          <h4>{name}</h4>
          <button type="button" className="txt" aria-label={`Remove ${name}`} onClick={() => onRemove(id)}>
            Remove
          </button>
          <p>
            {out.length > 0 ? `${files.length - out.length} of ${files.length} files` : files.length === 1 ? '1 file' : `${files.length} files`} it can use.{' '}
            {secrets.length === 0 ? 'None looked like it holds a secret.' : `${secrets.length} left out, because there may be a secret in ${secrets.length === 1 ? 'it' : 'them'}:`}
          </p>
          <Named paths={secrets} />
          {tooLong.length > 0 && (
            <p>{tooLong.length} left out for being too large. To be asked about one, put the part that matters in a smaller file and add the folder again:</p>
          )}
          <Named paths={tooLong} />
          <Files files={files} out={out} onChange={(next) => onLeaveOut(id, next)} />
        </div>
      ))}
    </div>
  )
}

const Named = ({ paths }: { paths: string[] }) =>
  paths.length > 0 && (
    <p>
      <code>{paths.slice(0, MOST_NAMED).join(', ')}</code>
      {paths.length > MOST_NAMED && ` and ${paths.length - MOST_NAMED} more`}
    </p>
  )
