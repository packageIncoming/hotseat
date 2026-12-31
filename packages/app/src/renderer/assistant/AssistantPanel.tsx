import { useEffect, useRef, useState, type FormEvent } from 'react'
import { TextOnly } from '../parts.tsx'
import type { Offered, useAssistant } from './useAssistant.ts'
import './assistant.css'

type Assistant = ReturnType<typeof useAssistant>

export function AssistantPanel({ assistant, ready, hidden }: { assistant: Assistant; ready: boolean; hidden: boolean }) {
  const { exchanges } = assistant
  const [draft, setDraft] = useState('')
  const newest = useRef<HTMLElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const busy = exchanges.some(({ done }) => !done)

  // Each question goes to the top, so that its answer can be read from the start while it comes in.
  useEffect(() => {
    newest.current?.scrollIntoView({ block: 'start' })
  }, [exchanges.length])
  const wasHidden = useRef(hidden)
  useEffect(() => {
    if (wasHidden.current && !hidden) field.current?.focus()
    wasHidden.current = hidden
  }, [hidden])

  function ask(event?: FormEvent) {
    event?.preventDefault()
    if (!draft.trim() || busy || !ready) return
    assistant.ask(draft)
    setDraft('')
  }

  return (
    <section className="assistant" aria-label="Assistant" hidden={hidden}>
      <h2>Assistant</h2>
      <div className="assistant-lines" tabIndex={0}>
        {exchanges.length === 0 && (
          <p className="muted">
            It sees your files and what your last run printed. It doesn't see the problem and can't hear the interview, so tell it what it needs to know. The interviewer sees what you ask and what
            you take.
          </p>
        )}
        {exchanges.map(({ id, question, answer, done, problem }, index) => (
          <article key={id} ref={index === exchanges.length - 1 ? newest : undefined}>
            <p className="assistant-asked">{question}</p>
            {answer.map((part, i) =>
              typeof part === 'string' ? (
                <div key={i} className="answer">
                  <TextOnly>{part}</TextOnly>
                </div>
              ) : (
                <ChangeOffered key={part.change.id} offered={part} assistant={assistant} />
              ),
            )}
            {!done && <p className="muted">Working on it</p>}
            {done && !problem && answer.length === 0 && <p className="muted">Stopped</p>}
            {problem && <p className="wrong">{problem}</p>}
          </article>
        ))}
      </div>
      <p className="unseen" role="status">
        {exchanges.length > 0 && (busy ? 'Working on it' : (exchanges.at(-1)!.problem ?? 'The assistant is done'))}
      </p>
      <form onSubmit={ask}>
        <textarea
          ref={field}
          className="entry"
          rows={3}
          aria-label="Ask the assistant"
          placeholder="Ask the assistant"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value)
            assistant.drafting()
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
            event.preventDefault()
            ask()
          }}
        />
        {busy ? (
          <button type="button" className="btn" onClick={assistant.stop}>
            Stop
          </button>
        ) : (
          <button className="btn" disabled={!draft.trim() || !ready}>
            Ask <kbd>Enter</kbd>
          </button>
        )}
      </form>
    </section>
  )
}

const BECAME: Record<Exclude<Offered['is'], 'open'>, string> = {
  accepted: 'Accepted',
  edited: 'Accepted with your changes',
  rejected: 'Rejected',
  lost: "Doesn't fit: those lines aren't in the file as it is now",
}

function ChangeOffered({ offered: { change, is }, assistant }: { offered: Offered; assistant: Assistant }) {
  const { id, path, line, was, now } = change
  const [edited, setEdited] = useState<string | null>(null)
  // The panel is narrow, so what all of its lines are indented by is left out.
  const indent = Math.min(...[...was, ...now].filter((text) => text.trim()).map((text) => text.length - text.trimStart().length))
  const shown = (text: string) => text.slice(indent) || ' '
  return (
    <div className={is === 'open' ? 'change' : 'change settled'}>
      <header>
        {is === 'open' ? (
          <button className="txt" title="Show where it goes" onClick={() => assistant.show(id)}>
            <code>{path}</code>, line {line}
          </button>
        ) : (
          <>
            <code>{path}</code>
            <span className="muted">{BECAME[is]}</span>
          </>
        )}
      </header>
      {edited === null || is !== 'open' ? (
        <pre>
          {was.map((text, i) => (
            <del key={i}>{shown(text)}</del>
          ))}
          {(edited?.split('\n') ?? now).map((text, i) => (
            <ins key={i}>{shown(text)}</ins>
          ))}
        </pre>
      ) : (
        <textarea
          className="entry"
          aria-label={`What goes into ${path}`}
          autoFocus
          spellCheck={false}
          rows={Math.min(24, edited.split('\n').length + 1)}
          value={edited}
          onChange={(event) => {
            setEdited(event.target.value)
            assistant.drafting()
          }}
        />
      )}
      {is === 'open' && (
        <div className="buttons">
          <button className="btn" onClick={() => assistant.take(change, edited?.split('\n'))}>
            Accept
          </button>
          {edited !== null ? (
            <button className="btn" onClick={() => setEdited(null)}>
              Undo my changes
            </button>
          ) : (
            now.length > 0 && (
              <button className="btn" onClick={() => setEdited(now.join('\n'))}>
                Edit
              </button>
            )
          )}
          <button className="btn" onClick={() => assistant.reject(change)}>
            Reject
          </button>
        </div>
      )}
    </div>
  )
}
