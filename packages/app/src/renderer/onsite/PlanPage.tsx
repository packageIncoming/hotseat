import { LEAST_ROUNDS, lengthOfDay, MOST_ROUNDS, readyMade, shortOf } from '@hotseat/core/onsite'
import { useEffect, useState } from 'react'
import type { ListedPack, PersonaCard } from '../../shared/api.ts'
import type { OnsitePlan } from '../../shared/onsite.ts'
import { Chair, Choices, Floor, MyChair, Nav, Slab, Split, Title } from '../look/index.ts'
import { Problems, messageOf } from '../parts.tsx'
import { StartSlab, useStart, type Opened } from '../start/index.ts'
import { lasting } from './words.ts'
import './onsite.css'

const BREAKS = [0, 5, 10]

type Round = OnsitePlan['rounds'][number] & { key: number }
type Props = {
  // There are too few of that kind.
  onMake(kind: string): void
  onOpened(opened: Opened): void
}

let keys = 0
const surprise = (kind: string): Round => ({ key: keys++, kind, packId: null, personaId: null })

export function PlanPage(props: Props) {
  const { packs, kinds, personas, problem } = useChoices()
  if (packs && kinds && personas) return <Plan {...props} packs={packs} kinds={kinds} personas={personas} />
  return (
    <Split nav={<Nav at="home" />} side={null}>
      <Title>Full onsite</Title>
      <div className="pad">{problem && <Problems list={[problem]} />}</div>
    </Split>
  )
}

type Choice = { packs: ListedPack[]; kinds: { id: string; name: string }[]; personas: PersonaCard[] }

function Plan({ packs, kinds, personas, onMake, onOpened }: Props & Choice) {
  const list = packs.map(({ id, projects, type, minutes }) => ({ id, kind: projects ? 'projects' : type, minutes }))
  const ready = readyMade(list)
  const possible = (name: string) => ready.find((one) => one.name === name && shortOf(one.kinds.map((kind) => ({ kind })), list).length === 0)
  const [rounds, setRounds] = useState(() => (possible('Final round') ?? possible('Two rounds') ?? ready[1]!).kinds.map(surprise))
  const [breakMinutes, setBreakMinutes] = useState(5)
  const { opening, problems, start, cancel } = useStart(onOpened)
  const nameOf = (kind: string) => kinds.find(({ id }) => id === kind)?.name ?? kind
  const same = ready.find((one) => one.kinds.join() === rounds.map(({ kind }) => kind).join())

  const change = (i: number, part: Partial<Round>) => setRounds(rounds.map((round, at) => (at === i ? { ...round, ...part } : round)))
  const short = shortOf(rounds, list)
  const { least, most } = lengthOfDay(rounds, list, breakMinutes)
  const breaks = rounds.length - 1

  return (
    <Split
      nav={<Nav at="home" />}
      side={
        <>
          <div className="side-top">
            <h2>{short.length > 0 ? 'Your day' : least === most ? lasting(least) : `${lasting(least)} to ${lasting(most)}`}</h2>
            <p>
              {rounds.length} rounds
              {breakMinutes === 0 ? ', with no break between them. ' : ` and ${breaks === 1 ? 'a break' : `${breaks} breaks`} of ${breakMinutes} minutes. `}
              {personas.length < rounds.length
                ? `You have ${personas.length} ${personas.length === 1 ? 'interviewer, so they come' : 'interviewers, so someone comes'} back.`
                : 'Someone else interviews you in each one.'}
            </p>
          </div>
          <Floor>
            <MyChair />
            <div className="onsite-chairs">
              {rounds.map(({ key, personaId }) => (
                <Chair key={key} persona={personaId} />
              ))}
            </div>
          </Floor>
          {short.length > 0 ? (
            <Slab is="wait" title="Not enough interviews" note="Make what is missing, or give a round another kind." />
          ) : (
            <StartSlab
              title="Start the first round"
              missing={[]}
              expect="The rounds come one after the other. How they went comes at the end, all at once."
              onStart={() => void start(() => window.hotseat.onsite.start({ rounds: rounds.map(({ kind, packId, personaId }) => ({ kind, packId, personaId })), breakMinutes }))}
              opening={opening}
              doing="Checking your microphone, your keys and every interview of the day. The first time you use one, its own answers are built and tested too, which can take a minute each."
              onCancel={cancel}
              problems={problems}
            />
          )}
        </>
      }
    >
      <Title>Full onsite</Title>
      <div className="form onsite-plan">
        <Choices
          label="Start from"
          value={same?.name ?? null}
          onChange={(name) => setRounds(ready.find((one) => one.name === name)!.kinds.map(surprise))}
          options={ready.map(({ name, kinds }) => ({ value: name, label: name, note: kinds.map((kind, i) => (i === 0 ? nameOf(kind) : nameOf(kind).toLowerCase())).join(', ') }))}
          disabled={opening}
        />
        <fieldset disabled={opening}>
          <legend className="label">Rounds</legend>
          <ol className="onsite-rounds">
            {rounds.map(({ key, kind, packId, personaId }, i) => (
              <li key={key}>
                <b>{i + 1}</b>
                <select className="entry" aria-label={`Kind of round ${i + 1}`} value={kind} onChange={({ target }) => change(i, { kind: target.value, packId: null })}>
                  {kinds.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
                <select className="entry" aria-label={`Interview of round ${i + 1}`} value={packId ?? ''} onChange={({ target }) => change(i, { packId: target.value || null })}>
                  <option value="">Surprise interview</option>
                  {packs
                    .filter((_, at) => list[at]!.kind === kind)
                    .map((card) => (
                      <option key={card.id} value={card.id} disabled={rounds.some((one, at) => at !== i && one.packId === card.id)}>
                        {card.title ?? (card.about ? `“${card.about}”` : `New to you, ${card.difficulty}`)}, {card.minutes} min
                      </option>
                    ))}
                </select>
                <select className="entry" aria-label={`Interviewer of round ${i + 1}`} value={personaId ?? ''} onChange={({ target }) => change(i, { personaId: target.value || null })}>
                  <option value="">Surprise interviewer</option>
                  {personas.map(({ id, name }) => (
                    <option key={id} value={id} disabled={rounds.some((one, at) => at !== i && one.personaId === id)}>
                      {name}
                    </option>
                  ))}
                </select>
                <button type="button" className="txt" aria-label={`Remove round ${i + 1}`} disabled={rounds.length === LEAST_ROUNDS} onClick={() => setRounds(rounds.filter((_, at) => at !== i))}>
                  Remove
                </button>
              </li>
            ))}
          </ol>
          {short.map(({ kind, need, have }) => (
            <div key={kind} className="onsite-short">
              <p>
                {nameOf(kind)}: this day needs {need}, and you have {have === 0 ? 'none' : have}.
              </p>
              <button type="button" className="btn" onClick={() => onMake(kind)}>
                Make one
              </button>
            </div>
          ))}
          <button type="button" className="btn onsite-add" disabled={rounds.length === MOST_ROUNDS} onClick={() => setRounds([...rounds, surprise(rounds.at(-1)!.kind)])}>
            Add a round
          </button>
        </fieldset>
        <Choices<number>
          label="Break between rounds"
          fit
          value={breakMinutes}
          onChange={setBreakMinutes}
          options={BREAKS.map((minutes) => ({ value: minutes, label: minutes === 0 ? 'None' : `${minutes} minutes` }))}
          disabled={opening}
        />
      </div>
    </Split>
  )
}

function useChoices() {
  const [packs, setPacks] = useState<Choice['packs'] | null>(null)
  const [kinds, setKinds] = useState<Choice['kinds'] | null>(null)
  const [personas, setPersonas] = useState<Choice['personas'] | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    const failed = (error: unknown) => setProblem(messageOf(error))
    window.hotseat.packs().then((all) => setPacks(all.flatMap(({ card }) => card ?? [])), failed)
    window.hotseat.onsite.kinds().then(setKinds, failed)
    window.hotseat.personas().then((all) => setPersonas(all.filter(({ problems }) => problems.length === 0)), failed)
  }, [])
  return { packs, kinds, personas, problem }
}
