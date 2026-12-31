import { addDays, daysTo, type Day } from '@hotseat/core/days'
import type { Count, Item, Upcoming } from '@hotseat/core'
import { useContext, useEffect, useState } from 'react'
import type { ListedPack } from '../../shared/api.ts'
import type { Schedule } from '../../shared/schedule.ts'
import { Nav, Navigation, Slab, Split, Title } from '../look/index.ts'
import { Problems } from '../parts.tsx'
import { entriesOn, Month } from './Month.tsx'
import { PlanForm } from './PlanForm.tsx'
import { longDay, monthName, shortDay, useSchedule } from './useSchedule.ts'
import './schedule.css'

export function CalendarPage() {
  const { schedule, problem, change } = useSchedule()
  const [picked, setPicked] = useState<Day | null>(null)
  const [moving, setMoving] = useState<{ item: Item; from: Day } | null>(null)
  // Null is a new one.
  const [form, setForm] = useState<{ interview: Upcoming | null } | null>(null)

  if (!schedule) {
    return (
      <Split nav={<Nav at="calendar" />} side={null}>
        <Title>Calendar</Title>
        <div className="pad">{problem && <Problems list={[problem]} />}</div>
      </Split>
    )
  }
  if (form) return <PlanForm schedule={schedule} interview={form.interview} onChange={change} problem={problem} onClose={() => setForm(null)} />

  const { today, plan, counts } = schedule
  const day = picked ?? today
  const month = (by: number) => {
    const middle = addDays(`${day.slice(0, 8)}15`, by * 30)
    setPicked(middle.slice(0, 7) === today.slice(0, 7) ? today : `${middle.slice(0, 8)}01`)
  }
  function move(itemId: string, to: Day) {
    if (to < today) return
    void change({ type: 'move', itemId, day: to }).then((moved) => {
      if (!moved) return
      setMoving(null)
      setPicked(to)
    })
  }

  const upcoming = plan.interviews.filter(({ date }) => date >= today).sort((a, b) => a.date.localeCompare(b.date))
  return (
    <Split
      nav={<Nav at="calendar" />}
      side={
        <>
          <div className="side-scroll plan-side">
            {problem && <Problems list={[problem]} />}
            <OneDay key={day} schedule={schedule} day={day} onChange={change} onMove={(item) => setMoving({ item, from: day })} />
            {upcoming.length > 0 && (
              <section>
                <h2>Coming up</h2>
                {upcoming.map((interview) => (
                  <Ahead
                    key={interview.id}
                    interview={interview}
                    counts={counts[interview.id] ?? []}
                    today={today}
                    onOpen={() => setForm({ interview })}
                  />
                ))}
              </section>
            )}
          </div>
          {moving ? (
            <Slab is="wait" title={day < today ? 'That day is over' : `Move ${nameOf(schedule, moving.item.kind)} to ${longDay(day)}?`} note="Click a day, or use the arrow keys and press Enter. Escape leaves it where it was.">
              <button
                className="btn"
                onClick={() => {
                  setPicked(moving.from)
                  setMoving(null)
                }}
              >
                Leave it
              </button>
            </Slab>
          ) : (
            <Slab title={upcoming.length > 0 ? 'Add an interview date' : 'Plan for an interview'} note="Say how many of each kind you want to do until then, or have them picked for you." onClick={() => setForm({ interview: null })} />
          )}
        </>
      }
    >
      <Title
        right={
          <div className="buttons">
            <button className="btn" aria-label="The month before" onClick={() => month(-1)}>
              Back
            </button>
            <button className="btn" onClick={() => setPicked(today)}>
              Today
            </button>
            <button className="btn" aria-label="The month after" onClick={() => month(1)}>
              Next
            </button>
          </div>
        }
      >
        {monthName(day)}
      </Title>
      <Month
        schedule={schedule}
        month={day}
        picked={day}
        onPick={setPicked}
        moving={moving?.item ?? null}
        onMove={move}
        onStopMoving={() => {
          setPicked(moving!.from)
          setMoving(null)
        }}
      />
    </Split>
  )
}

const nameOf = ({ kinds }: Schedule, kind: string) => kinds.find(({ id }) => id === kind)?.name ?? kind

type OneDayProps = { schedule: Schedule; day: Day; onChange: ReturnType<typeof useSchedule>['change']; onMove(item: Item): void }

function OneDay({ schedule, day, onChange, onMove }: OneDayProps) {
  const { today, kinds, plan } = schedule
  const go = useContext(Navigation)?.go
  const [cards, setCards] = useState<ListedPack[]>([])
  useEffect(() => void window.hotseat.packs().then((packs) => setCards(packs.flatMap(({ card }) => card ?? [])), () => {}), [])
  const entries = entriesOn(schedule, day)

  return (
    <section className="one-day">
      <h2>{longDay(day)}</h2>
      {entries.length === 0 && <p className="muted">{day < today ? 'Nothing on this day.' : plan.interviews.length === 0 ? 'No plan yet. All it takes is the date of an interview.' : 'Nothing planned.'}</p>}
      <ul>
        {entries.map((entry) => {
          if (entry.is === 'interview') {
            return (
              <li key={entry.id}>
                <h3>{entry.name}</h3>
                <p className="muted">
                  {day === today ? 'Today.' : 'The real one.'}
                  {!entries.some((one) => one.is === 'item' && one.item.state === 'planned') && ' Nothing else is planned.'}
                </p>
              </li>
            )
          }
          const { name, score } = entry
          const graded = score === null ? 'Done' : `Done, ${score.toFixed(1)}`
          if (entry.is === 'extra') {
            return (
              <li key={entry.id}>
                <h3>{name}</h3>
                <p className="muted">{graded}</p>
              </li>
            )
          }
          const { item } = entry
          const { id, state, minutes, why, kind, packId } = item
          const again = plan.interviews.some((one) => one.id === item.interviewId && one.date > today)
          const own = cards.filter((card) => (card.projects ? 'projects' : card.type) === kind)
          return (
            <li key={id}>
              <h3>{name}</h3>
              <p className="muted">
                {state === 'planned' ? `About ${minutes} min. ${why}.` : state === 'done' ? graded : state === 'missed' ? `Didn't happen.${again ? ' The days after it were planned again.' : ''}` : 'Skipped'}
              </p>
              {state === 'planned' && own.length > 1 && (
                <select
                  className="entry"
                  aria-label={`Which ${name} interview`}
                  value={packId ?? ''}
                  onChange={({ target }) => {
                    const card = own.find((one) => one.id === target.value)
                    void onChange({ type: 'choose', itemId: id, packId: card?.id ?? null, minutes: card?.minutes ?? kinds.find((one) => one.id === kind)!.minutes })
                  }}
                >
                  <option value="">A surprise</option>
                  {own.map((card) => (
                    <option key={card.id} value={card.id}>
                      {card.title ?? (card.about ? `“${card.about}”` : `New to you, ${card.difficulty}`)}, {card.minutes} min
                    </option>
                  ))}
                </select>
              )}
              {state === 'planned' && (
                <div className="buttons">
                  {day === today && (
                    <button className="btn main" onClick={() => go?.('home')}>
                      Go start it
                    </button>
                  )}
                  <button className="btn" aria-label={`Move ${name}`} onClick={() => onMove(item)}>
                    Move
                  </button>
                  <button className="btn" aria-label={`${item.interviewId ? 'Skip' : 'Remove'} ${name}`} onClick={() => void onChange({ type: 'skip', itemId: id })}>
                    {item.interviewId ? 'Skip' : 'Remove'}
                  </button>
                </div>
              )}
              {state === 'skipped' && day >= today && (
                <button className="btn" onClick={() => void onChange({ type: 'put_back', itemId: id })}>
                  Put it back
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {day >= today && (
        <select
          className="entry"
          aria-label="Add one to this day"
          value=""
          onChange={({ target }) => {
            const kind = kinds.find(({ id }) => id === target.value)!
            void onChange({ type: 'add', kind: kind.id, day, minutes: kind.minutes })
          }}
        >
          <option value="" disabled>
            Add one to this day
          </option>
          {kinds.map(({ id, name, minutes }) => (
            <option key={id} value={id}>
              {name}, {minutes} min
            </option>
          ))}
        </select>
      )}
    </section>
  )
}

const add = (counts: Count[], what: 'done' | 'planned' | 'out') => counts.reduce((all, one) => all + one[what], 0)

function Ahead({ interview, counts, today, onOpen }: { interview: Upcoming; counts: Count[]; today: Day; onOpen(): void }) {
  const { name, date } = interview
  const away = daysTo(today, date)
  const [done, planned, out] = [add(counts, 'done'), add(counts, 'planned'), add(counts, 'out')]
  return (
    <div className="ahead">
      <div>
        <h3>{name}</h3>
        <p className="muted">
          {shortDay(date)}, {away === 0 ? 'today' : away === 1 ? 'tomorrow' : `in ${away} days`}. {away > 0 && `${done} done, ${planned} to go.`}
          {out > 0 && ` ${out} more ${out === 1 ? "doesn't" : "don't"} fit.`}
        </p>
      </div>
      {away > 0 && (
        <button className="btn" aria-label={`Change ${name}`} onClick={onOpen}>
          Change
        </button>
      )}
    </div>
  )
}
