import { addDays, FURTHEST_DAYS } from '@hotseat/core/days'
import type { Count, InterviewDraft, Upcoming } from '@hotseat/core'
import { useEffect, useState } from 'react'
import type { Schedule } from '../../shared/schedule.ts'
import { Choices, Field, Nav, Slab, Split, Title } from '../look/index.ts'
import { messageOf, Problems } from '../parts.tsx'
import { shortDay, type useSchedule } from './useSchedule.ts'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const TIMES = [0, 30, 45, 60, 90, 120, 180, 240]

type Props = {
  schedule: Schedule
  // Null for a new one.
  interview: Upcoming | null
  onChange: ReturnType<typeof useSchedule>['change']
  problem: string | null
  onClose(): void
}

export function PlanForm({ schedule, interview, onChange, problem, onClose }: Props) {
  const { kinds, plan, today } = schedule
  const [draft, setDraft] = useState<InterviewDraft>({
    id: interview?.id ?? null,
    name: interview?.name ?? '',
    date: interview?.date ?? '',
    rounds: interview?.rounds ?? [],
    counts: interview?.counts ?? null,
    minutes: plan.minutes,
  })
  const [removing, setRemoving] = useState(false)
  const edit = (part: Partial<InterviewDraft>) => setDraft({ ...draft, ...part })
  const last = addDays(today, FURTHEST_DAYS)
  const dated = /^\d{4}-\d\d-\d\d$/.test(draft.date) && draft.date > today && draft.date <= last
  const { counts, failure } = usePreview(draft, dated)

  const asked = draft.counts
  // What it picked is where the person starts from.
  const own = () => edit({ counts: Object.fromEntries((counts ?? []).map((one) => [one.kind, inPlan(one)])) })
  const nothing = asked !== null && Object.values(asked).every((count) => count === 0)

  function save() {
    void onChange({ type: 'interview', draft }).then((saved) => saved && onClose())
  }

  return (
    <Split
      nav={<Nav at="calendar" />}
      side={
        <>
          <div className="side-scroll plan-side">
            <h2>{asked ? 'What you asked for' : 'What you would do'}</h2>
            {!dated && <p className="muted">Pick a date, and this shows how many of each kind there are until then, and why.</p>}
            {failure && <Problems list={[failure]} />}
            {counts && <Outcome counts={counts} schedule={schedule} draft={draft} onOwn={asked ? null : own} onFit={own} />}
            {problem && <Problems list={[problem]} />}
          </div>
          {!dated ? (
            <Slab is="wait" title="Pick a date" note="It has to be after today." />
          ) : nothing ? (
            <Slab is="wait" title="Say how many" note="Or have them picked for you." />
          ) : (
            <Slab title={interview ? 'Save the plan' : 'Plan it'} note="It goes in your calendar here, and what is due shows up on the first page. No other calendar is touched." form="plan" />
          )}
        </>
      }
    >
      <Title
        right={
          <button className="btn" onClick={onClose}>
            Back to the calendar
          </button>
        }
      >
        {interview ? 'Change the plan' : 'Plan for an interview'}
      </Title>
      <form
        id="plan"
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          if (dated && !nothing) save()
        }}
      >
        <div className="side-by-side">
          <Field label="What is it?">
            {(props) => <input {...props} value={draft.name} maxLength={60} placeholder="Final round" onChange={({ target }) => edit({ name: target.value })} />}
          </Field>
          <Field label="When is it?" problem={!draft.date || dated ? null : draft.date > last ? 'Pick a day in the next two years.' : 'Pick a day after today.'}>
            {(props) => <input {...props} type="date" min={addDays(today, 1)} max={last} value={draft.date} onChange={({ target }) => edit({ date: target.value })} />}
          </Field>
        </div>
        <fieldset>
          <legend className="label">What will it have?</legend>
          <div className="buttons">
            {kinds.map(({ id, name }) => {
              const on = draft.rounds.includes(id)
              return (
                <button key={id} type="button" className="btn plan-round" aria-pressed={on} onClick={() => edit({ rounds: on ? draft.rounds.filter((one) => one !== id) : [...draft.rounds, id] })}>
                  {name}
                </button>
              )
            })}
          </div>
          <p className="hint">Leave it empty if you don't know. These come more often as the date gets closer.</p>
        </fieldset>
        <Choices<'app' | 'own'>
          label="How many of each?"
          value={asked ? 'own' : 'app'}
          onChange={(who) => (who === 'own' ? own() : edit({ counts: null }))}
          options={[
            { value: 'app', label: 'Pick for me', note: 'From the days, your time and your scores' },
            { value: 'own', label: "I'll say how many", note: 'Spread out until the date' },
          ]}
        />
        {asked && (
          <div className="plan-numbers">
            {kinds.map(({ id, name, minutes }) => (
              <Field key={id} label={name} hint={`${minutes} min each`}>
                {(props) => (
                  <input
                    {...props}
                    type="number"
                    min={0}
                    max={99}
                    value={asked[id] || ''}
                    placeholder="0"
                    onChange={({ target }) => edit({ counts: { ...asked, [id]: Math.min(99, Math.max(0, Math.floor(Number(target.value)))) } })}
                  />
                )}
              </Field>
            ))}
          </div>
        )}
        <fieldset>
          <legend className="label">When can you practice?</legend>
          <div className="plan-week">
            {draft.minutes.map((minutes, weekday) => (
              <label key={WEEKDAYS[weekday]}>
                {WEEKDAYS[weekday]}
                <select className="entry" value={minutes} onChange={({ target }) => edit({ minutes: draft.minutes.map((was, i) => (i === weekday ? Number(target.value) : was)) })}>
                  {[...new Set([...TIMES, minutes])].map((time) => (
                    <option key={time} value={time}>
                      {time === 0 ? 'Off' : time < 120 ? `${time} min` : `${time / 60} h`}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <p className="hint">The same for every interview you have coming up.</p>
        </fieldset>
        {interview && (
          <div className="buttons">
            {removing ? (
              <>
                <span>Everything still planned for it goes too.</span>
                <button type="button" className="btn" onClick={() => void onChange({ type: 'remove', interviewId: interview.id }).then((gone) => gone && onClose())}>
                  Remove it
                </button>
                <button type="button" className="btn" onClick={() => setRemoving(false)}>
                  Keep it
                </button>
              </>
            ) : (
              <button type="button" className="txt" onClick={() => setRemoving(true)}>
                Remove this interview
              </button>
            )}
          </div>
        )}
      </form>
    </Split>
  )
}

function usePreview(draft: InterviewDraft, on: boolean) {
  const [counts, setCounts] = useState<Count[] | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  useEffect(() => {
    if (!on) return setCounts(null)
    let old = false
    window.hotseat.schedule.preview(draft).then(
      (next) => {
        if (old) return
        setCounts(next)
        setFailure(null)
      },
      (error) => old || setFailure(messageOf(error)),
    )
    return () => void (old = true)
  }, [draft, on])
  return { counts, failure }
}

// How many of a kind are in the plan, also the ones that were skipped.
const inPlan = ({ done, planned, skipped }: Count) => done + planned + skipped

type OutcomeProps = { counts: Count[]; schedule: Schedule; draft: InterviewDraft; onOwn: (() => void) | null; onFit(): void }

function Outcome({ counts, schedule, draft, onOwn, onFit }: OutcomeProps) {
  const about = (kind: string) => schedule.kinds.find(({ id }) => id === kind)!
  const all = counts.reduce((sum, one) => sum + inPlan(one) + one.out, 0)
  const out = counts.reduce((sum, one) => sum + one.out, 0)
  const longest = Math.max(...draft.minutes)
  const tooLong = schedule.kinds.filter(({ id, minutes }) => longest > 0 && minutes > longest && (draft.counts ? counts.some((one) => one.kind === id && one.out > 0) : draft.rounds.includes(id)))
  const eve = addDays(schedule.today, 1) === draft.date
  const light = eve && <p>The day before an interview stays light, so there's room for one short behavioral one at most.</p>
  if (all === 0) return draft.counts ? <p>Nothing yet.</p> : light || <p>There's no room before then. Give it more time on some days.</p>
  return (
    <>
      <ul className="plan-counts">
        {counts.map((one) => (
          <li key={one.kind}>
            <b>{inPlan(one) + one.out}</b>
            <div>
              <h3>{about(one.kind).name}</h3>
              <p className="muted">
                {one.why}
                {one.done > 0 && `. ${one.done} done`}
                {one.skipped > 0 && `. ${one.skipped} skipped`}
                {one.out > 0 && `. Room for ${inPlan(one)}`}
              </p>
            </div>
          </li>
        ))}
      </ul>
      {tooLong.map(({ id, name, minutes }) => (
        <p key={id}>
          {name} takes about {minutes} minutes, and your longest day has {longest}.
        </p>
      ))}
      {light}
      {out > 0 && (
        <>
          <p>
            {all === out ? 'None of this fits' : `${all - out} of these ${all} fit`} before {shortDay(draft.date)}.
            {!eve && ` Give it more time on some days${all === out ? '' : ', or take what fits'}.`}
          </p>
          {all - out > 0 && (
            <button className="btn" onClick={onFit}>
              Take what fits
            </button>
          )}
        </>
      )}
      {onOwn && (
        <button className="btn" onClick={onOwn}>
          Change the numbers
        </button>
      )}
    </>
  )
}
