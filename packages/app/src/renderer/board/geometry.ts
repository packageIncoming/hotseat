import { byId, edges, holds, insides, isBox, isPlaced, once, type Arrow, type Board, type Box, type Edges, type Item, type Placed, type Shape } from '@hotseat/core/board'

export type Point = { x: number; y: number }

export const LINE = 21
export const FONT_SIZE = 16
const PAD = 10
// The widest that text on its own gets before it goes on in the next line.
const WIDEST = 360

export const GRID = 10
export const snap = (n: number) => Math.round(n / GRID) * GRID

export const SIZES: Record<Shape, { w: number; h: number }> = {
  client: { w: 140, h: 70 },
  service: { w: 140, h: 60 },
  store: { w: 130, h: 80 },
  queue: { w: 170, h: 50 },
}

const TITLE_BAR = 12
const SLOTS = [10, 20, 30]
const lid = (h: number) => Math.min(11, h / 5)

type Size = { is: Shape; w: number; h: number }

// A window, a plain box, a drum, and a row of slots that things leave at the end of.
export function outline({ is, w, h }: Size): string {
  if (is !== 'store') return `M0 0H${w}V${h}H0Z`
  const r = lid(h)
  return `M0 ${r}A${w / 2} ${r} 0 0 1 ${w} ${r}V${h - r}A${w / 2} ${r} 0 0 1 0 ${h - r}Z`
}

export function details({ is, w, h }: Size): string {
  if (is === 'client') return `M0 ${TITLE_BAR}H${w}`
  if (is === 'queue') return SLOTS.map((x) => `M${w - x} 0V${h}`).join('')
  return is === 'store' ? `M0 ${lid(h)}A${w / 2} ${lid(h)} 0 0 0 ${w} ${lid(h)}` : ''
}

// Where the name goes, from the box's own corner. One with other things in it has its name at the top.
export function nameArea(box: Box, around: boolean): Edges {
  const top = { client: TITLE_BAR, store: 2 * lid(box.h), service: 0, queue: 0 }[box.is]
  const right = box.is === 'queue' ? SLOTS.at(-1)! : 0
  const h = box.h - top - (box.is === 'store' ? lid(box.h) / 2 : 0)
  return { x: PAD, y: top + (around ? PAD : 0), w: Math.max(20, box.w - right - 2 * PAD), h: around ? LINE * linesIn(box.text, box.w - right - 2 * PAD).length : h }
}

export const isAround = (box: Box, board: Board) => board.some((item) => item.id !== box.id && isPlaced(item) && holds(box, item))
// The boxes that have others in them.
export const outerOnes = once((board) => new Set([...insides(board)].flatMap(([{ id }, inside]) => (inside.length ? [id] : []))))

// Moving a box takes along what is in it.
export function withInside(ids: ReadonlySet<string>, board: Board): Set<string> {
  const all = new Set(ids)
  for (const box of board.filter(isBox)) {
    if (!ids.has(box.id)) continue
    for (const item of board) if (item.is !== 'arrow' && !all.has(item.id) && holds(box, edgesOf(item, board))) all.add(item.id)
  }
  return all
}

// ---- Text

let pen: CanvasRenderingContext2D | null = null
export const fontOf = () => `500 ${FONT_SIZE}px ${getComputedStyle(document.documentElement).getPropertyValue('--sans')}`

function widthOf(text: string): number {
  if (!pen) {
    pen = document.createElement('canvas').getContext('2d')!
    pen.font = fontOf()
  }
  return pen.measureText(text).width
}

const wrapped = new Map<string, string[]>()

export function linesIn(text: string, width = WIDEST): string[] {
  const key = `${Math.floor(width)} ${text}`
  let lines = wrapped.get(key)
  if (!lines) wrapped.set(key, (lines = text.split('\n').flatMap((line) => wrap(line, width))))
  return lines
}

function wrap(line: string, width: number): string[] {
  const lines = ['']
  for (const word of line.split(' ')) {
    const longer = lines.at(-1) ? `${lines.at(-1)} ${word}` : word
    if (widthOf(longer) <= width || !lines.at(-1)) lines[lines.length - 1] = longer
    else lines.push(word)
  }
  return lines
}

export function sizeOf(text: string, widest = WIDEST): { w: number; h: number } {
  const lines = linesIn(text, widest)
  return { w: Math.ceil(Math.max(...lines.map(widthOf))), h: lines.length * LINE }
}

// Big enough for its name.
export function fitted(box: Box, board: Board): Box {
  if (!box.text) return box
  const around = isAround(box, board)
  const area = nameArea(box, around)
  const widestWord = Math.max(...box.text.split(/\s+/).map(widthOf))
  const wider = widestWord > area.w ? { ...box, w: Math.ceil((box.w + widestWord - area.w) / GRID) * GRID } : box
  const missing = linesIn(wider.text, nameArea(wider, around).w).length * LINE + 6 - nameArea(wider, around).h
  return around || missing <= 0 ? wider : { ...wider, h: Math.ceil((wider.h + missing) / GRID) * GRID }
}

// ---- Arrows

export type Route = { line: string; heads: string; middle: Point }

const GAP = 4
const HEAD = 12
const APART = 44

const middleOf = ({ x, y, w, h }: Edges): Point => ({ x: x + w / 2, y: y + h / 2 })
function placed(board: Board, id: string): Placed | undefined {
  const item = byId(board).get(id)
  return item && isPlaced(item) ? item : undefined
}
const pairOf = ({ from, to }: Arrow) => [from, to].sort().join()
const byPair = once((board) => {
  const pairs = new Map<string, Arrow[]>()
  for (const item of board) if (item.is === 'arrow' && !pairs.get(pairOf(item))?.push(item)) pairs.set(pairOf(item), [item])
  return pairs
})

// Two between the same boxes would lie on top of each other, so they bow away from each other.
function bendOf(arrow: Arrow, board: Board): number {
  if (arrow.bend) return arrow.bend
  const between = byPair(board).get(pairOf(arrow)) ?? []
  const apart = (between.findIndex(({ id }) => id === arrow.id) - (between.length - 1) / 2) * APART
  return arrow.from < arrow.to ? apart : -apart
}

export function routeOf(arrow: Arrow, board: Board): Route | null {
  const from = placed(board, arrow.from)
  const to = placed(board, arrow.to)
  return from && to ? route(from, to, bendOf(arrow, board), arrow.both) : null
}

export function route(from: Edges, to: Edges, bend = 0, both = false): Route {
  const [a, b] = [middleOf(from), middleOf(to)]
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
  // Pulling the curve this far takes its middle half as far.
  const pull = { x: (a.x + b.x) / 2 - ((b.y - a.y) / length) * bend * 2, y: (a.y + b.y) / 2 + ((b.x - a.x) / length) * bend * 2 }
  const start = leaving(from, bend ? pull : b)
  const end = leaving(to, bend ? pull : a)
  const via = bend ? pull : { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }
  const n = (value: number) => value.toFixed(1)
  return {
    line: `M${n(start.x)} ${n(start.y)}Q${n(via.x)} ${n(via.y)} ${n(end.x)} ${n(end.y)}`,
    heads: head(via, end) + (both ? head(via, start) : ''),
    middle: { x: start.x / 4 + via.x / 2 + end.x / 4, y: start.y / 4 + via.y / 2 + end.y / 4 },
  }
}

// How far off the straight line a point is, which is what `bend` holds.
export function bendTo(arrow: Arrow, point: Point, board: Board): number {
  const [from, to] = [placed(board, arrow.from), placed(board, arrow.to)]
  if (!from || !to) return arrow.bend
  const [a, b] = [middleOf(from), middleOf(to)]
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
  const off = ((point.y - a.y) * (b.x - a.x) - (point.x - a.x) * (b.y - a.y)) / length
  return Math.abs(off) < 8 ? 0 : Math.round(off)
}

// Where a line from the middle of a box towards a point comes out of it.
function leaving(box: Edges, towards: Point): Point {
  const middle = middleOf(box)
  const [dx, dy] = [towards.x - middle.x, towards.y - middle.y]
  const length = Math.hypot(dx, dy) || 1
  const part = Math.min((box.w / 2 + GAP) / Math.abs(dx || 0.001), (box.h / 2 + GAP) / Math.abs(dy || 0.001), Math.max(1, length) / length)
  return { x: middle.x + dx * part, y: middle.y + dy * part }
}

function head(from: Point, tip: Point): string {
  const angle = Math.atan2(tip.y - from.y, tip.x - from.x)
  const corner = (turn: number) => `L${(tip.x - HEAD * Math.cos(angle + turn)).toFixed(1)} ${(tip.y - HEAD * Math.sin(angle + turn)).toFixed(1)}`
  return `M${tip.x.toFixed(1)} ${tip.y.toFixed(1)}${corner(0.45)}${corner(-0.45)}Z`
}

// ---- Strokes

export function strokePath(points: number[]): string {
  const count = points.length / 2
  if (count === 1) return `M${points[0]} ${points[1]}h0.1`
  const at = (i: number): Point => {
    const kept = 2 * Math.max(0, Math.min(count - 1, i))
    return { x: points[kept]!, y: points[kept + 1]! }
  }
  // A curve through every point, that leaves each in the direction of the line between its neighbors.
  let path = `M${points[0]} ${points[1]}`
  for (let i = 0; i < count - 1; i++) {
    const [before, from, to, after] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    const values = [from.x + (to.x - before.x) / 6, from.y + (to.y - before.y) / 6, to.x - (after.x - from.x) / 6, to.y - (after.y - from.y) / 6, to.x, to.y]
    path += `C${values.map((value) => Math.round(value * 10) / 10).join(' ')}`
  }
  return path
}

const KEPT = 1.2

// Leaves out the points that a line between their neighbors passes close enough to.
export function simpler(points: number[]): number[] {
  const count = points.length / 2
  if (count < 3) return points.map(Math.round)
  const at = (i: number): Point => ({ x: points[2 * i]!, y: points[2 * i + 1]! })
  const kept = new Set([0, count - 1])
  const spans: [number, number][] = [[0, count - 1]]
  for (let span = spans.pop(); span; span = spans.pop()) {
    const [first, last] = span
    const [a, b] = [at(first), at(last)]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    let furthest = KEPT
    let where = -1
    for (let i = first + 1; i < last; i++) {
      const p = at(i)
      const off = length ? Math.abs((p.y - a.y) * (b.x - a.x) - (p.x - a.x) * (b.y - a.y)) / length : Math.hypot(p.x - a.x, p.y - a.y)
      if (off > furthest) [furthest, where] = [off, i]
    }
    if (where < 0) continue
    kept.add(where)
    spans.push([first, where], [where, last])
  }
  return [...kept].sort((a, b) => a - b).flatMap((i) => [Math.round(at(i).x), Math.round(at(i).y)])
}

// ---- All of it

export function edgesOf(item: Item, board: Board): Edges {
  if (item.is === 'stroke') return edges(item.points)
  if (isPlaced(item)) return item
  const middle = routeOf(item, board)?.middle ?? { x: 0, y: 0 }
  const { w, h } = item.text ? sizeOf(item.text, 200) : { w: 0, h: 0 }
  return { x: middle.x - w / 2, y: middle.y - h / 2, w, h }
}

export function boundsOf(board: Board): Edges | null {
  if (!board.length) return null
  const all = board.map((item) => edgesOf(item, board))
  const [x, y] = [Math.min(...all.map((one) => one.x)), Math.min(...all.map((one) => one.y))]
  return { x, y, w: Math.max(...all.map((one) => one.x + one.w)) - x, h: Math.max(...all.map((one) => one.y + one.h)) - y }
}

// What lies under what: boxes around others, arrows, the other boxes, then text and drawing on top.
export function inLayers(board: Board): Item[] {
  const layer = (item: Item) => (isBox(item) ? (outerOnes(board).has(item.id) ? 0 : 2) : { arrow: 1, words: 3, stroke: 4 }[item.is])
  const area = (item: Item) => (isBox(item) ? item.w * item.h : 0)
  return board.toSorted((a, b) => layer(a) - layer(b) || area(b) - area(a))
}
