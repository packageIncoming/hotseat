import { addDays, weekdayOf, type Day } from '@hotseat/core/days'
import type { Item } from '@hotseat/core'
import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import type { Schedule } from '../../shared/schedule.ts'
import { Chair, NotRun } from '../look/index.ts'
import { longDay } from './useSchedule.ts'

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
// The number of the day, and one line in it.
const TOP_PX = 32
const LINE_PX = 21

// What a day shows: its interviews, then what was planned, then what was done outside the plan.
export type Entry =
  | { is: 'interview'; id: string; name: string }
  | { is: 'item'; id: string; name: string; item: Item; score: number | null }
  | { is: 'extra'; id: string; name: string; score: number | null }

export function entriesOn({ plan, sessions, kinds }: Schedule, day: Day): Entry[] {
  const name = (kind: string) => kinds.find(({ id }) => id === kind)?.name ?? kind
  const planned = new Set(plan.items.map(({ sessionId }) => sessionId))
  const scoreOf = (id: string | null) => sessions.find((one) => one.id === id)?.score ?? null
  return [
    ...plan.interviews.filter(({ date }) => date === day).map(({ id, name }): Entry => ({ is: 'interview', id, name })),
    ...plan.items.filter((item) => item.day === day).map((item): Entry => ({ is: 'item', id: item.id, name: name(item.kind), item, score: scoreOf(item.sessionId) })),
    ...sessions
      .filter(({ id, day: on, counts, score, round }) => on === day && !round && !planned.has(id) && (counts || score !== null))
      .map(({ id, kind, score }): Entry => ({ is: 'extra', id, name: name(kind), score })),
  ]
}

type Props = {
  schedule: Schedule
  // Any day of the month to show.
  month: Day
  picked: Day
  onPick(day: Day): void
  // The one being moved with the keyboard or by clicking.
  moving: Item | null
  onMove(itemId: string, day: Day): void
  onStopMoving(): void
}

export function Month({ schedule, month, picked, onPick, moving, onMove, onStopMoving }: Props) {
  const { today, plan } = schedule
  const grid = useRef<HTMLDivElement>(null)
  const [lines, setLines] = useState(3)
  const [over, setOver] = useState<Day | null>(null)
  const [dragged, setDragged] = useState<string | null>(null)

  const first = `${month.slice(0, 8)}01`
  const start = addDays(first, -weekdayOf(first))
  const weeks: Day[][] = []
  for (let day = start; day.slice(0, 7) <= month.slice(0, 7); day = addDays(day, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(day, i)))

  useLayoutEffect(() => {
    const measure = () => setLines(Math.max(1, Math.floor((grid.current!.clientHeight / weeks.length - TOP_PX) / LINE_PX)))
    const watch = new ResizeObserver(measure)
    watch.observe(grid.current!)
    measure()
    return () => watch.disconnect()
  }, [weeks.length])

  // The focus goes along with the picked day, once it is in the calendar.
  const cell = () => grid.current!.querySelector<HTMLElement>('[tabindex="0"]')
  useEffect(() => {
    if (moving || grid.current!.contains(document.activeElement)) cell()?.focus()
  }, [picked, moving])

  function press(event: KeyboardEvent) {
    const step = STEPS[event.key]
    if (step) onPick(addDays(picked, step))
    else if (moving && event.key === 'Enter') onMove(moving.id, picked)
    else if (moving && event.key === 'Escape') onStopMoving()
    else return
    event.preventDefault()
  }

  const dropOn = (day: Day) => ({
    onDragOver(event: DragEvent) {
      if (!dragged || day < today) return
      event.preventDefault()
      setOver(day)
    },
    onDragLeave: () => setOver(null),
    onDrop(event: DragEvent) {
      event.preventDefault()
      if (dragged) onMove(dragged, day)
      setOver(null)
      setDragged(null)
    },
  })

  function lineFor(entry: Entry) {
    if (entry.is === 'interview') {
      return (
        <>
          <Chair persona={null} />
          <strong>{entry.name}</strong>
        </>
      )
    }
    const { name, score } = entry
    const state = entry.is === 'item' ? entry.item.state : 'done'
    if (state === 'done') return <>{score !== null && <b>{score.toFixed(1)}</b>}<span>{score === null ? `${name}, done` : name}</span></>
    if (state === 'missed') return <><NotRun /><span>{name}</span><span className="unseen">, missed</span></>
    return <span>{name}</span>
  }

  return (
    <div className="month" role="grid" aria-label="Calendar" onKeyDown={press}>
      <div role="row" className="month-head">
        {WEEKDAYS.map((name) => (
          <span key={name} role="columnheader" aria-label={name}>
            {name.slice(0, 3)}
          </span>
        ))}
      </div>
      <div className="month-weeks" role="rowgroup" ref={grid} style={{ gridTemplateRows: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
        {weeks.map((week) => (
          <div key={week[0]} role="row" className="month-week">
            {week.map((day) => {
              const entries = entriesOn(schedule, day).filter((entry) => entry.is !== 'item' || entry.item.state !== 'skipped')
              // The line that says how many more takes the place of one.
              const shown = entries.length > lines ? entries.slice(0, Math.max(0, lines - 1)) : entries
              const more = entries.length - shown.length
              const looks = ['month-day', day.slice(0, 7) !== month.slice(0, 7) && 'other', day === today && 'today', day === over && 'over', plan.interviews.some(({ date }) => date === day) && 'the-day']
              return (
                <div
                  key={day}
                  role="gridcell"
                  className={looks.filter(Boolean).join(' ')}
                  aria-selected={day === picked}
                  aria-current={day === today ? 'date' : undefined}
                  tabIndex={day === picked ? 0 : -1}
                  onClick={() => (moving && day >= today ? onMove(moving.id, day) : onPick(day))}
                  {...dropOn(day)}
                >
                  <span className="month-number" aria-hidden="true">
                    {Number(day.slice(8))}
                  </span>
                  <span className="unseen">{longDay(day)}</span>
                  <ul>
                    {shown.map((entry) => {
                      const state = entry.is === 'item' ? entry.item.state : entry.is
                      const free = state === 'planned'
                      return (
                        <li
                          key={entry.id}
                          className={state}
                          title={entry.name}
                          draggable={free}
                          onDragStart={(event) => {
                            event.dataTransfer.effectAllowed = 'move'
                            event.dataTransfer.setData('text/plain', entry.name)
                            setDragged(entry.id)
                          }}
                          onDragEnd={() => {
                            setDragged(null)
                            setOver(null)
                          }}
                        >
                          {lineFor(entry)}
                        </li>
                      )
                    })}
                    {more > 0 && <li className="more">{shown.length === 0 ? `${more} in all` : `${more} more`}</li>}
                  </ul>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
