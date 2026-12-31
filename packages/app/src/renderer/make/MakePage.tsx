import type { PackCard, PackRequest } from '@hotseat/core'
import { useEffect, useState } from 'react'
import type { Making } from '../../shared/api.ts'
import { Disc, Floor, Length, MyChair, Nav, Slab, Split, Title } from '../look/index.ts'
import { Problems, messageOf } from '../parts.tsx'
import { TAKES, hasCode, kindIn, levelOf, stepsFor } from './choices.ts'
import { HalfBuilt } from './HalfBuilt.tsx'
import { MakeForm } from './MakeForm.tsx'
import { useElapsed, useMaking } from './useMaking.ts'
import './make.css'

type Props = {
  // Fills the description, for someone who comes from a weak point.
  about?: string
  onBack(): void
  onSit(packId: string): void
}

export function MakePage(props: Props) {
  const making = useMaking()
  return making === undefined ? null : <Current {...props} making={making} />
}

function Current({ about, onBack, onSit, making }: Props & { making: Making | null }) {
  // Whoever comes with a weak point wants a new one, not to hear how the last one went.
  const [old] = useState(about !== undefined && making?.result ? making : null)
  const [stopped, setStopped] = useState<string | null>(null)
  const now = making === old ? null : making

  const dismiss = () => void window.hotseat.dismissMaking()

  if (now && !now.result) {
    const stop = () => {
      setStopped(now.request.about)
      dismiss()
    }
    return <Waiting making={now} onStop={stop} onBack={onBack} />
  }
  if (now?.result?.ok) {
    const { id } = now.result
    const sit = () => {
      dismiss()
      onSit(id)
    }
    return <Ready id={id} onSit={sit} onAnother={dismiss} />
  }
  return (
    <MakeForm
      text={now?.request.about ?? stopped ?? about ?? ''}
      failure={now?.result && !now.result.ok ? now.result.reason : null}
      textFirst={about !== undefined}
    />
  )
}

function Waiting({ making, onStop, onBack }: { making: Making; onStop(): void; onBack(): void }) {
  const elapsed = useElapsed(making.startedAt)
  const [stopping, setStopping] = useState(false)
  const steps = stepsFor(making.request.type)
  const at = steps.findIndex(({ covers }) => covers.includes(making.step))

  function stop() {
    if (stopping) return
    setStopping(true)
    onStop()
  }

  return (
    <Split
      nav={<Nav at="home" />}
      side={
        <>
          <div className="side-top">
            <h2 className="make-elapsed">{elapsed} so far</h2>
            <p>
              It takes {TAKES.minutes}. It keeps going if you leave this page or sit another interview, and it joins your list when it's ready.
              Closing Hotseat stops it.
            </p>
          </div>
          <Floor>
            <HalfBuilt done={at / steps.length} />
          </Floor>
          <Slab is="wait" title="Back to interviews" note="This keeps going." onClick={onBack} />
        </>
      }
    >
      <Title
        right={
          <button className="btn" aria-disabled={stopping} onClick={stop}>
            {stopping ? 'Stopping' : 'Stop making it'}
          </button>
        }
      >
        Making your interview
      </Title>
      <p className="lead pad">{inWords(making.request)}</p>
      <ol className="make-steps">
        {steps.map(({ doing, done, about }, i) => (
          <li key={doing} className={i < at ? 'done' : i === at ? 'now' : 'next'} aria-current={i === at ? 'step' : undefined}>
            <Disc full={i < at ? 1 : i === at ? 0.5 : 0} />
            <div>
              <h3>{i < at ? done : doing}</h3>
              {i >= at && <p>{i === at && making.step === 'fixing' ? 'It found something, and is putting it right.' : about}</p>}
            </div>
          </li>
        ))}
      </ol>
      <p className="unseen" role="status">
        Step {at + 1} of {steps.length}: {steps[at]!.doing}
      </p>
    </Split>
  )
}

function inWords({ type, statement, pair, language, minutes, difficulty }: PackRequest) {
  const problem = !hasCode(type) ? '' : statement === 'shown' ? ', problem on screen' : ', spoken only'
  return `${kindIn(type, language)}${problem}, ${minutes} minutes, ${levelOf(difficulty).label.toLowerCase()}.${pair ? ' With pairing.' : ''}`
}

function Ready({ id, onSit, onAnother }: { id: string; onSit(): void; onAnother(): void }) {
  // Null when it can't be found, undefined while it is looked for.
  const [card, setCard] = useState<PackCard | null>()
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    window.hotseat.packs().then(
      (packs) => setCard(packs.find((entry) => entry.card?.id === id)?.card ?? null),
      (error) => setProblem(messageOf(error)),
    )
  }, [id])

  if (card === undefined && !problem) return null
  if (!card) {
    return (
      <Split nav={<Nav at="home" />} side={<Slab title="Make another" onClick={onAnother} />}>
        <Title>Your interview can't be found</Title>
        <div className="pad">
          <Problems list={[problem ?? 'It was made, but it is no longer in your packs folder.']} />
        </div>
      </Split>
    )
  }

  const code = hasCode(card.type)
  return (
    <Split
      nav={<Nav at="home" />}
      side={
        <>
          <div className="side-top">
            <h2>One chair to fill</h2>
            <p>Yours is ready. Someone still has to sit across from you.</p>
          </div>
          <Floor>
            <MyChair />
          </Floor>
          <Slab title="Pick an interviewer" note="This one is picked for you in the list." onClick={onSit} />
        </>
      }
    >
      <Title>Your interview is ready</Title>
      <div className="list make-made">
        <div className="list-row">
          <div>
            <h3>{kindIn(card.type, card.language)}</h3>
            <small>{code ? `${card.statement === 'shown' ? 'Problem on screen' : 'Spoken only'}${card.pair ? ', pairing' : ''}` : 'No code'}</small>
          </div>
          <Length minutes={card.minutes} />
          <span>{levelOf(card.difficulty).label}</span>
        </div>
      </div>
      <div className="make-about lead">
        {code && <p>Its own answers pass every hidden test, and wrong ones fail.</p>}
        <p>It was read through from the start, looking for anything unclear.</p>
        <p>What it's about stays hidden until you sit down, and its name until your report. From now on it's in your list.</p>
        <button className="btn" onClick={onAnother}>
          Make another
        </button>
      </div>
    </Split>
  )
}
