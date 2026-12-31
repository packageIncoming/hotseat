import type { ProjectsRequest } from '@hotseat/core'
import { useEffect, useRef, useState } from 'react'
import type { PersonsFile } from '../../shared/api.ts'
import { Chair, Choices, Field, Floor, MyChair, Nav, Slab, Split, Title, type Option } from '../look/index.ts'
import { Problems, messageOf } from '../parts.tsx'
import { FROM_FILES_TAKES, KINDS, LENGTHS, type Kind } from './choices.ts'
import { FileDrop } from './FileDrop.tsx'
import { Minutes } from './MakeForm.tsx'
import { Repos, type Attached } from './Repos.tsx'

const MOST_OTHERS = 5

const DEPTHS: Option<ProjectsRequest['depth']>[] = [
  { value: 'engineering', label: 'The engineering', note: 'How it works, and why like that' },
  { value: 'story', label: 'The story', note: 'Decisions, people, what broke' },
  { value: 'both', label: 'Both' },
]

type Given = {
  resume: PersonsFile | null
  keep: boolean
  others: PersonsFile[]
  repos: Attached[]
  walk: boolean
  posting: string
  one: boolean
  project: string
  minutes: number
  depth: ProjectsRequest['depth']
}

// Outlives the form, so that nobody has to look up their files again after a stop, a failure or a look at another page.
let given: Given = { resume: null, keep: false, others: [], repos: [], walk: false, posting: '', one: false, project: '', minutes: 30, depth: 'both' }

type Props = { failure: string | null; onKind(kind: Kind): void }

export function ProjectsForm({ failure, onKind }: Props) {
  const [now, setNow] = useState(given)
  const change = (part: Partial<Given>) => setNow((given = { ...given, ...part }))
  // Undefined until it is looked up.
  const [kept, setKept] = useState<string | null>()
  const [problem, setProblem] = useState<string | null>(null)
  const which = useRef<HTMLInputElement>(null)
  const failed = (error: unknown) => setProblem(messageOf(error))
  useEffect(() => void window.hotseat.keptResume().then(setKept, failed), [])

  const missing = [!now.resume && !kept && 'add your resume', now.one && !now.project.trim() && 'say which project'].filter((one) => one !== false)

  async function submit() {
    if (missing.length > 0) return which.current?.focus()
    setProblem(null)
    const { one, project, repos, walk, ...rest } = now
    await window.hotseat.makeFromFiles({ ...rest, repos: repos.map(({ id, out }) => ({ id, out })), walk: walk && repos.length > 0, project: one ? project.trim() : '' }).catch(failed)
  }

  const forget = () => void window.hotseat.forgetResume().then(() => setKept(null), failed)
  const wrong = problem ?? failure

  return (
    <Split
      nav={<Nav at="home" />}
      side={
        <>
          <div className="side-top">
            <h2>What you'd sit down to</h2>
            <p>Just the two of you talking about what you built: why like that, what broke, where the numbers come from. {now.repos.length > 0 ? 'Your code is on the screen when they ask about it. You only read it.' : 'There is no editor.'}</p>
            <h3>Where your files go</h3>
            <p>
              Everything you add here is sent to Anthropic, {now.repos.length > 0 ? 'your code too, except the files that are left out' : 'which writes the questions'}. What it wrote is sent there again during
              the interview and for the report.
            </p>
            <p>ElevenLabs gets the questions, and the names of your projects and tools. The rest stays on this computer.</p>
          </div>
          <Floor>
            <MyChair />
            <Chair persona={null} />
          </Floor>
          <Slab
            form="make"
            is={missing.length > 0 ? 'wait' : 'ready'}
            title="Make it"
            note={
              missing.length > 0
                ? `First, ${missing.join(' and ')}.`
                : `Takes ${FROM_FILES_TAKES.minutes} and ${FROM_FILES_TAKES.dollars} from your Anthropic account. You can leave this page.`
            }
          />
        </>
      }
    >
      <Title>Make an interview</Title>
      <form
        className="form"
        id="make"
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        {wrong && (
          <div>
            <h3>That one wasn't made</h3>
            <Problems list={[wrong]} />
          </div>
        )}
        <Choices label="What kind" options={KINDS} value="projects" onChange={(kind) => kind !== 'projects' && onKind(kind)} />
        <FileDrop
          label="Your resume"
          empty="Drop your resume here"
          files={now.resume ? [now.resume.name] : kept ? [kept] : []}
          about={!now.resume && kept ? 'Kept on this computer from last time.' : undefined}
          most={1}
          onFiles={([resume]) => change({ resume })}
          onRemove={() => (now.resume ? change({ resume: null }) : forget())}
        />
        {now.resume && (
          <div>
            <Choices
              label="Keep it on this computer for next time?"
              fit
              options={[
                { value: false, label: 'No' },
                { value: true, label: 'Yes' },
              ]}
              value={now.keep}
              onChange={(keep) => change({ keep })}
            />
            {now.keep && (
              <p className="hint">
                In <code>Hotseat/resume</code> in your home folder{kept && kept !== now.resume.name ? `, in place of ${kept}` : ''}. You can remove it here.
              </p>
            )}
          </div>
        )}
        <Choices
          label="Ask me about"
          options={[
            { value: false, label: 'My whole resume' },
            { value: true, label: 'One project' },
          ]}
          value={now.one}
          onChange={(one) => change({ one })}
        />
        {now.one && (
          <Field label="Which project?" hint="As you call it in your resume or in a file below.">
            {(props) => <input {...props} ref={which} autoComplete="off" value={now.project} onChange={(event) => change({ project: event.target.value })} />}
          </Field>
        )}
        <Repos
          repos={now.repos}
          onAdd={(repo) => change({ repos: [...given.repos, repo] })}
          onLeaveOut={(id, out) => change({ repos: now.repos.map((one) => (one.id === id ? { ...one, out } : one)) })}
          onRemove={(id) => {
            change({ repos: now.repos.filter((one) => one.id !== id) })
            void window.hotseat.removeRepo(id)
          }}
        />
        {now.repos.length > 0 && (
          <Choices
            label="What to do with your code"
            options={[
              { value: false, label: 'Ask me about it', note: 'Questions, with your code when it helps' },
              { value: true, label: 'Go through it', note: 'Piece by piece, and you explain each one' },
            ]}
            value={now.walk}
            onChange={(walk) => change({ walk })}
          />
        )}
        <Choices label="How technical" options={DEPTHS} value={now.depth} onChange={(depth) => change({ depth })} />
        <Choices
          label="Minutes"
          options={LENGTHS.map((minutes) => ({ value: minutes, label: <Minutes>{minutes}</Minutes> }))}
          value={now.minutes}
          onChange={(minutes) => change({ minutes })}
        />
        <FileDrop
          label="Files about your projects, if you have any"
          empty="Drop a README or notes here"
          files={now.others.map(({ name }) => name)}
          most={MOST_OTHERS}
          onFiles={(files) => change({ others: [...now.others.filter((old) => !files.some(({ name }) => name === old.name)), ...files] })}
          onRemove={(name) => change({ others: now.others.filter((one) => one.name !== name) })}
        />
        <Field label="The job you want, if there is one" hint="Paste the posting. They'll lean towards what it asks for.">
          {(props) => <textarea {...props} className={`${props.className} make-words`} value={now.posting} onChange={(event) => change({ posting: event.target.value })} />}
        </Field>
      </form>
    </Split>
  )
}
