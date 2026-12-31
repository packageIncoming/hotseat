import type { Draw, Filter, Problem } from '@hotseat/core'
import { useState } from 'react'
import type { LeetcodeList } from '../../shared/leetcode.ts'
import { Choices, type Option } from '../look/index.ts'
import { count } from './choices.ts'

const HOW: Option<Draw>[] = [
  { value: 'any', label: 'Anything that fits', note: 'Each one is as likely as the next.' },
  { value: 'need', label: 'What I need most', note: 'Your weakest or most overdue topic, near your level. Failed ones come back in 3 to 7 days.' },
]

const DIFFICULTIES: Problem['difficulty'][] = ['Easy', 'Medium', 'Hard']

const STATUSES: Option<Filter['status']>[] = [
  { value: 'new', label: 'New' },
  { value: 'tried', label: 'Tried' },
  { value: 'solved', label: 'Solved' },
  { value: 'any', label: 'Any' },
]

const MEANS: Record<Filter['status'], string> = {
  new: 'Not solved there, and never had here.',
  tried: 'Tried here or there, but not solved.',
  solved: 'Solved here or there.',
  any: 'All of them.',
}

const FIRST_TOPICS = 12

type Props = {
  topics: LeetcodeList['topics']
  filter: Filter
  onFilter(filter: Filter): void
  draw: Draw
  onDraw(draw: Draw): void
  disabled: boolean
}

export function DrawOne({ topics, filter, onFilter, draw, onDraw, disabled }: Props) {
  const [all, setAll] = useState(false)
  const change = (part: Partial<Filter>) => onFilter({ ...filter, ...part })
  // One that was picked is never out of sight.
  const shown = topics.filter(({ slug }, i) => all || i < FIRST_TOPICS || filter.topics.includes(slug))
  return (
    <fieldset className="form" disabled={disabled}>
      <legend className="unseen">What to draw from</legend>
      <Choices label="How to draw" options={HOW} value={draw} onChange={onDraw} />

      <fieldset className="set">
        <legend className="label">
          Topics <small>None picked means all of them.</small>
        </legend>
        <div className="leetcode-topics">
          {shown.map(({ slug, name, count: many }) => (
            <label key={slug} className="pickable">
              <input type="checkbox" checked={filter.topics.includes(slug)} onChange={() => change({ topics: toggled(filter.topics, slug) })} />
              {name}
              <small>{count(many)}</small>
            </label>
          ))}
        </div>
        {topics.length > FIRST_TOPICS && (
          <button type="button" className="txt" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? 'Show fewer topics' : `Show all ${topics.length} topics`}
          </button>
        )}
      </fieldset>

      <div className="leetcode-pairs">
        <fieldset className="set">
          <legend className="label">
            Difficulty <small>None picked means any.</small>
          </legend>
          <div className="set-strip">
            {DIFFICULTIES.map((one) => (
              <label key={one} className="set-one">
                <input
                  type="checkbox"
                  checked={filter.difficulties.includes(one)}
                  onChange={() => change({ difficulties: toggled(filter.difficulties, one) })}
                />
                {one}
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <Choices label="Status" options={STATUSES} value={filter.status} onChange={(status) => change({ status })} />
          <p className="hint">{MEANS[filter.status]}</p>
        </div>
        <Range
          label="Acceptance rate"
          hint="How many of the answers sent in are right, out of 100."
          open={['0', '100']}
          from={filter.acceptance.from || null}
          to={filter.acceptance.to === 100 ? null : filter.acceptance.to}
          onChange={(from, to) => change({ acceptance: { from: Math.min(100, from ?? 0), to: Math.min(100, to ?? 100) } })}
        />
        <Range
          label="Rating"
          hint="LeetCode's contest scale. Mediums run from about 1,200 to 2,550."
          open={['Any', 'Any']}
          from={filter.rating.from}
          to={filter.rating.to}
          onChange={(from, to) => change({ rating: { from, to } })}
        />
      </div>
    </fieldset>
  )
}

const toggled = <T,>(list: T[], one: T) => (list.includes(one) ? list.filter((other) => other !== one) : [...list, one])

type RangeProps = {
  label: string
  hint: string
  // What an empty field stands for.
  open: [string, string]
  from: number | null
  to: number | null
  onChange(from: number | null, to: number | null): void
}

function Range({ label, hint, open, from, to, onChange }: RangeProps) {
  const [text, setText] = useState([from, to].map((end) => (end === null ? '' : String(end))))
  function type(which: number, value: string) {
    const next = text.with(which, value.replace(/\D/g, '').slice(0, 4))
    setText(next)
    const [low, high] = next.map((end) => (end ? Number(end) : null))
    onChange(low!, high!)
  }
  return (
    <fieldset className="set">
      <legend className="label">{label}</legend>
      <div className="leetcode-range">
        {['from', 'to'].map((end, i) => (
          <label key={end}>
            {end}
            <input
              className="entry"
              inputMode="numeric"
              autoComplete="off"
              aria-label={`${label}, ${end}`}
              placeholder={open[i]}
              value={text[i]}
              onChange={(event) => type(i, event.target.value)}
            />
          </label>
        ))}
      </div>
      <p className="hint">{hint}</p>
    </fieldset>
  )
}
