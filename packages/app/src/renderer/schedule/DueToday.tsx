import type { Api } from '../../shared/api.ts'
import { Length } from '../look/index.ts'
import { lastKept } from '../leetcode/choices.ts'
import { Problems } from '../parts.tsx'
import { useSchedule } from './useSchedule.ts'
import './schedule.css'

type Open = (personaId: string | null, rematch: boolean) => ReturnType<Api['open']>
type Props = {
  disabled: boolean
  onStart(open: Open): void
  // There is none of that kind yet, or it is set up on its own page.
  onGet(kind: string): void
}

// What the plan has for today. Nothing at all on a day without any.
export function DueToday({ disabled, onStart, onGet }: Props) {
  const { schedule, problem } = useSchedule()
  if (problem) {
    return (
      <div className="pad due-problem">
        <Problems list={[problem]} />
      </div>
    )
  }
  if (!schedule) return null
  const { plan, today, kinds } = schedule
  const due = plan.items.filter(({ state, day }) => state === 'planned' && day === today)
  if (due.length === 0) return null

  const open = (itemId: string, kind: string): Open => {
    if (kind !== 'leetcode') return (personaId, rematch) => window.hotseat.schedule.open(itemId, personaId, rematch)
    const { filter, setup } = lastKept()
    return (personaId, rematch) => window.hotseat.leetcode.open({ filter, draw: 'need' }, setup, personaId, rematch)
  }
  return (
    <section className="list due" aria-label="Due today">
      <h2 className="list-head">Due today</h2>
      {due.map(({ id, kind, why, minutes, packId }) => {
        const about = kinds.find((one) => one.id === kind)
        const name = about?.name ?? kind
        const whole = kind === 'onsite'
        const ready = packId !== null || about?.ready || whole
        return (
          <div key={id} className="list-row">
            <div>
              <h3>{name}</h3>
              <small>{ready ? why : kind === 'leetcode' ? 'Connect LeetCode to start one' : "You don't have one of these yet"}</small>
            </div>
            <Length minutes={minutes} />
            {whole ? (
              <button className="btn" disabled={disabled} onClick={() => onGet(kind)}>
                Set it up
              </button>
            ) : ready ? (
              <button className="btn" disabled={disabled} aria-label={`Start ${name}`} onClick={() => onStart(open(id, kind))}>
                Start
              </button>
            ) : (
              <button className="btn" onClick={() => onGet(kind)}>
                {kind === 'leetcode' ? 'Connect' : 'Make one'}
              </button>
            )}
          </div>
        )
      })}
    </section>
  )
}
