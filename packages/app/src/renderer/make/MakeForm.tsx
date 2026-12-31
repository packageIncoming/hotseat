import type { Language, PackRequest } from '@hotseat/core'
import { useEffect, useRef, useState } from 'react'
import { Chair, Choices as Choice, Disc, Field, Floor, MyChair, Nav, Slab, Split, Title } from '../look/index.ts'
import { Problems, messageOf } from '../parts.tsx'
import { ASSISTANT, FORMATS, HINTS, LANGUAGES, LENGTHS, LEVELS, KINDS, PAIRING, TAKES, hasCode, keepWords, lastChoices, levelOf, rememberChoices, type Choices } from './choices.ts'
import { Picture } from './Picture.tsx'

function useForm(startText: string) {
  const [choices, setChoices] = useState(lastChoices)
  const [about, setAbout] = useState(startText)
  const [installed, setInstalled] = useState<Language[] | null>(null)
  const [languageProblem, setLanguageProblem] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  function lookForLanguages() {
    setLanguageProblem(null)
    setInstalled(null)
    window.hotseat.languages().then(setInstalled, (error) => setLanguageProblem(messageOf(error)))
  }
  useEffect(lookForLanguages, [])

  function choose(change: Partial<Choices>) {
    const next = { ...choices, ...change }
    setChoices(next)
    rememberChoices(next)
  }

  function write(text: string) {
    setAbout(text)
    keepWords(text)
  }

  const code = hasCode(choices.type)
  // Null until one that this computer has is picked.
  const language = installed?.length === 1 ? installed[0]! : (installed?.find((one) => one === choices.language) ?? null)
  const missing = { language: code && !language, about: !about.trim() }

  async function submit() {
    setProblem(null)
    const request: PackRequest = code
      ? { ...choices, language, about: about.trim() }
      : { ...choices, statement: 'spoken', pair: false, assistant: false, language: null, about: about.trim() }
    await window.hotseat.make(request).then(() => keepWords(''), (error) => setProblem(messageOf(error)))
  }

  return { choices, choose, about, write, code, language, installed, languageProblem, lookForLanguages, missing, problem, submit }
}

type Props = {
  text: string
  failure: string | null
  // For someone who comes with a text already written: it is what they need to see first.
  textFirst: boolean
  onProjects(): void
}

export function MakeForm({ text, failure, textFirst, onProjects }: Props) {
  const form = useForm(text)
  const { choices, choose, code, installed, missing } = form
  const looking = !installed && !form.languageProblem
  const problem = form.problem ?? failure
  const languages = useRef<HTMLDivElement>(null)
  const words = useRef<HTMLTextAreaElement>(null)

  function submit() {
    if (missing.language) languages.current?.querySelector<HTMLElement>('input, button')?.focus()
    else if (missing.about) words.current?.focus()
    else void form.submit()
  }

  const poke = (
    <Field
      label="What do you want to get poked at?"
      hint={`${HINTS[choices.type]} You pick the interviewer later.`}
    >
      {(props) => (
        <textarea {...props} ref={words} className={`${props.className} make-words`} value={form.about} onChange={(event) => form.write(event.target.value)} />
      )}
    </Field>
  )

  return (
    <Split
      nav={<Nav at="home" />}
      side={
        <>
          <div className="side-top">
            <h2>What you'd sit down to</h2>
          </div>
          <div className={code ? 'make-get' : 'make-get no-code'}>
            {code && <Picture shown={choices.statement === 'shown'} files={choices.type === 'repo'} pair={choices.pair} />}
            <p>{whatYouGet(choices)}</p>
            <p className="muted">
              {choices.minutes} minutes. {levelOf(choices.difficulty).means}
            </p>
          </div>
          {!code && (
            <Floor>
              <MyChair />
              <Chair persona={null} />
            </Floor>
          )}
          <Slab form="make" is={missing.language || missing.about ? 'wait' : 'ready'} title="Make it" note={noteFor(missing, code, looking)} />
        </>
      }
    >
      <Title>Make an interview</Title>
      <form
        className="form"
        id="make"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        {problem && (
          <div>
            <h3>That one wasn't made</h3>
            <Problems list={[problem]} />
            <p className="hint">What you picked and what you wrote are still here.</p>
          </div>
        )}
        {textFirst && poke}
        <Choice label="What kind" options={KINDS} value={choices.type} onChange={(kind) => (kind === 'projects' ? onProjects() : choose({ type: kind }))} />
        {code && (
          <>
            <div className="side-by-side">
              <Choice label="How you get the problem" options={FORMATS} value={choices.statement} onChange={(statement) => choose({ statement })} />
              <Choice label="Pairing: who types in your file" options={PAIRING} value={choices.pair} onChange={(pair) => choose({ pair })} />
            </div>
            <Choice label="An AI assistant is allowed" options={ASSISTANT} value={choices.assistant ?? false} onChange={(assistant) => choose({ assistant })} />
            <div ref={languages} className="make-language">
              {installed && installed.length > 0 ? (
                <>
                  <Choice
                    label="Language"
                    options={installed.map((value) => ({ value, label: LANGUAGES[value] }))}
                    value={form.language}
                    onChange={(language) => choose({ language })}
                  />
                  <p className="hint">Only what is installed on this computer is listed.</p>
                </>
              ) : (
                <NoLanguages looking={looking} problem={form.languageProblem} onAgain={form.lookForLanguages} />
              )}
            </div>
          </>
        )}
        <div className="make-size">
          <Choice label="Minutes" options={LENGTHS.map((minutes) => ({ value: minutes, label: <Minutes>{minutes}</Minutes> }))} value={choices.minutes} onChange={(minutes) => choose({ minutes })} />
          <Choice label="Difficulty" options={LEVELS} value={choices.difficulty} onChange={(difficulty) => choose({ difficulty })} />
        </div>
        {!textFirst && poke}
      </form>
    </Split>
  )
}

function whatYouGet({ type, statement, pair, assistant }: Choices) {
  if (type === 'design') return 'You draw on a whiteboard and talk, and they see what is on it. There is no editor.'
  if (!hasCode(type)) return 'Just the two of you talking. There is no editor.'
  const problem =
    statement === 'shown'
      ? 'The problem is written down, and new parts of it show up as you finish the old ones.'
      : "The problem is never written down, so ask again if you lose it."
  return `${problem}${pair ? ' They may type in your file, and you get no credit for their lines.' : ''}${assistant ? ' You can type to an AI assistant that sees your code but not the problem, and the interviewer asks about what you take from it.' : ''}`
}

function noteFor(missing: { language: boolean; about: boolean }, code: boolean, looking: boolean) {
  const first = [missing.language && (looking ? 'wait for the list of languages' : 'pick a language'), missing.about && 'say what you want to get poked at'].filter((one) => one !== false)
  if (first.length > 0) return `First, ${first.join(' and ')}.`
  return `Takes ${TAKES.minutes} and ${TAKES.dollars} from your Anthropic account.${code ? ' The code it writes is run on this computer to test it.' : ''} You can leave this page.`
}

// A disc is an hour, as in the list of interviews.
export const Minutes = ({ children: minutes }: { children: number }) => (
  <span className="make-minutes">
    {Array.from({ length: Math.ceil(minutes / 60) }, (_, i) => (
      <Disc key={i} full={Math.min(1, minutes / 60 - i)} />
    ))}
    {minutes}
  </span>
)

function NoLanguages({ looking, problem, onAgain }: { looking: boolean; problem: string | null; onAgain(): void }) {
  return (
    <div role="group" aria-label="Language">
      <p className="label">Language</p>
      {looking ? (
        <p className="muted">Looking for what this computer can build and run.</p>
      ) : (
        <>
          <Problems list={problem ? [problem] : []} />
          <p className="hint">Without a language, only the kinds with no code can be made.</p>
          <button type="button" className="btn make-again" onClick={onAgain}>
            Look again
          </button>
        </>
      )}
    </div>
  )
}
