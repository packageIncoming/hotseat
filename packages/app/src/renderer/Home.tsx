import type { PackCard } from '@hotseat/core'
import { useEffect, useState, type CSSProperties } from 'react'
import type { ListedPack, PackEntry, PastSession } from '../shared/api.ts'
import { Choices, Length, Nav, Nothing, PickRow, Plan, Split, Title } from './look/index.ts'
import { LANGUAGES, stepsFor } from './make/choices.ts'
import { useElapsed, useMaking } from './make/useMaking.ts'
import { whereItIs } from './onsite/index.ts'
import { Problems, messageOf } from './parts.tsx'
import { dayOf } from './report/when.ts'
import { RematchSwitch } from './rematch/index.ts'
import { DueToday } from './schedule/index.ts'
import { useToday } from './useToday.ts'
import { PickInterviewer, StartSlab, useStart, type Opened } from './start/index.ts'
import './home.css'

export const TYPES: Record<PackCard['type'], string> = {
  coding: 'Coding',
  technical: 'Technical, no code',
  repo: 'In a repo',
  behavioral: 'Behavioral',
  design: 'System design',
}
const LEVELS: Record<PackCard['difficulty'], string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' }

export type { Opened }

// From this many on, the list can be narrowed to one kind.
const MANY = 10

// Null is a surprise. Left out means that nothing was picked, so Home does it.
export type Picked = { packId?: string | null; personaId?: string | null; rematch?: boolean }

type Props = {
  picked: Picked
  onPick(picked: Picked): void
  onMake(): void
  onLeetcode(): void
  onProjects(): void
  onPersonas(): void
  onSessions(): void
  onReport(sessionId: string): void
  onOnsite(): void
  // One that has begun.
  onDay(onsiteId: string): void
  onOpened(opened: Opened): void
}

export function Home({ picked, onPick, onMake, onLeetcode, onProjects, onPersonas, onSessions, onReport, onOnsite, onDay, onOpened }: Props) {
  const { packs, packsDir, past, problems, reload } = useLists()
  const { opening, problems: notStarted, start, cancel } = useStart(onOpened)

  const cards = packs?.flatMap((entry) => entry.card ?? []) ?? []
  const refused = packs?.flatMap((entry) => (entry.card ? [] : entry)) ?? []
  const first = past?.length === 0
  // Something is always picked, so that one press starts it: what they picked, the easiest one the
  // very first time, and a surprise after that.
  const card = cards.find(({ id }) => id === picked.packId) ?? (cards.length === 1 || (first && picked.packId !== null) ? easiest(cards) : undefined)
  const surprise = !card && past !== null && cards.length > 1
  const { personaId } = picked
  const going = past?.find(({ onsite }) => onsite?.open)
  const toOnsite = going ? () => onDay(going.id) : onOnsite
  const missing = [!card && !surprise && 'an interview', personaId === undefined && 'an interviewer'].filter((one) => one !== false)

  return (
    <Split
      nav={<Nav at="home" />}
      side={
        <>
          <PickInterviewer
            picked={personaId}
            onPick={(id) => onPick({ ...picked, personaId: id })}
            onAdd={onPersonas}
            disabled={opening}
          >
            <RematchSwitch on={picked.rematch ?? false} onChange={(rematch) => onPick({ ...picked, rematch })} disabled={opening} />
          </PickInterviewer>
          <StartSlab
            missing={missing}
            expect={card ? whatToExpect(card) : surprise ? 'You find out what it was in the report. The interviewer starts talking right away, and you answer out loud.' : null}
            onStart={() => void start(() => window.hotseat.open(card?.id ?? null, personaId!, picked.rematch ?? false))}
            opening={opening}
            doing="Checking your microphone, your keys and the interview. The first time you use one, its own answers are built and tested too, which can take a minute."
            onCancel={cancel}
            problems={notStarted}
          />
        </>
      }
    >
      <Title
        right={
          <div className="buttons home-ways">
            <button className="btn" disabled={opening} onClick={toOnsite}>
              Full onsite
            </button>
            <button className="btn" disabled={opening} onClick={onLeetcode}>
              LeetCode problem
            </button>
            <button className="btn" disabled={opening} onClick={onProjects}>
              Your own projects
            </button>
            <button className="btn" disabled={opening} onClick={onMake}>
              Make your own
            </button>
          </div>
        }
      >
        Pick an interview
      </Title>
      <div className="home">
        {problems.length > 0 && (
          <div className="pad home-problems">
            <Problems list={problems} />
          </div>
        )}
        {going?.onsite && (
          <div className="home-making">
            <div>
              <h3>Your onsite isn't over</h3>
              <small>{whereItIs(going.onsite)}</small>
            </div>
            <button className="btn main" disabled={opening} onClick={() => onDay(going.id)}>
              Pick it up
            </button>
          </div>
        )}
        <DueToday
          disabled={opening || personaId === undefined}
          onStart={(open) => void start(() => open(personaId!, picked.rematch ?? false))}
          onGet={(kind) => (kind === 'leetcode' ? onLeetcode() : kind === 'onsite' ? toOnsite() : kind === 'projects' ? onProjects() : onMake())}
        />
        <MakingRow disabled={opening} onOpen={onMake} onPick={(packId) => onPick({ ...picked, packId })} onAdded={reload} />
        <Interviews
          cards={cards}
          picked={card?.id ?? (surprise ? null : undefined)}
          onPick={(packId) => onPick({ ...picked, packId })}
          disabled={opening}
        />
        {refused.map(({ id, problems }) => (
          <details key={id} className="refused">
            <summary>
              <code>{id}</code> can't be used, {problems.length === 1 ? '1 problem' : `${problems.length} problems`}
            </summary>
            <Problems list={problems} />
          </details>
        ))}
        {packs && cards.length === 0 && (
          <Nothing title="No interviews yet">
            <p>
              Make your own, or put one in <code>{packsDir}</code>.
            </p>
          </Nothing>
        )}
        {first && <HowItGoes />}
        {packs && cards.length > 0 && packsDir && (
          <p className="pad home-folder">
            Interviews are folders in <code>{packsDir}</code>.
          </p>
        )}
      </div>
      {past && past.length > 0 && <Past sessions={past} onOpen={({ id, onsite }) => (onsite ? onDay(id) : onReport(id))} onAll={onSessions} />}
    </Split>
  )
}

function useLists() {
  const [packs, setPacks] = useState<PackEntry[] | null>(null)
  const [packsDir, setPacksDir] = useState('')
  const [past, setPast] = useState<PastSession[] | null>(null)
  const [problems, setProblems] = useState<string[]>([])

  const failed = (error: unknown) => {
    const message = messageOf(error)
    setProblems((list) => (list.includes(message) ? list : [...list, message]))
  }
  const loadPacks = () => void window.hotseat.packs().then(setPacks, failed)
  const loadPast = () => void window.hotseat.pastSessions().then(setPast, failed)

  // An onsite can be over by now.
  useEffect(loadPast, [useToday()])
  useEffect(() => {
    loadPacks()
    window.hotseat.settings().then((settings) => setPacksDir(settings.packsDir), failed)
    window.hotseat.troubles().then((found) => found.forEach(failed), failed)
    // Someone who just put a pack in the folder comes back to this window and expects to see it.
    window.addEventListener('focus', loadPacks)
    return () => window.removeEventListener('focus', loadPacks)
  }, [])

  const grading = past?.some((session) => session.grading) ?? false
  useEffect(() => {
    if (!grading) return
    const timer = setInterval(loadPast, 3000)
    // A report gives an interview its name.
    return () => {
      clearInterval(timer)
      loadPacks()
    }
  }, [grading])

  return { packs, packsDir, past, problems, reload: loadPacks }
}

const HARDNESS = { easy: 0, medium: 1, hard: 2 }
const byEase = (a: ListedPack, b: ListedPack) => HARDNESS[a.difficulty] - HARDNESS[b.difficulty] || a.minutes - b.minutes
const easiest = (cards: ListedPack[]) => cards.toSorted(byEase)[0]

// Without names, what is alike belongs together.
const KINDS = Object.keys(TYPES)
const byKind = (a: ListedPack, b: ListedPack) =>
  KINDS.indexOf(a.type) - KINDS.indexOf(b.type) || (a.language ?? '').localeCompare(b.language ?? '') || byEase(a, b)

type InterviewsProps = {
  cards: ListedPack[]
  picked: string | null | undefined
  onPick(packId: string | null): void
  disabled: boolean
}

function Interviews({ cards, picked, onPick, disabled }: InterviewsProps) {
  const [kind, setKind] = useState<PackCard['type'] | 'all'>('all')
  if (cards.length === 0) return null
  const kinds = (Object.keys(TYPES) as PackCard['type'][]).filter((type) => cards.some((card) => card.type === type))
  const narrow = cards.length >= MANY && kinds.length > 1
  const shown = cards.filter(({ type }) => !narrow || kind === 'all' || type === kind).sort(byKind)
  const fresh = shown.filter(({ title }) => title === null)
  const done = shown.filter(({ title }) => title !== null)

  const rows = (list: ListedPack[]) =>
    list.map((card) => (
      <PickRow key={card.id} name="interview" checked={card.id === picked} disabled={disabled} onPick={() => onPick(card.id)}>
        <Plan {...card} />
        <div className="home-what">
          <h3>{card.title ?? kindOf(card)}</h3>
          <small>{card.projects ? howOf(card) : card.title ? `${kindOf(card)}, ${lower(howOf(card))}` : card.about ? `You asked for “${card.about}”` : howOf(card)}</small>
        </div>
        <span>{LEVELS[card.difficulty]}</span>
        <Length minutes={card.minutes} />
        {done.length > 0 && <span className="home-last muted">{card.lastScore !== null && `${card.lastScore.toFixed(1)} last time`}</span>}
      </PickRow>
    ))

  return (
    <>
      {narrow && (
        <div className="pad home-kinds">
          <Choices<PackCard['type'] | 'all'>
            label="Kind of interview"
            hideLabel
            fit
            value={kind}
            onChange={setKind}
            options={[{ value: 'all', label: `All ${cards.length}` }, ...kinds.map((type) => ({ value: type, label: SHORT[type] }))]}
          />
        </div>
      )}
      <div
        className="list"
        role="radiogroup"
        aria-label="Interview"
        style={{ '--columns': `60px minmax(0, 1fr) 62px 118px${done.length > 0 ? ' 112px' : ''}` } as CSSProperties}
      >
        {cards.length > 1 && (
          <PickRow name="interview" checked={picked === null} disabled={disabled} onPick={() => onPick(null)}>
            <span className="home-any" aria-hidden="true">
              ?
            </span>
            <div className="home-any-words">
              <h3>Surprise me</h3>
              <small>Any of these. You find out what it was in the report.</small>
            </div>
          </PickRow>
        )}
        {fresh.length > 0 && done.length > 0 && <h2 className="list-head">New to you</h2>}
        {rows(fresh)}
        {done.length > 0 && <h2 className="list-head">Done before</h2>}
        {rows(done)}
      </div>
    </>
  )
}

const SHORT: Record<PackCard['type'], string> = { coding: 'Coding', technical: 'Technical', repo: 'In a repo', behavioral: 'Behavioral', design: 'System design' }

function kindOf({ type, projects, language }: PackCard) {
  if (projects) return 'Your projects'
  if (type === 'technical' || type === 'behavioral' || type === 'design') return TYPES[type]
  const name = language ? LANGUAGES[language] : null
  if (type === 'repo') return name ? `In a ${name} repo` : 'In a repo'
  return name ? `Coding in ${name}` : 'Coding'
}

function howOf({ type, statement, pair, assistant }: PackCard) {
  if (type === 'technical') return 'Questions and answers, out loud'
  if (type === 'behavioral') return "Things you've done, out loud"
  if (type === 'design') return 'On a whiteboard, out loud'
  return `${statement === 'shown' ? 'Problem on screen' : 'Spoken only'}${pair ? ', pairing' : ''}${assistant ? ', AI assistant' : ''}`
}

const lower = (text: string) => text[0]!.toLowerCase() + text.slice(1)

function whatToExpect({ type, projects, statement, pair, assistant }: PackCard) {
  const shown = statement === 'shown'
  const work = {
    coding: shown ? 'The problem is on screen and you write the code.' : 'The problem is only spoken, never shown, and you write the code.',
    repo: shown ? 'You work in a small codebase, with the task on screen.' : 'You work in a small codebase, and the task is only spoken.',
    technical: "It's all questions and answers, with no code to write.",
    behavioral: `It's all questions about ${projects ? "what you've built" : "things you've done"}, with no code to write.`,
    design: 'You design a system out loud and draw it on a whiteboard that they can see. There is no code to write.',
  }[type]
  return `${work} The interviewer starts talking right away${pair ? ' and may type in your file too' : ''}. You answer out loud.${assistant ? " There's an AI assistant that you type to, and how you use it counts." : ''}`
}

type MakingRowProps = { disabled: boolean; onOpen(): void; onPick(packId: string): void; onAdded(): void }

// While one is being made it says so, and it says when that one is ready.
function MakingRow({ disabled, onOpen, onPick, onAdded }: MakingRowProps) {
  const making = useMaking()
  const result = making?.result
  const id = result?.ok ? result.id : null
  useEffect(() => {
    if (id) onAdded()
  }, [id])
  if (!making) return null

  const dismiss = () => void window.hotseat.dismissMaking()
  const step = stepsFor(making.request.type, making.fromFiles).find(({ covers }) => covers.includes(making.step))
  return (
    <div className="home-making" role="status">
      <div>
        <h3>{!result ? 'Making your interview' : result.ok ? 'Your new interview is ready' : "Your interview couldn't be made"}</h3>
        {!result && (
          <small>
            {step?.doing}, <span aria-hidden="true"><Elapsed since={making.startedAt} /></span>
          </small>
        )}
      </div>
      <div className="buttons">
        {result?.ok ? (
          <button
            className="btn main"
            disabled={disabled}
            onClick={() => {
              dismiss()
              onPick(result.id)
            }}
          >
            Pick it
          </button>
        ) : (
          <button className="btn" disabled={disabled} onClick={onOpen}>
            {result ? 'See why' : 'See how far it is'}
          </button>
        )}
        {result && (
          <button className="txt" onClick={dismiss}>
            Dismiss
          </button>
        )}
      </div>
    </div>
  )
}

const Elapsed = ({ since }: { since: string }) => <>{useElapsed(since)} so far</>

const HowItGoes = () => (
  <section className="pad home-how">
    <h2>How it goes</h2>
    <ul>
      <li>The interviewer speaks first and hears you the whole time. Wear headphones, so it doesn't hear itself.</li>
      <li>Think out loud. It watches your code, and answers when you ask it something.</li>
      <li>When you finish a part, say that you're done. Code that works doesn't move you on by itself.</li>
      <li>It ends when time is up, or when you end it. Your score and report take a minute or two.</li>
    </ul>
  </section>
)

function Past({ sessions, onOpen, onAll }: { sessions: PastSession[]; onOpen(session: Pick<PastSession, 'id' | 'onsite'>): void; onAll(): void }) {
  return (
    <section className="home-past">
      <header>
        <h2>Past sessions</h2>
        <button className="txt" onClick={onAll}>
          {sessions.length > 3 ? `See all ${sessions.length}` : 'See them all'}
        </button>
      </header>
      <ul>
        {sessions.slice(0, 3).map(({ id, packTitle, type, date, graded, score, grading, onsite }) => (
          <li key={id}>
            <button onClick={() => onOpen({ id, onsite })}>
              {score !== null && <b>{score.toFixed(1)}</b>}
              <span>
                <span className="home-past-title">{packTitle ?? (onsite ? 'Full onsite' : type ? TYPES[type] : 'Interview')}</span>
                <small>
                  {dayOf(date)}
                  {score === null && (graded ? ', no score' : grading ? ', being graded' : onsite?.open ? ', not over' : ', not graded')}
                </small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
