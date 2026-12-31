// The whiteboard of a design round. The window uses this too, so nothing in here needs Node.

export const SHAPES = ['client', 'service', 'store', 'queue'] as const
export type Shape = (typeof SHAPES)[number]

// Places and sizes are pixels at 100%.
export type Box = { id: string; is: Shape; x: number; y: number; w: number; h: number; text: string }
export type Words = { id: string; is: 'words'; x: number; y: number; w: number; h: number; text: string }
// From one box or piece of text to another, never to nowhere. `bend` is how far its middle is off
// the straight line.
export type Arrow = { id: string; is: 'arrow'; from: string; to: string; both: boolean; bend: number; text: string }
// x and y in turn.
export type Stroke = { id: string; is: 'stroke'; points: number[] }

export type Item = Box | Words | Arrow | Stroke
export type Board = readonly Item[]

// What the screen sends. The picture is a PNG in base64. It is null until a moment after the last
// change, and when nothing was drawn by hand, since everything else can be told in words.
export type Drawing = { board: Board; picture: string | null }

export type BoardChange = { set: Item[]; gone: string[] }

export function changeOf(before: Board, after: Board): BoardChange {
  const had = new Map(before.map((item) => [item.id, JSON.stringify(item)]))
  const left = new Set(after.map(({ id }) => id))
  return {
    set: after.filter((item) => had.get(item.id) !== JSON.stringify(item)),
    gone: before.filter(({ id }) => !left.has(id)).map(({ id }) => id),
  }
}

export function withChange(board: Board, { set, gone }: BoardChange): Board {
  const items = new Map(board.map((item) => [item.id, item]))
  for (const id of gone) items.delete(id)
  for (const item of set) items.set(item.id, item)
  return [...items.values()]
}

type Changed = { type: 'board'; id: string; at: number } & BoardChange
export type BoardAt = { id: string; at: number; board: Board }

// Every state that a session saved, oldest first.
export function boardsIn(events: readonly { type: string }[]): BoardAt[] {
  let board: Board = []
  return events.filter((event): event is Changed => event.type === 'board').map((event) => {
    board = withChange(board, event)
    return { id: event.id, at: event.at, board }
  })
}

export type Placed = Box | Words
export const isPlaced = (item: Item): item is Placed => item.is !== 'arrow' && item.is !== 'stroke'
export const isBox = (item: Item): item is Box => isPlaced(item) && item.is !== 'words'
export const strokesOf = (board: Board) => board.filter((item) => item.is === 'stroke')

// A line of text for each thing on the board, which is how the models see it. All the drawing by hand
// is one line, because a stroke alone means nothing.
export type Line = { ids: string[]; text: string }

export function linesOf(board: Board): Line[] {
  const names = namesOf(board)
  const boxes = board.filter(isBox).map((box) => ({
    ids: [box.id],
    text: `${names.get(box.id)}${oneLine(box.text) ? ` (${box.is})` : ''}${whereabouts(box, board, names)}`,
  }))
  const arrows = board.filter((item) => item.is === 'arrow').map((arrow) => ({
    ids: [arrow.id],
    text: `${names.get(arrow.from)} ${arrow.both ? '<->' : '->'} ${names.get(arrow.to)}${oneLine(arrow.text) ? `: ${quoted(arrow.text)}` : ''}`,
  }))
  const words = board.filter((item) => item.is === 'words').map((some) => ({
    ids: [some.id],
    text: `written: ${names.get(some.id)}${whereabouts(some, board, names)}`,
  }))
  const strokes = strokesOf(board)
  const over = board.filter(isBox).filter((box) => strokes.some((stroke) => touches(edges(stroke.points), box)))
  const byHand = {
    ids: strokes.map(({ id }) => id),
    text: `drawn by hand: ${strokes.length} ${strokes.length === 1 ? 'stroke' : 'strokes'}${over.length ? `, at ${over.map(({ id }) => names.get(id)).join(', ')}` : ''}`,
  }
  return [...boxes, ...arrows, ...words, ...(strokes.length ? [byHand] : [])]
}

export function describeBoard(board: Board): string {
  return linesOf(board).map(({ text }) => text).join('\n')
}

// The same lines, for what is new (+), gone (-) and not as it was (~). Moving something around or
// making it bigger is no change.
export function changesIn(before: Board, after: Board): string[] {
  const old = new Map(linesOf(before).map((line) => [keyOf(line, before), line]))
  const now = new Map(linesOf(after).map((line) => [keyOf(line, after), line]))
  return [
    ...[...now].flatMap(([key, { ids, text }]) => {
      const was = old.get(key)
      if (!was) return [`+ ${text}`]
      if (key === HAND ? was.ids.join() === ids.join() : same(before, after, key)) return []
      return [key === HAND ? `~ ${text}` : `~ ${text}, before that ${was.text}`]
    }),
    ...[...old].filter(([key]) => !now.has(key)).map(([, { text }]) => `- ${text}`),
  ]
}

const HAND = 'by hand'
const keyOf = ({ ids }: Line, board: Board) => (board.find(({ id }) => id === ids[0])!.is === 'stroke' ? HAND : ids[0]!)

function same(before: Board, after: Board, id: string): boolean {
  const facts = (board: Board) => {
    const item = board.find((one) => one.id === id)!
    if (item.is === 'arrow') return [item.from, item.to, item.both, item.text]
    if (isBox(item)) return [item.is, item.text, around(item, board)?.id]
    return item.is === 'words' ? [item.text] : []
  }
  return JSON.stringify(facts(before)) === JSON.stringify(facts(after))
}

// Something long that was pasted in doesn't go along with every request.
const LONGEST_TEXT = 500
const oneLine = (text: string) => text.trim().slice(0, LONGEST_TEXT).replace(/\s*\n\s*/g, ' / ').replaceAll('"', "'")
const quoted = (text: string) => `"${oneLine(text)}"`

// What goes to or comes from a box that has no name, unless they were asked about that box.
export function throughNameless(board: Board, asked: ReadonlySet<string>): { boxes: string[]; lines: string[] } {
  const boxes = board.filter(isBox).filter((box) => !oneLine(box.text) && !asked.has(box.id)).map(({ id }) => id)
  const arrows = board.flatMap((item) => (item.is === 'arrow' && (boxes.includes(item.from) || boxes.includes(item.to)) ? [item] : []))
  return {
    boxes: boxes.filter((id) => arrows.some((arrow) => arrow.from === id || arrow.to === id)),
    lines: linesOf(board).filter(({ ids }) => arrows.some(({ id }) => id === ids[0])).map(({ text }) => text),
  }
}

// Two things with the same name are told apart by a number.
function namesOf(board: Board): Map<string, string> {
  const named = board.filter(isPlaced).map((item) => ({ id: item.id, name: oneLine(item.text) ? quoted(item.text) : `unnamed ${item.is}` }))
  return new Map(
    named.map(({ id, name }) => {
      const alike = named.filter((other) => other.name === name)
      return [id, alike.length > 1 ? `${name} [${alike.findIndex((other) => other.id === id) + 1}]` : name]
    }),
  )
}

export type Edges = { x: number; y: number; w: number; h: number }

export function edges(points: number[]): Edges {
  const xs = points.filter((_, i) => i % 2 === 0)
  const ys = points.filter((_, i) => i % 2 === 1)
  const [x, y] = [Math.min(...xs), Math.min(...ys)]
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

const gap = (a: Edges, b: Edges) =>
  Math.hypot(Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w), Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h))
const touches = (a: Edges, b: Edges) => gap(a, b) === 0
export const holds = (out: Edges, inn: Edges) => out.x <= inn.x && out.y <= inn.y && out.x + out.w >= inn.x + inn.w && out.y + out.h >= inn.y + inn.h

const NEAR = 40

// The smallest box around it. People draw a big one around others to say that they belong together.
const around = (item: Placed, board: Board) =>
  board
    .filter(isBox)
    .filter((box) => box.id !== item.id && box.w * box.h > item.w * item.h && holds(box, item))
    .sort((a, b) => a.w * a.h - b.w * b.h)[0]

function whereabouts(item: Placed, board: Board, names: Map<string, string>): string {
  const outer = around(item, board)
  if (outer) return `, inside ${names.get(outer.id)}`
  if (item.is !== 'words') return ''
  const next = board
    .filter(isBox)
    .filter((box) => gap(box, item) <= NEAR)
    .sort((a, b) => gap(a, item) - gap(b, item))[0]
  return next ? `, next to ${names.get(next.id)}` : ''
}
