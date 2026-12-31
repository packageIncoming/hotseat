import type { Evidence, Report } from '@hotseat/core'
import { createContext, useContext } from 'react'
import { clock, MyChair } from '../look/index.ts'
import { BoardPicture } from './BoardPicture.tsx'

// The whiteboard at each quote and at the end, from the report. Empty for a round without one.
export const Boards = createContext<NonNullable<Report['boards']>>([])

export function LastBoard() {
  const last = useContext(Boards).at(-1)
  if (!last?.board.length) return null
  return (
    <section className="report-part">
      <h2>Your whiteboard at the end</h2>
      <BoardPicture board={last.board} label="Your whiteboard at the end" />
    </section>
  )
}

// What stood on it while they said that.
export function BoardThen({ evidence }: { evidence: Evidence }) {
  const then = useContext(Boards).find(({ id }) => id === evidence.board)
  if (!then?.board.length) return null
  return (
    <details className="board-then">
      <summary>Your whiteboard then</summary>
      <BoardPicture board={then.board} label={`Your whiteboard at ${clock(evidence.at / 1000)}`} />
    </details>
  )
}

export function BoardQuote({ evidence }: { evidence: Evidence }) {
  const then = useContext(Boards).find(({ id }) => id === evidence.board)
  return (
    <figure className="quote board-quote">
      <MyChair />
      <figcaption>{clock(evidence.at / 1000)}</figcaption>
      {then ? <BoardPicture board={then.board} marked={evidence.marked} label={`On your whiteboard: ${evidence.quote}`} /> : <blockquote>{evidence.quote}</blockquote>}
    </figure>
  )
}
