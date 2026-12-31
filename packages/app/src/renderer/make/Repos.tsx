import { useState } from 'react'
import type { RepoCard } from '../../shared/api.ts'
import { Field } from '../look/index.ts'
import { messageOf } from '../parts.tsx'

type Props = { repos: RepoCard[]; onAdd(repo: RepoCard): void; onRemove(id: string): void }

const MOST_NAMED = 6

// The code behind their projects, from a link or from this computer.
export function Repos({ repos, onAdd, onRemove }: Props) {
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  async function add(doing: string, get: () => Promise<RepoCard | null>) {
    if (busy) return
    setBusy(doing)
    setProblem(null)
    try {
      const repo = await get()
      if (repo) onAdd(repo)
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
      {repos.map(({ id, name, files, secrets }) => (
        <div key={id} className="make-repo">
          <h4>{name}</h4>
          <button type="button" className="txt" aria-label={`Remove ${name}`} onClick={() => onRemove(id)}>
            Remove
          </button>
          <p>
            {files} {files === 1 ? 'file' : 'files'} it can use.{' '}
            {secrets.length === 0 ? 'None looked like it holds a secret.' : `${secrets.length} left out, because there may be a secret in ${secrets.length === 1 ? 'it' : 'them'}:`}
          </p>
          {secrets.length > 0 && (
            <p>
              <code>{secrets.slice(0, MOST_NAMED).join(', ')}</code>
              {secrets.length > MOST_NAMED && ` and ${secrets.length - MOST_NAMED} more`}
            </p>
          )}
        </div>
      ))}
    </div>
  )
}
