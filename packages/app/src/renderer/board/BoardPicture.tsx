import type { Board } from '@hotseat/core/board'
import { boundsOf, inLayers } from './geometry.ts'
import { Thing } from './Thing.tsx'
import './board.css'

const AROUND = 16

type Props = {
  board: Board
  // The ones to point at.
  marked?: string[]
  label: string
}

// The whiteboard to look at only, as large as there is room for and no larger than it was.
export function BoardPicture({ board, marked = [], label }: Props) {
  const bounds = boundsOf(board)
  if (!bounds) return null
  const { x, y, w, h } = { x: bounds.x - AROUND, y: bounds.y - AROUND, w: bounds.w + 2 * AROUND, h: bounds.h + 2 * AROUND }
  return (
    <svg className="board-picture" viewBox={`${x} ${y} ${w} ${h}`} style={{ width: w }} role="img" aria-label={label}>
      {inLayers(board).map((item) => (
        <Thing key={item.id} item={item} board={board} picked={marked.includes(item.id)} />
      ))}
    </svg>
  )
}
