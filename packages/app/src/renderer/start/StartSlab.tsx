import { useRef, type ReactNode } from 'react'
import { Slab } from '../look/index.ts'
import { Problems } from '../parts.tsx'

type Props = {
  title?: string
  // What still has to be picked, as in "an interview". Empty when it can start.
  missing: string[]
  // One plain sentence or two on what this will be like.
  expect: ReactNode
  onStart(): void
  opening: boolean
  // What is being done while it opens.
  doing: string
  onCancel(): void
  // Why it didn't start last time.
  problems: string[]
}

// It has the focus when it is pressed, and what takes its place gets it, so it is never lost.
export function StartSlab({ title = 'Start interview', missing, expect, onStart, opening, doing, onCancel, problems }: Props) {
  const tried = useRef(false)
  if (opening) tried.current = true
  return (
    <>
      {problems.length > 0 && !opening && (
        <div className="start-failed">
          <Problems list={problems} />
        </div>
      )}
      {opening ? (
        <Slab title="Getting ready" note={doing} is="busy">
          <button className="btn" autoFocus aria-description={`Getting ready. ${doing}`} onClick={onCancel}>
            Cancel
          </button>
        </Slab>
      ) : missing.length > 0 ? (
        <Slab title={`Pick ${missing.join(' and ')}`} note={expect} is="wait" />
      ) : (
        <Slab title={title} note={expect} autoFocus={tried.current} onClick={onStart} />
      )}
    </>
  )
}
