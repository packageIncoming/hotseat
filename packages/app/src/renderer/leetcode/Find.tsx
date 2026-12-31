import type { Problem } from '@hotseat/core'
import { useEffect, useState } from 'react'
import { Field, PickRow } from '../look/index.ts'
import { Problems, messageOf } from '../parts.tsx'
import { count } from './choices.ts'

type Props = { picked: Problem | null; onPick(problem: Problem): void; premium: boolean; disabled: boolean }

export function Find({ picked, onPick, premium, disabled }: Props) {
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<Problem[] | null>(null)
  const [wrong, setWrong] = useState<string | null>(null)

  useEffect(() => {
    let old = false
    setWrong(null)
    if (!query.trim()) return setFound(null)
    const timer = setTimeout(
      () =>
        window.hotseat.leetcode.find(query).then(
          (problems) => old || setFound(problems),
          (error) => old || setWrong(messageOf(error)),
        ),
      250,
    )
    return () => {
      old = true
      clearTimeout(timer)
    }
  }, [query])

  // What is picked stays in sight while they look for another.
  const rows = [...(picked && !found?.some(({ slug }) => slug === picked.slug) ? [picked] : []), ...(found ?? [])]
  return (
    <>
      <div className="pad">
        <Field label="Number, name or link">
          {(props) => (
            <input {...props} autoComplete="off" spellCheck={false} disabled={disabled} value={query} onChange={(event) => setQuery(event.target.value)} />
          )}
        </Field>
        <Problems list={wrong ? [wrong] : []} />
        <p className={found?.length === 0 ? 'hint' : 'unseen'} role="status">
          {found && (found.length === 0 ? `Nothing found for "${query.trim()}".` : `${found.length} found.`)}
        </p>
      </div>
      {rows.length > 0 && (
        <div className="list leetcode-found">
          {rows.map((one) => {
            const closed = one.premium && !premium
            return (
              <PickRow key={one.slug} name="problem" checked={one.slug === picked?.slug} disabled={disabled || closed} onPick={() => onPick(one)}>
                <span className="muted">{one.number}</span>
                <span>
                  <b>{one.title}</b>
                  <small>
                    {one.difficulty}, {Math.round(one.acceptance)}% accepted, rated {one.measured ? '' : 'about '}
                    {count(one.rating)}
                  </small>
                </span>
                <span>{closed ? 'Needs Premium' : one.status === 'solved' ? 'Solved' : one.status === 'tried' ? 'Tried' : ''}</span>
              </PickRow>
            )
          })}
        </div>
      )}
    </>
  )
}
