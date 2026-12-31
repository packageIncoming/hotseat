import { isBox, isPlaced, type Arrow, type Board, type Item, type Shape } from '@hotseat/core/board'
import { boundsOf, fitted, sizeOf, snap, withInside, type Point } from './geometry.ts'

// Every way to change a whiteboard, each from one state to the next.

export const swap = (board: Board, item: Item): Board => board.map((one) => (one.id === item.id ? item : one))

export function moved(board: Board, ids: ReadonlySet<string>, by: Point): Board {
  const all = withInside(ids, board)
  return board.map((item) => {
    if (!all.has(item.id) || item.is === 'arrow') return item
    if (item.is === 'stroke') return { ...item, points: item.points.map((value, i) => value + (i % 2 ? by.y : by.x)) }
    return { ...item, x: item.x + by.x, y: item.y + by.y }
  })
}

// An arrow can't stay when one of its ends goes.
export const without = (board: Board, ids: ReadonlySet<string>): Board =>
  board.filter((item) => !ids.has(item.id) && !(item.is === 'arrow' && (ids.has(item.from) || ids.has(item.to))))

export function named(board: Board, id: string, text: string): Board {
  const item = board.find((one) => one.id === id)
  if (!item || item.is === 'stroke') return board
  // Text on its own with nothing in it can't be seen or picked.
  if (item.is === 'words' && !text.trim()) return without(board, new Set([id]))
  if (item.text === text) return board
  if (item.is === 'words') return swap(board, { ...item, text, ...sizeOf(text) })
  if (item.is === 'arrow') return swap(board, { ...item, text })
  return swap(board, fitted({ ...item, text }, board))
}

export function reshaped(board: Board, id: string, is: Shape): Board {
  const item = board.find((one) => one.id === id)
  return item && isBox(item) && item.is !== is ? swap(board, fitted({ ...item, is }, board)) : board
}

export const turned = (board: Board, arrow: Arrow): Board => swap(board, { ...arrow, from: arrow.to, to: arrow.from, bend: -arrow.bend })

const BETWEEN = 20

// Below the ones they were made from, with the arrows between them.
export function copied(board: Board, ids: ReadonlySet<string>, newId: () => string): { board: Board; copies: Set<string> } {
  const now = new Map([...withInside(ids, board)].filter((id) => board.some((item) => item.id === id && item.is !== 'arrow')).map((id) => [id, newId()]))
  const bounds = boundsOf(board.filter(({ id }) => now.has(id)))
  const down = bounds ? snap(bounds.h + BETWEEN) : 0
  const copies = board.flatMap((item): Item[] => {
    if (item.is === 'arrow') {
      const [from, to] = [now.get(item.from), now.get(item.to)]
      return from && to ? [{ ...item, id: newId(), from, to }] : []
    }
    const id = now.get(item.id)
    if (!id) return []
    if (isPlaced(item)) return [{ ...item, id, y: item.y + down }]
    return [{ ...item, id, points: item.points.map((value, i) => (i % 2 ? value + down : value)) }]
  })
  return { board: [...board, ...copies], copies: new Set(copies.map(({ id }) => id)) }
}
