import type { Lines, RunResult, SessionUpdate, Who } from '@hotseat/core'
import {
  useEffect,
  useMemo,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent as KeyPress,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from 'react'
import type { SessionCard } from '../shared/api.ts'
import { AssistantPanel, useAssistant } from './assistant/index.ts'
import { createPlayer, createRecorder, loudness } from './audio/index.ts'
import { useTrouble } from './audio/trouble.ts'
import { Whiteboard } from './board/index.ts'
import { createPad, type Pad } from './editor/pad.ts'
import { createReader, type Reader } from './editor/reader.ts'
import {
  Across,
  Chair,
  clock,
  Floor,
  isTheirTurn,
  Meter,
  MicSwitch,
  MyChair,
  Nav,
  Sign,
  Slab,
  Split,
  TimeBar,
  TimeLeft,
  Title,
  Trouble,
  type Doing,
} from './look/index.ts'
import { Problems, TextOnly, messageOf } from './parts.tsx'
import type { Hear } from './start/index.ts'
import './session.css'

// There is no room for the assistant next to the problem or the transcript. The same width as in assistant.css.
const narrow = () => innerWidth <= 1180

const MAC = navigator.userAgent.includes('Mac')

type State = {
  startedAt: number | null
  minutes: number
  // What each part asks for, oldest first. What they are called comes with the report.
  parts: string[]
  said: { id: string; who: Who; text: string; at: number }[]
  hearing: string
  doing: Doing
  running: boolean
  result: RunResult | null
  problem: string | null
}

const BEFORE: State = {
  startedAt: null,
  minutes: 0,
  parts: [],
  said: [],
  hearing: '',
  doing: 'connecting',
  running: false,
  result: null,
  problem: null,
}

function reduce(state: State, update: (SessionUpdate & { at?: number }) | { type: 'dismissed' }): State {
  switch (update.type) {
    case 'started':
      return { ...state, startedAt: update.at!, minutes: update.minutes, doing: 'listening' }
    case 'statement':
      return { ...state, parts: [...state.parts, withoutTitle(update.markdown)] }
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

// A heading at the very top is mostly the name of the problem, which nobody gets to see yet.
const withoutTitle = (markdown: string) => markdown.replace(/^\s*#{1,6} .*\n*/, '')

// A line comes again, shorter, when the interviewer was cut off partway through it.
function withLine(said: State['said'], line: State['said'][number]) {
  if (!line.text) return said.filter(({ id }) => id !== line.id)
  const known = said.some(({ id }) => id === line.id)
  return known ? said.map((old) => (old.id === line.id ? line : old)) : [...said, line]
}

type Props = {
  sessionId: string
  card: SessionCard
  listen(hear: Hear): void
  onEnded(): void
  onNeverStarted(): void
}

export function Session({ sessionId, card, listen, onEnded, onNeverStarted }: Props) {
  const [state, dispatch] = useReducer(reduce, BEFORE)
  const [failed, setFailed] = useState<string | null>(null)
  const [files, setFiles] = useState<ReturnType<Pad['view']>>({ paths: [], open: null, typing: false, canUndoTheirs: false, unseen: null })
  const [output, printOutput] = useOutput()
  const [transcript, setTranscript] = useState(false)
  const [micOn, setMicOn] = useState(true)
  const trouble = useTrouble()

  const host = useRef<HTMLDivElement>(null)
  const pad = useRef<Pad | null>(null)
  const meter = useRef<HTMLSpanElement>(null)
  const muted = useRef(false)

  const bar = useRef<HTMLElement>(null)
  const own = useRef<HTMLDivElement>(null)
  const reader = useRef<Reader | null>(null)
  const [reading, setReading] = useState<{ paths: string[]; open: string | null; asked: Lines | null }>({ paths: [], open: null, asked: null })

  const assistant = useAssistant(pad)
  const [helping, setHelping] = useState(card.assistant && !(narrow() && card.statement === 'shown'))
  function openTranscript(open: boolean) {
    if (open && narrow()) setHelping(false)
    setTranscript(open)
  }

  const writes = card.type === 'coding' || card.type === 'repo'
  const draws = card.type === 'design'
  const shown = (writes || draws) && card.statement === 'shown'
  const persona = card.persona?.id ?? null
  const name = card.persona?.name ?? null

  useEffect(() => {
    const { session, onUpdate } = window.hotseat
    let recorder: ReturnType<typeof createRecorder> | null = null
    let over = false
    const player = createPlayer((utteranceId) => session.played(utteranceId), undefined, (samples, startsIn) => recorder?.them(samples, startsIn))

    // Whatever goes wrong with it, the interview goes on without.
    function unrecorded(error: unknown) {
      if (recorder) void recorder.stop()
      recorder = null
      if (!over) dispatch({ type: 'problem', message: `The rest of this interview isn't being recorded. ${messageOf(error)}`, fatal: false })
    }
    async function record(startedAt: number) {
      const { keepRecordings } = await window.hotseat.settings()
      if (!keepRecordings || over) return
      recorder = createRecorder(startedAt, (sound) => void window.hotseat.addToRecording(sessionId, sound).catch(unrecorded), unrecorded)
    }

    if (host.current) {
      const mine = createPad(host.current, name ?? 'Your interviewer', {
        edit: session.edit,
        addFile: session.addFile,
        typed: session.typed,
        changed: () => setFiles(mine.view()),
      })
      pad.current = mine
    }

    if (own.current) reader.current = createReader(own.current, (open) => setReading((now) => ({ ...now, open })))

    const stop = onUpdate((update) => {
      switch (update.type) {
        case 'audio':
          return player.push(update.utteranceId, update.pcm)
        case 'audio_end':
          return player.end(update.utteranceId)
        case 'audio_stop':
          recorder?.cut()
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
          record(performance.now()).catch(unrecorded)
          pad.current?.load(update.files, update.open)
          if (update.own) {
            reader.current?.load(update.own)
            setReading((now) => ({ ...now, paths: Object.keys(update.own!).sort() }))
          }
          break
        case 'shown':
          reader.current?.mark(update)
          return setReading((now) => ({ ...now, asked: update }))
        case 'statement':
          // What they are being asked now matters more than what was said.
          setTranscript(false)
          if (narrow()) setHelping(false)
          break
        case 'run_started':
          printOutput(null)
          break
      }
      // The time that is left is counted from here with a clock that can't be set.
      dispatch(update.type === 'started' ? { ...update, at: performance.now() } : update)
      assistant.hear(update)
    })
    listen((pcm) => {
      // Silence instead of nothing, so that the last thing they said still ends.
      const heard = muted.current ? new Uint8Array(pcm.length) : pcm
      session.hear(heard)
      meter.current?.style.setProperty('--level', loudness(heard).toFixed(2))
      recorder?.you(heard)
    })
    session.start().catch((error) => setFailed(messageOf(error)))

    return () => {
      over = true
      stop()
      listen(() => {})
      void recorder?.stop()
      player.stop()
      pad.current?.dispose()
      pad.current = null
      reader.current?.dispose()
      reader.current = null
    }
  }, [])

  function switchMic() {
    muted.current = micOn
    setMicOn(!micOn)
  }
  function run() {
    if (state.running) window.hotseat.session.stopRun()
    else window.hotseat.session.run()
    pad.current?.focus()
  }
  function end() {
    // Or a line that the interviewer is in the middle of would be graded like that.
    pad.current?.stopTyping()
    window.hotseat.session.end()
  }
  const canRun = writes && state.startedAt !== null
  // On a Mac, Ctrl+Enter opens a system menu, so Cmd+Enter works too. Option+Z types this letter.
  useShortcut((event) => (event.ctrlKey || event.metaKey) && event.key === 'Enter', () => canRun && run())
  function undoTheirs() {
    pad.current?.undoTheirs()
    pad.current?.focus()
  }
  function goToTheirs() {
    pad.current?.goToTheirs()
    pad.current?.focus()
  }
  useShortcut((event) => event.altKey && !event.ctrlKey && ['z', 'ω'].includes(event.key.toLowerCase()), undoTheirs)
  // In the code, Tab is a tab, so without a mouse there has to be another way out of it, and back.
  useShortcut(
    (event) => event.key === 'F6',
    () => (bar.current?.contains(document.activeElement) && pad.current ? pad.current.focus() : bar.current?.querySelector<HTMLElement>('button:enabled')?.focus()),
  )

  if (failed) {
    return (
      <Split
        nav={<Nav at="home" />}
        side={
          <>
            <Floor>
              <MyChair />
            </Floor>
            <Slab title="Back to interviews" onClick={onNeverStarted} />
          </>
        }
      >
        <Title>The interview couldn't start</Title>
        <div className="pad lead">
          <Problems list={[failed]} />
        </div>
      </Split>
    )
  }

  const doing = files.typing && state.doing !== 'speaking' ? 'typing' : state.doing
  const presence = { doing, name, mic: trouble.mic?.broken ? 'gone' : micOn ? 'on' : 'off' } as const
  const time = { startedAt: state.startedAt, minutes: state.minutes }
  const lines = { said: state.said, hearing: state.hearing, persona, name }

  return (
    <div className="session">
      <LeftBar {...time} />
      <header className="session-bar" ref={bar}>
        <div className="session-note">
          {(writes || draws) && !shown && <p className="muted">The problem is only spoken. Ask to hear it again.</p>}
          <Troubles problem={state.problem} onDismiss={() => dispatch({ type: 'dismissed' })} />
        </div>
        {writes || draws || card.own ? <Across {...presence} persona={persona} onMic={switchMic} meter={meter} /> : <MicSwitch mic={presence.mic} onClick={switchMic} />}
        <div className="session-do">
          <Left {...time} />
          <button className="btn" aria-pressed={transcript} onMouseDown={keepFocus} onClick={() => openTranscript(!transcript)}>
            Transcript
          </button>
          <EndButton onEnd={end} />
        </div>
      </header>

      {card.own && (
        <div className={transcript ? 'desk with-left' : 'desk'}>
          {transcript && (
            <div className="desk-left with-transcript">
              <Transcript {...lines} />
            </div>
          )}
          <div className="work reading">
            <Asked {...reading} name={name} onBack={() => reader.current?.back()} />
            <div className="work-code">
              <FileList paths={reading.paths} open={reading.open} onOpen={(path) => reader.current?.open(path)} />
              <div className="work-editor" ref={own} />
            </div>
          </div>
        </div>
      )}

      {!writes && !draws && !card.own && (
        <div className={transcript ? 'talk with-transcript' : 'talk'}>
          {/* The light is on whoever has the floor. */}
          <div className="talk-room">
            <div className={isTheirTurn(doing) ? 'spot' : 'spot on'}>
              <Meter meter={meter} off={presence.mic !== 'on'} />
            </div>
            <WallClock {...time} />
            <div className={isTheirTurn(doing) ? 'spot on' : 'spot'}>
              <Chair persona={persona} is={isTheirTurn(doing) ? 'live' : 'quiet'} />
            </div>
          </div>
          <div className="talk-floor">
            <b>You</b>
            <p className="muted">No code in this one. It's all out loud.</p>
            <Sign {...presence} />
          </div>
          {transcript && <Transcript {...lines} />}
        </div>
      )}

      {draws && (
        <div className={shown || transcript ? 'desk with-left' : 'desk'}>
          {(shown || transcript) && (
            <div className={transcript ? 'desk-left with-transcript' : 'desk-left'}>
              {shown && <Statement parts={state.parts} />}
              {transcript && <Transcript {...lines} onBack={shown ? () => setTranscript(false) : undefined} />}
            </div>
          )}
          {state.startedAt !== null && <Whiteboard onDraw={window.hotseat.session.draw} />}
        </div>
      )}

      {writes && (
        <div className={`desk ${shown || transcript ? 'with-left' : ''} ${helping ? 'with-assistant' : ''}`}>
          {(shown || transcript) && (
            <div className={transcript ? 'desk-left with-transcript' : 'desk-left'}>
              {shown && <Statement parts={state.parts} />}
              {transcript && <Transcript {...lines} onBack={shown ? () => setTranscript(false) : undefined} />}
            </div>
          )}
          <div className="work">
            <div className="work-bar">
              <NewFile
                paths={files.paths}
                open={files.open}
                onAdd={(path) => pad.current?.addFile(path)}
                onCancel={() => pad.current?.focus()}
              />
              <div className="work-run">
                {files.unseen ? (
                  <button className="txt" title="Go there" onMouseDown={keepFocus} onClick={goToTheirs}>
                    {name ?? 'The interviewer'} {files.typing ? 'is typing' : 'typed'}{' '}
                    {files.unseen.path ? (
                      <>
                        in <code>{files.unseen.path}</code>
                      </>
                    ) : (
                      `further ${files.unseen.up ? 'up' : 'down'}`
                    )}
                  </button>
                ) : (
                  files.canUndoTheirs && (
                    <button className="txt" onMouseDown={keepFocus} onClick={undoTheirs}>
                      Undo what {name ?? 'they'} typed <kbd>{MAC ? 'Option+Z' : 'Alt+Z'}</kbd>
                    </button>
                  )
                )}
                {card.assistant && (
                  <button className="btn" aria-pressed={helping} onClick={() => setHelping(!helping)}>
                    Assistant
                  </button>
                )}
                <button className="btn main" disabled={!canRun} onClick={run}>
                  {state.running ? 'Stop' : 'Run'} <kbd>{MAC ? 'Cmd+Enter' : 'Ctrl+Enter'}</kbd>
                </button>
              </div>
            </div>
            <div className="work-code">
              {files.paths.length > 1 && <FileList paths={files.paths} open={files.open} onOpen={(path) => pad.current?.show(path)} />}
              <div className="work-editor" ref={host} />
            </div>
            <Output text={output} running={state.running} result={state.result} />
          </div>
          {card.assistant && <AssistantPanel assistant={assistant} ready={state.startedAt !== null} hidden={!helping} />}
        </div>
      )}
    </div>
  )
}

// Which lines they are on about, and the way back to them.
function Asked({ open, asked, name, onBack }: { open: string | null; asked: Lines | null; name: string | null; onBack(): void }) {
  const who = name ?? 'Your interviewer'
  return (
    <div className="work-bar">
      {asked ? (
        <>
          <span className="work-asked">
            {who} is asking about <code>{asked.path}</code>, {asked.first === asked.last ? `line ${asked.first}` : `lines ${asked.first} to ${asked.last}`}
          </span>
          <button className="txt" onMouseDown={keepFocus} onClick={onBack}>
            {open === asked.path ? 'Back to those lines' : 'Go there'}
          </button>
        </>
      ) : (
        <p className="muted">Your code, to read only. When {who} brings up a part of it, it opens here.</p>
      )}
    </div>
  )
}

type Time = { startedAt: number | null; minutes: number }

// Seconds left, or null before it starts. Only what shows it is drawn again as it changes.
function useLeft({ startedAt, minutes }: Time) {
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(performance.now()), 500)
    return () => clearInterval(timer)
  }, [])
  return startedAt === null ? null : Math.max(0, minutes * 60 - Math.max(0, Math.floor((now - startedAt) / 1000)))
}

function LeftBar(time: Time) {
  const left = useLeft(time)
  return left === null ? <TimeBar left={1} total={1} /> : <TimeBar left={left} total={time.minutes * 60} />
}

function Left(time: Time) {
  const left = useLeft(time)
  return left === null ? null : <TimeLeft left={left} />
}

// The wedge is what is left of an hour, the way it would look on a clock on the wall.
function WallClock(time: Time) {
  const left = useLeft(time) ?? time.minutes * 60
  return <i className="disc wall-clock" style={{ '--full': Math.min(1, left / 3600) } as CSSProperties} aria-hidden="true" />
}

const NEWS_MS = 15_000

// What is wrong with the microphone or the speakers, until it is over. That another device has taken
// over is only worth knowing for a moment.
function useSoundTrouble() {
  const { mic, speaker } = useTrouble()
  const [read, setRead] = useState<string | null>(null)
  const news = mic && !mic.broken ? mic.message : null
  useEffect(() => {
    if (!news) return setRead(null)
    const timer = setTimeout(() => setRead(news), NEWS_MS)
    return () => clearTimeout(timer)
  }, [news])
  if (mic?.broken) return `They can't hear you. ${mic.message}`
  if (speaker?.broken) return `You can't hear them. ${speaker.message}`
  return news === read ? null : news
}

// It hangs over what is below it, so that nothing moves when it comes or goes.
function Troubles({ problem, onDismiss }: { problem: string | null; onDismiss(): void }) {
  const sound = useSoundTrouble()
  if (!sound && !problem) return null
  return (
    <Trouble>
      {sound && <p>{sound}</p>}
      {problem && (
        <>
          <p>{problem}</p>
          <button className="txt" onMouseDown={keepFocus} onClick={onDismiss}>
            Dismiss
          </button>
        </>
      )}
    </Trouble>
  )
}

function EndButton({ onEnd }: { onEnd(): void }) {
  const [asking, setAsking] = useState(false)
  const [ending, setEnding] = useState(false)
  const from = useRef<Element | null>(null)
  function open() {
    from.current = document.activeElement
    setAsking(true)
  }
  // Whoever goes back to work goes back to where they were, which is mostly the code.
  function close() {
    setAsking(false)
    if (from.current instanceof HTMLElement) from.current.focus()
  }
  useShortcut((event) => event.key === 'Escape', close, asking)
  return (
    <div className="end" onBlur={(event) => leaves(event) && setAsking(false)}>
      <button className="btn" aria-expanded={asking} disabled={ending} onMouseDown={keepFocus} onClick={asking ? close : open}>
        {ending ? 'Ending' : 'End interview'}
      </button>
      {asking && (
        <div className="end-ask" role="dialog" aria-label="End interview">
          <p>End now? You'll be graded on what you have said and written so far.</p>
          <div className="buttons">
            <button
              className="btn main"
              onClick={() => {
                setEnding(true)
                setAsking(false)
                onEnd()
              }}
            >
              End and grade
            </button>
            <button className="btn" autoFocus onClick={close}>
              Keep going
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function Statement({ parts }: { parts: string[] }) {
  const newest = useRef<HTMLElement>(null)
  useEffect(() => {
    if (parts.length > 1) newest.current?.scrollIntoView({ block: 'start' })
  }, [parts.length])
  return (
    <div className="statement" tabIndex={0} role="region" aria-label="The problem">
      {parts.length === 0 && <p className="muted">The problem shows up here once the interviewer has introduced it.</p>}
      {parts.map((markdown, index) => (
        <section key={index} ref={index === parts.length - 1 ? newest : undefined}>
          <h2>{index === 0 ? 'The problem' : `Part ${index + 1}`}</h2>
          <TextOnly>{markdown}</TextOnly>
        </section>
      ))}
    </div>
  )
}

type TranscriptProps = Pick<State, 'said' | 'hearing'> & { persona: string | null; name: string | null; onBack?(): void }

function Transcript({ said, hearing, persona, name, onBack }: TranscriptProps) {
  const box = useRef<HTMLDivElement>(null)
  const following = useRef(true)
  // Before the browser reports any scrolling. A new line would otherwise look like someone having
  // scrolled up from it, and the transcript would stop following.
  useLayoutEffect(follow, [said, hearing])
  useEffect(() => {
    const sized = new ResizeObserver(follow)
    sized.observe(box.current!)
    return () => sized.disconnect()
  }, [])
  function follow() {
    if (following.current && box.current) box.current.scrollTop = box.current.scrollHeight
  }
  return (
    <section className="transcript" aria-label="Transcript">
      <header>
        <h2>Transcript</h2>
        {onBack && (
          <button className="txt" onMouseDown={keepFocus} onClick={onBack}>
            Back to the problem
          </button>
        )}
      </header>
      <div
        className="transcript-lines"
        tabIndex={0}
        ref={box}
        onScroll={({ currentTarget: at }) => (following.current = at.scrollHeight - at.scrollTop - at.clientHeight < 40)}
      >
        {said.length === 0 && !hearing && <p className="muted">Nothing has been said yet.</p>}
        {said.map(({ id, who, text, at }) => (
          <div key={id} className="said">
            {who === 'you' ? <MyChair /> : <Chair persona={persona} is="live" />}
            <div>
              <b>{who === 'you' ? 'You' : (name ?? 'Your interviewer')}</b> <span className="muted">{clock(at / 1000)}</span>
              <p>{text}</p>
            </div>
          </div>
        ))}
        {hearing && (
          <div className="said">
            <MyChair />
            <div>
              <b>You</b>
              <p className="muted">{hearing}</p>
            </div>
          </div>
        )}
      </div>
    </section>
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

type NewFileProps = { paths: string[]; open: string | null; onAdd(path: string): void; onCancel(): void }

function NewFile({ paths, open, onAdd, onCancel }: NewFileProps) {
  const [name, setName] = useState<string | null>(null)
  const problem = name ? nameProblem(name, paths) : null
  if (name === null) {
    return (
      <>
        {/* With more than one, the list already says which is open. */}
        {paths.length === 1 && <code>{open}</code>}
        <button className="txt" disabled={!open} onClick={() => setName('')}>
          Add a file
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
        className="entry"
        autoFocus
        aria-label="Name of the new file"
        placeholder="File name"
        spellCheck={false}
        value={name}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return
          setName(null)
          onCancel()
        }}
        onBlur={() => !name && setName(null)}
      />
      <button className="btn" disabled={!name || problem !== null}>
        Add
      </button>
      {problem && <p className="wrong">{problem}</p>}
    </form>
  )
}

function nameProblem(name: string, paths: string[]) {
  // On a Mac, names that differ only in capitals are one file.
  if (paths.some((path) => path.toLowerCase() === name.toLowerCase())) return 'That file is already there.'
  // The same name for a file and a folder could never be built.
  const file = paths.find((path) => name.startsWith(`${path}/`))
  if (file) return `${file} is a file, so it can't be a folder too.`
  if (paths.some((path) => path.startsWith(`${name}/`))) return `${name} is a folder, so it can't be a file too.`
  const plain = name.split('/').every((part) => /^[\w.+-]+$/.test(part) && !/^\.+$/.test(part))
  return plain ? null : 'Use letters, digits, dots, dashes and / for folders.'
}

function Output({ text, running, result }: { text: string; running: boolean; result: RunResult | null }) {
  const box = useRef<HTMLPreElement>(null)
  const panel = useRef<HTMLElement>(null)
  const { height, handle } = useHeight(panel)
  // In pieces, because only those on the screen are laid out. A hundred thousand lines at once
  // hold up the whole window.
  const pieces = useMemo(() => text.match(/(?:[^\n]*\n){1,200}|[^\n]+$/g) ?? [], [text])

  useEffect(() => {
    const pre = box.current
    if (!pre) return
    pre.scrollTop = result?.phase === 'build' ? 0 : pre.scrollHeight
    if (!result || result.ok) return
    // A compiler can print pages of warnings before the first error. A sanitizer says what went
    // wrong first and prints a long dump of memory after it.
    const wrong = text.search(result.phase === 'build' ? /^.*\berror: /m : /^==\d+==ERROR: /m)
    if (wrong < 0) return
    let before = 0
    const piece = pieces.findIndex(({ length }) => (before += length) > wrong)
    const line = document.createRange()
    line.setStart(pre.children[piece]!.firstChild!, wrong - before + pieces[piece]!.length)
    pre.scrollTop += line.getBoundingClientRect().top - pre.getBoundingClientRect().top
  }, [text, result])

  if (!running && !result && !text) {
    return (
      <section className="output">
        <header>
          <h2>Output</h2>
          <span className="muted">Run builds your code and shows what it prints.</span>
        </header>
      </section>
    )
  }
  return (
    <section className="output open" ref={panel} style={{ height }}>
      <header {...handle}>
        <h2>Output</h2>
        <span role="status">{running ? 'Building and running' : result && verdict(result)}</span>
        <span className="output-grip" role="separator" aria-label="Height of the output" aria-orientation="horizontal" tabIndex={0} />
      </header>
      <pre ref={box}>
        {pieces.map((piece, i) => (
          <div key={i}>{piece}</div>
        ))}
      </pre>
    </section>
  )
}

const LEAST = 90
const STEP = 24

// Dragged by its header, or moved with the arrow keys. It stays the size it was left at, also next time.
function useHeight(panel: RefObject<HTMLElement | null>) {
  const [height, setHeight] = useState<number | undefined>(() => Number(localStorage.getItem('output-height')) || undefined)
  const grabbed = useRef(0)
  const now = () => panel.current?.offsetHeight ?? 0

  function change(wanted: number) {
    // Some lines of code always stay in view.
    const most = (panel.current?.parentElement?.offsetHeight ?? innerHeight) - 200
    const next = Math.round(Math.max(LEAST, Math.min(most, wanted)))
    setHeight(next)
    localStorage.setItem('output-height', String(next))
  }

  const handle = {
    onMouseDown: keepFocus,
    onPointerDown(event: PointerEvent<HTMLElement>) {
      event.currentTarget.setPointerCapture(event.pointerId)
      grabbed.current = now() + event.clientY
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) change(grabbed.current - event.clientY)
    },
    onKeyDown(event: KeyPress) {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
      event.preventDefault()
      change(now() + (event.key === 'ArrowUp' ? STEP : -STEP))
    },
  }
  return { height, handle }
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

// For a mouse on a button next to the code: what is typed next still goes into the code.
const keepFocus = (event: MouseEvent) => event.preventDefault()

const leaves = ({ currentTarget, relatedTarget }: FocusEvent) => relatedTarget !== null && !currentTarget.contains(relatedTarget)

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
      // Held down a moment too long, it would run the code, stop it and run it again.
      if (!event.repeat) latest.current.act()
    }
    window.addEventListener('keydown', pressed, true)
    return () => window.removeEventListener('keydown', pressed, true)
  }, [on])
}
