import type { LeetcodeLanguage, Problem, Setup } from '@hotseat/core'
import { useEffect, useState } from 'react'
import type { LeetcodeAccount, LeetcodeList } from '../../shared/leetcode.ts'
import { Chair, Choices, Field, Floor, MyChair, Nav, Slab, Split, Title } from '../look/index.ts'
import { Problems, messageOf } from '../parts.tsx'
import { RematchSwitch } from '../rematch/index.ts'
import { PickInterviewer, StartSlab, useStart, type Opened } from '../start/index.ts'
import { LANGUAGES, LENGTHS, USUAL, count, keep, lastKept, type By, type Kept } from './choices.ts'
import { ConnectForm, useConnect } from './Connect.tsx'
import { DrawOne } from './DrawOne.tsx'
import { Find } from './Find.tsx'
import { setAccount, useAccount } from './useAccount.ts'
import './leetcode.css'

type Props = {
  // Null is a surprise. Undefined means that nobody is picked yet.
  personaId: string | null | undefined
  onPersona(personaId: string | null): void
  rematch: boolean
  onRematch(rematch: boolean): void
  // Goes to the interviewers.
  onPersonas(): void
  onOpened(opened: Opened): void
}

export function LeetcodePage(props: Props) {
  const { account, problem, load } = useAccount()
  if (!account) {
    return (
      <Split nav={<Nav at="home" />} side={null}>
        <Title>Pick a LeetCode problem</Title>
        {problem && <Failed problem={problem} onAgain={load} />}
      </Split>
    )
  }
  if (account.session === 'none' || account.session === 'expired') return <ConnectFirst account={account} />
  return <Choose {...props} account={account} onCheck={load} />
}

const Failed = ({ problem, onAgain }: { problem: string; onAgain(): void }) => (
  <div className="nothing">
    <Problems list={[problem]} />
    <button className="btn" onClick={onAgain}>
      Try again
    </button>
  </div>
)

function ConnectFirst({ account }: { account: LeetcodeAccount }) {
  const form = useConnect(setAccount)
  const slab = form.busy ? (
    <Slab title="Connecting" note="Asking LeetCode if the session works." is="busy" />
  ) : form.ready ? (
    <Slab title="Connect LeetCode" note="Then pick a problem, or have one drawn." form="connect" />
  ) : (
    <Slab title="Connect LeetCode" note="Paste both values first." is="wait" />
  )
  return (
    <Split
      nav={<Nav at="home" />}
      side={
        <>
          <div className="side-top">
            <h2>What it's for</h2>
            <p>
              Pick any problem, or have one drawn by topic, difficulty, acceptance rate and rating. The interviewer gives it to you, watches you
              solve it and asks about it, like in any other interview.
            </p>
            <p className="muted">Nothing else in Hotseat needs LeetCode.</p>
          </div>
          <Floor>
            <MyChair />
            <Chair persona={null} />
          </Floor>
          {slab}
        </>
      }
    >
      <Title>Connect LeetCode</Title>
      <div className="pad leetcode-first">
        <p className="lead">
          {account.session === 'expired'
            ? `The session of ${account.username} has run out. Paste a new one.`
            : "Hotseat gets the problems with your browser's LeetCode session."}
        </p>
        <ConnectForm form={form} id="connect" />
      </div>
    </Split>
  )
}

function useList() {
  const [list, setList] = useState<LeetcodeList | null>(null)
  const [so, setSo] = useState<{ got: number; total: number } | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  function load(again: boolean) {
    setList(null)
    setSo(null)
    setProblem(null)
    window.hotseat.leetcode.list(again).then(setList, (error) => setProblem(messageOf(error)))
  }
  useEffect(() => {
    const stop = window.hotseat.leetcode.onListing(setSo)
    load(false)
    return stop
  }, [])
  return { list, so, problem, load }
}

// How many fit. What it was before stays until the new number is in.
function useCount(filter: Kept['filter'], on: boolean) {
  const [fits, setFits] = useState<number | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    if (!on) return
    let old = false
    const timer = setTimeout(() => {
      setProblem(null)
      window.hotseat.leetcode.count(filter).then(
        (n) => old || setFits(n),
        (error) => old || setProblem(messageOf(error)),
      )
    }, 250)
    return () => {
      old = true
      clearTimeout(timer)
    }
  }, [filter, on])
  return { fits, problem }
}

type ChooseProps = Props & { account: Extract<LeetcodeAccount, { session: 'on' | 'unchecked' }>; onCheck(): void }

function Choose({ personaId, onPersona, rematch, onRematch, onPersonas, onOpened, account, onCheck }: ChooseProps) {
  const [kept, setKept] = useState(lastKept)
  const [picked, setPicked] = useState<Problem | null>(null)
  const { list, so, problem: listProblem, load } = useList()
  const { opening, problems, start, cancel } = useStart(onOpened)
  const drawing = kept.by === 'draw'
  const { fits, problem: countProblem } = useCount(kept.filter, drawing && list !== null)

  function change(part: Partial<Kept>) {
    const next = { ...kept, ...part }
    setKept(next)
    keep(next)
  }

  // What stands in for the start, for as long as there is nothing to start.
  const notYet = listProblem ? (
    <Slab title="No problems yet" note="LeetCode's list has to come in first." is="wait" />
  ) : !list && so ? (
    <Slab title="Getting the list of problems" note={`${count(so.got)} of ${count(so.total)}`} is="busy" counts />
  ) : drawing && fits === 0 ? (
    <Slab title="Nothing fits" note="Take off a topic, or widen a range." is="wait" />
  ) : null

  const missing = [!list || (!drawing && !picked) ? 'a problem' : '', personaId === undefined ? 'an interviewer' : ''].filter(Boolean)
  // The clock is on screen from the start, and an easy one gets less time.
  const hidden = kept.setup.minutes
    ? 'Its name, topic and difficulty stay hidden until the report.'
    : 'Its name and topic stay hidden until the report. The length hints at how hard it is.'
  const expect = drawing
    ? fits !== null && `${fits === 1 ? 'Only one fits.' : `One of the ${count(fits)} that fit.`} ${hidden}`
    : picked && `${picked.number}, ${picked.title}. The interviewer talks first, and you answer out loud.`

  return (
    <Split
      nav={<Nav at="home" />}
      side={
        <>
          <PickInterviewer picked={personaId} onPick={onPersona} onAdd={onPersonas} disabled={opening}>
            <RematchSwitch on={rematch} onChange={onRematch} disabled={opening} />
          </PickInterviewer>
          {notYet ?? (
            <StartSlab
              missing={missing}
              expect={expect}
              onStart={() =>
                void start(() =>
                  window.hotseat.leetcode.open(
                    drawing ? { filter: kept.filter, draw: kept.draw } : { slug: picked!.slug },
                    kept.setup,
                    personaId!,
                    rematch,
                  ),
                )
              }
              opening={opening}
              doing="Reading the problem and working out what to ask. This takes about a minute."
              onCancel={cancel}
              problems={problems}
            />
          )}
        </>
      }
    >
      <Title>Pick a LeetCode problem</Title>
      <div className="leetcode-pick">
        {account.session === 'unchecked' && (
          <p className="pad">
            {account.problem}{' '}
            <button className="txt" onClick={onCheck}>
              Check again
            </button>
          </p>
        )}
        {listProblem ? (
          <Failed
            problem={listProblem}
            onAgain={() => {
              // It may be the session that ran out.
              onCheck()
              load(false)
            }}
          />
        ) : !list ? (
          // Without any progress it is only being read from the disk.
          so && (
            <p className="pad lead">
              LeetCode's problems are coming in, which takes about a minute. The list is kept on this computer and brought up to date once a week.
              You can pick an interviewer in the meantime.
            </p>
          )
        ) : (
          <>
            <div className="pad">
              <Choices<By>
                label="How to pick"
                hideLabel
                fit
                disabled={opening}
                options={[
                  { value: 'find', label: 'Find one' },
                  { value: 'draw', label: 'Have one drawn' },
                ]}
                value={kept.by}
                onChange={(by) => change({ by })}
              />
            </div>
            {/* Hidden and not gone, so that what was typed is still there. */}
            <div hidden={drawing}>
              <Find picked={picked} onPick={setPicked} premium={account.session === 'unchecked' || account.premium} disabled={opening} />
            </div>
            {drawing && (
              <DrawOne
                topics={list.topics}
                filter={kept.filter}
                onFilter={(filter) => change({ filter })}
                draw={kept.draw}
                onDraw={(draw) => change({ draw })}
                disabled={opening}
              />
            )}
            {countProblem && (
              <div className="pad">
                <Problems list={[countProblem]} />
              </div>
            )}
            <p className="pad muted">
              {count(list.total)} problems, as of {new Date(list.fetchedAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}.{' '}
              <button className="txt" disabled={opening} onClick={() => load(true)}>
                Get them again
              </button>
            </p>
          </>
        )}
      </div>
      <SetUp setup={kept.setup} onChange={(setup) => change({ setup })} drawing={drawing} picked={picked} disabled={opening} />
    </Split>
  )
}

type SetUpProps = { setup: Setup; onChange(setup: Setup): void; drawing: boolean; picked: Problem | null; disabled: boolean }

function SetUp({ setup, onChange, drawing, picked, disabled }: SetUpProps) {
  const usual = drawing ? 'Depends on the problem' : picked ? `${USUAL[picked.difficulty]} min, for ${picked.difficulty.toLowerCase()}` : 'Goes by the difficulty'
  return (
    <fieldset className="leetcode-setup" disabled={disabled}>
      <legend className="unseen">How the interview goes</legend>
      <Field label="Language">
        {(props) => (
          <select {...props} value={setup.language} onChange={(event) => onChange({ ...setup, language: event.target.value as LeetcodeLanguage })}>
            {Object.entries(LANGUAGES).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="Length">
        {(props) => (
          <select {...props} value={setup.minutes ?? ''} onChange={(event) => onChange({ ...setup, minutes: Number(event.target.value) || null })}>
            <option value="">{usual}</option>
            {LENGTHS.map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes} min
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="The problem">
        {(props) => (
          <select
            {...props}
            value={setup.statement ?? 'shown'}
            onChange={(event) => onChange({ ...setup, statement: event.target.value as Setup['statement'] })}
          >
            <option value="shown">On screen</option>
            <option value="spoken">Only spoken</option>
          </select>
        )}
      </Field>
    </fieldset>
  )
}
