import type { PackCard, RunResult, SessionUpdate, Who } from '@hotseat/core'
import { useEffect, useReducer, useRef, useState, type RefObject } from 'react'
import Markdown from 'react-markdown'
import type { Hear } from './App.tsx'
import { createPlayer } from './audio/index.ts'
import { createPad, type Pad } from './editor/pad.ts'
import { Problems, messageOf } from './parts.tsx'

type State = {
  startedAt: number | null
  minutes: number
  stages: { id: string; title: string; markdown: string }[]
  said: { id: string; who: Who; text: string; at: number }[]
  hearing: string
  doing: 'connecting' | 'listening' | 'thinking' | 'speaking'
  running: boolean
  result: RunResult | null
  problem: string | null
}

const BEFORE: State = {
  startedAt: null,
  minutes: 0,
  stages: [],
  said: [],
  hearing: '',
  doing: 'connecting',
  running: false,
  result: null,
  problem: null,
}

function reduce(state: State, update: SessionUpdate | { type: 'dismissed' }): State {
  switch (update.type) {
    case 'started':
      return { ...state, startedAt: Date.now(), minutes: update.minutes, doing: 'listening' }
    case 'statement':
      return { ...state, stages: [...state.stages, { id: update.stageId, title: update.title, markdown: update.markdown }] }
    case 'hearing':
      return { ...state, hearing: update.text }
    case 'said':
      return { ...state, said: withLine(state.said, update), hearing: update.who === 'you' ? '' : state.hearing }
    case 'state':
      return { ...state, doing: update.state }
    case 'run_started':
      return { ...state, running: true, result: null }
    case 'run_done':
      return { ...state, running: false, result: update.result }
    case 'problem':
      return { ...state, problem: update.message }
    case 'dismissed':
      return { ...state, problem: null }
    default:
      return state
  }
}

// A line comes again, shorter, when the interviewer was cut off partway through it.
function withLine(said: State['said'], line: State['said'][number]) {
  const known = said.some(({ id }) => id === line.id)
  return known ? said.map((old) => (old.id === line.id ? line : old)) : [...said, line]
}

type Props = {
  card: PackCard
  listen(hear: Hear): void
  onEnded(): void
  onNeverStarted(): void
}

export function Session({ card, listen, onEnded, onNeverStarted }: Props) {
  const [state, dispatch] = useReducer(reduce, BEFORE)
  const [failed, setFailed] = useState<string | null>(null)
  const [files, setFiles] = useState<ReturnType<Pad['view']>>({ paths: [], open: null, canUndoTheirs: false })
  const [output, printOutput] = useOutput()
  const writes = card.type !== 'technical'
  const [transcript, setTranscript] = useState(!writes)

  const host = useRef<HTMLDivElement>(null)
  const pad = useRef<Pad | null>(null)
  const meter = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const { session, onUpdate } = window.hotseat
    const player = createPlayer((utteranceId) => session.played(utteranceId))
    if (host.current) {
      const mine = createPad(host.current, {
        edit: session.edit,
        addFile: session.addFile,
        typed: session.typed,
        changed: () => setFiles(mine.view()),
      })
      pad.current = mine
    }

    const stop = onUpdate((update) => {
      switch (update.type) {
        case 'audio':
          return player.push(update.utteranceId, update.pcm)
        case 'audio_end':
          return player.end(update.utteranceId)
        case 'audio_stop':
          return player.stop()
        case 'typing':
          return pad.current?.type(update.typing)
        case 'typing_stop':
          return pad.current?.stopTyping()
        case 'run_output':
          return printOutput(update.chunk)
        case 'ended':
          return onEnded()
        case 'started':
          pad.current?.load(update.files, update.open)
          break
        case 'run_started':
          printOutput(null)
          break
      }
      dispatch(update)
    })
    listen((pcm) => {
      session.hear(pcm)
      meter.current?.style.setProperty('--level', loudness(pcm).toFixed(2))
    })
    session.start().catch((error) => setFailed(messageOf(error)))

    return () => {
      stop()
      listen(() => {})
      player.stop()
      pad.current?.dispose()
      pad.current = null
    }
  }, [])

  function run() {
    if (state.running) window.hotseat.session.stopRun()
    else window.hotseat.session.run()
    pad.current?.focus()
  }
  const canRun = writes && state.startedAt !== null
  useShortcut((event) => event.ctrlKey && event.key === 'Enter', () => canRun && run())
  useShortcut((event) => event.altKey && !event.ctrlKey && event.key.toLowerCase() === 'z', () => pad.current?.undoTheirs())

  if (failed) {
    return (
      <div className="never-started">
        <h1>The interview couldn't start</h1>
        <Problems list={[failed]} />
        <button className="primary" onClick={onNeverStarted}>
          Back
        </button>
      </div>
    )
  }

  const left = writes && (card.statement === 'shown' || transcript)

  return (
    <div className="session">
      <header className="bar">
        <h1>{card.title}</h1>
        <Presence doing={state.doing} meter={meter} />
        <div className="grow" />
        {state.startedAt !== null && <Clock startedAt={state.startedAt} minutes={state.minutes} />}
        <button aria-pressed={transcript} onClick={() => setTranscript(!transcript)}>
          {transcript ? 'Hide transcript' : 'Show transcript'}
        </button>
        <EndButton />
      </header>
      {state.problem && (
        <div className="notice">
          <Problems list={[state.problem]} />
          <button onClick={() => dispatch({ type: 'dismissed' })}>Dismiss</button>
        </div>
      )}

      <div className="room">
        {left && (
          <div className="left">
            {card.statement === 'shown' && <Statement stages={state.stages} />}
            {transcript && <Transcript said={state.said} hearing={state.hearing} />}
          </div>
        )}
        {writes && (
          <div className="work">
            <div className="work-bar">
              <NewFile paths={files.paths} open={files.open} onAdd={(path) => pad.current?.addFile(path)} />
              <div className="grow" />
              {files.canUndoTheirs && (
                <button className="link theirs-undo" onClick={() => pad.current?.undoTheirs()}>
                  Undo the interviewer's edit <kbd>Alt+Z</kbd>
                </button>
              )}
              <button className={state.running ? 'stop' : 'primary'} disabled={!canRun} onClick={run}>
                {state.running ? 'Stop' : 'Run'} <kbd>Ctrl+Enter</kbd>
              </button>
            </div>
            <div className="code">
              {files.paths.length > 1 && <FileList paths={files.paths} open={files.open} onOpen={(path) => pad.current?.show(path)} />}
              <div className="editor" ref={host} />
            </div>
            <Output text={output} running={state.running} result={state.result} />
          </div>
        )}
        {!writes && (
          <div className="talk">
            {transcript ? (
              <Transcript said={state.said} hearing={state.hearing} />
            ) : (
              <p className="muted">The transcript is hidden. The interviewer still hears you.</p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function Presence({ doing, meter }: { doing: State['doing']; meter: RefObject<HTMLSpanElement | null> }) {
  const words = {
    connecting: 'Connecting',
    listening: 'Listening',
    thinking: 'Thinking',
    speaking: 'Speaking',
  }
  return (
    <div className="presence">
      <span className="mic">
        <span className="meter" ref={meter} aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
        Mic on
      </span>
      <span className={`doing ${doing}`} role="status">
        <i aria-hidden="true" />
        {words[doing]}
      </span>
    </div>
  )
}

function Clock({ startedAt, minutes }: { startedAt: number; minutes: number }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [])
  const gone = Math.max(0, Math.floor((now - startedAt) / 1000))
  const left = Math.max(0, minutes * 60 - gone)
  return (
    <div className="clock">
      <span>{clock(gone)}</span>
      <span className={left < 5 * 60 ? 'soon' : 'remaining'}>{clock(left)} left</span>
    </div>
  )
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

function EndButton() {
  const [asking, setAsking] = useState(false)
  const [ending, setEnding] = useState(false)
  useShortcut((event) => event.key === 'Escape', () => setAsking(false), asking)
  return (
    <div className="end">
      <button aria-expanded={asking} disabled={ending} onClick={() => setAsking(!asking)}>
        End interview
      </button>
      {asking && (
        <div className="confirm" role="dialog" aria-label="End interview">
          <p>End now? You'll be graded on what you have said and written so far.</p>
          <button
            className="stop"
            disabled={ending}
            onClick={() => {
              setEnding(true)
              setAsking(false)
              window.hotseat.session.end()
            }}
          >
            End and grade
          </button>
          <button autoFocus onClick={() => setAsking(false)}>
            Keep going
          </button>
        </div>
      )}
    </div>
  )
}

function Statement({ stages }: { stages: State['stages'] }) {
  const newest = useRef<HTMLElement>(null)
  useEffect(() => {
    void newest.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [stages.length])
  return (
    <div className="statement">
      {stages.map((stage, index) => (
        <section key={stage.id} ref={index === stages.length - 1 ? newest : undefined}>
          {/* Many statements open with a heading of their own. */}
          {!stage.markdown.trimStart().startsWith('#') && <h2>{stage.title}</h2>}
          {/* Nothing in the window navigates or loads from the web, so links are shown as plain text. */}
          <Markdown components={{ a: ({ children }) => <>{children}</>, img: () => null }}>{stage.markdown}</Markdown>
        </section>
      ))}
    </div>
  )
}

function Transcript({ said, hearing }: Pick<State, 'said' | 'hearing'>) {
  const box = useRef<HTMLDivElement>(null)
  const following = useRef(true)
  useEffect(() => {
    if (following.current && box.current) box.current.scrollTop = box.current.scrollHeight
  }, [said.length, hearing])
  return (
    <div
      className="transcript"
      ref={box}
      onScroll={({ currentTarget: at }) => (following.current = at.scrollHeight - at.scrollTop - at.clientHeight < 40)}
    >
      <h2>Transcript</h2>
      {said.length === 0 && !hearing && <p className="muted">Nothing has been said yet.</p>}
      {said.map((line) => (
        <div key={line.id} className={`line ${line.who}`}>
          <b>{line.who === 'you' ? 'You' : 'Interviewer'}</b>
          <p>{line.text}</p>
        </div>
      ))}
      {hearing && (
        <div className="line you now">
          <b>You</b>
          <p>{hearing}</p>
        </div>
      )}
    </div>
  )
}

function FileList({ paths, open, onOpen }: { paths: string[]; open: string | null; onOpen(path: string): void }) {
  const folders = Map.groupBy(paths, (path) => path.slice(0, path.lastIndexOf('/') + 1))
  return (
    <nav className="files" aria-label="Files">
      {[...folders].map(([folder, inside]) => (
        <div key={folder}>
          {folder && <span className="folder">{folder}</span>}
          {inside.map((path) => (
            <button key={path} title={path} aria-current={path === open} onClick={() => onOpen(path)}>
              {path.slice(folder.length)}
            </button>
          ))}
        </div>
      ))}
    </nav>
  )
}

function NewFile({ paths, open, onAdd }: { paths: string[]; open: string | null; onAdd(path: string): void }) {
  const [name, setName] = useState<string | null>(null)
  const problem = name ? nameProblem(name, paths) : null
  if (name === null) {
    return (
      <>
        <span className="open-file">{open}</span>
        <button className="link" disabled={!open} onClick={() => setName('')}>
          New file
        </button>
      </>
    )
  }
  return (
    <form
      className="new-file"
      onSubmit={(event) => {
        event.preventDefault()
        if (!name || problem) return
        onAdd(name)
        setName(null)
      }}
    >
      <input
        autoFocus
        aria-label="Name of the new file"
        placeholder="File name"
        spellCheck={false}
        value={name}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => event.key === 'Escape' && setName(null)}
        onBlur={() => !name && setName(null)}
      />
      <button disabled={!name || problem !== null}>Add</button>
      {problem && <span className="bad">{problem}</span>}
    </form>
  )
}

function nameProblem(name: string, paths: string[]) {
  if (paths.includes(name)) return 'That file is already there.'
  const plain = name.split('/').every((part) => /^[\w.+-]+$/.test(part) && !/^\.+$/.test(part))
  return plain ? null : 'Use letters, digits, dots, dashes and / for folders.'
}

function Output({ text, running, result }: { text: string; running: boolean; result: RunResult | null }) {
  const box = useRef<HTMLPreElement>(null)
  useEffect(() => {
    const pre = box.current
    if (!pre) return
    pre.scrollTop = result?.phase === 'build' ? 0 : pre.scrollHeight
    // A sanitizer says what went wrong first and prints a long dump of memory after it.
    const crash = result && !result.ok ? text.search(/^==\d+==ERROR: /m) : -1
    if (crash < 0 || !pre.firstChild) return
    const line = document.createRange()
    line.setStart(pre.firstChild, crash)
    pre.scrollTop += line.getBoundingClientRect().top - pre.getBoundingClientRect().top
  }, [text, result])
  return (
    <div className="output">
      <div className="output-bar">
        <h2>Output</h2>
        {running && <span className="muted">Running</span>}
        {result && <span className={result.ok ? 'good' : 'bad'}>{verdict(result)}</span>}
      </div>
      <pre ref={box}>{text}</pre>
    </div>
  )
}

function verdict({ phase, ok, code, timedOut }: RunResult) {
  if (ok) return 'Finished, exit code 0'
  if (timedOut) return phase === 'build' ? 'The build took too long and was stopped' : 'Took too long and was stopped'
  if (code === null) return 'Stopped'
  return phase === 'build' ? 'Did not compile' : `Failed, exit code ${code}`
}

// A program can print faster than the screen can draw, so output is drawn once per frame.
function useOutput(): [string, (chunk: string | null) => void] {
  const [shown, setShown] = useState('')
  const text = useRef('')
  const frame = useRef(0)
  function print(chunk: string | null) {
    text.current = chunk === null ? '' : text.current + chunk
    frame.current ||= requestAnimationFrame(() => {
      frame.current = 0
      setShown(text.current)
    })
  }
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  return [shown, print]
}

function useShortcut(matches: (event: KeyboardEvent) => boolean, act: () => void, on = true) {
  const latest = useRef({ matches, act })
  latest.current = { matches, act }
  useEffect(() => {
    if (!on) return
    // Before the editor, which has its own idea of what these keys do.
    const pressed = (event: KeyboardEvent) => {
      if (!latest.current.matches(event)) return
      event.preventDefault()
      event.stopPropagation()
      latest.current.act()
    }
    window.addEventListener('keydown', pressed, true)
    return () => window.removeEventListener('keydown', pressed, true)
  }, [on])
}

// 0 to 1, on a curve where ordinary speech fills most of the meter.
function loudness(pcm: Uint8Array) {
  const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.byteLength >> 1)
  let sum = 0
  for (const sample of samples) sum += sample * sample
  const rms = Math.sqrt(sum / Math.max(1, samples.length)) / 32768
  return Math.min(1, Math.sqrt(rms) * 2.2)
}
