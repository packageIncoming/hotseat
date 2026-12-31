import type { Board, Drawing } from '@hotseat/core/board'
import { useEffect, useRef, useState } from 'react'
import { snapshotOf } from './snapshot.ts'

// The interviewer goes by when something was last drawn, so while a line is on its way or a name is
// being typed they hear of it this often.
const STILL_AT_IT_MS = 1000
const PICTURE_AFTER_MS = 700

type History = { past: Board[]; board: Board; future: Board[] }

// What is on the whiteboard, with the way back, and the only place that tells the interviewer about it.
export function useBoard(onDraw: (drawing: Drawing) => void) {
  const [history, setHistory] = useState<History>({ past: [], board: [], future: [] })
  const now = useRef(history)
  const told = useRef({ board: [] as Board, picture: null as string | null, at: 0 })
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  function set(next: History) {
    now.current = next
    setHistory(next)
  }

  function send(board: Board, picture: string | null) {
    told.current = { board, picture, at: performance.now() }
    onDraw({ board, picture })
  }

  function tell() {
    const { board } = now.current
    if (board === told.current.board) return
    // Without a picture until there is a new one. With the old one, what is new in it would count as seen.
    send(board, null)
    clearTimeout(timer.current)
    if (board.some((item) => item.is === 'stroke')) timer.current = setTimeout(() => send(told.current.board, snapshotOf(told.current.board)), PICTURE_AFTER_MS)
  }

  return {
    ...history,
    // One step to undo. Quietly is for a box that has no name yet: they see it once it has.
    change(board: Board, quietly = false) {
      const { past, board: before } = now.current
      if (board === before) return
      set({ past: [...past, before], board, future: [] })
      if (!quietly) tell()
    },
    // Goes into the step that is already there.
    settle(board: Board) {
      set({ ...now.current, board })
      tell()
    },
    undo() {
      const { past, board, future } = now.current
      if (!past.length) return
      set({ past: past.slice(0, -1), board: past.at(-1)!, future: [board, ...future] })
      tell()
    },
    redo() {
      const { past, board, future } = now.current
      if (!future.length) return
      set({ past: [...past, board], board: future[0]!, future: future.slice(1) })
      tell()
    },
    stillAtIt() {
      if (performance.now() - told.current.at >= STILL_AT_IT_MS) send(told.current.board, told.current.picture)
    },
    latest: () => now.current.board,
  }
}
