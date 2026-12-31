import { isBox, isPlaced, linesOf, SHAPES, type Board, type Drawing, type Item, type Shape } from '@hotseat/core/board'
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { flushSync } from 'react-dom'
import { Choices } from '../look/index.ts'
import { copied, moved, named, reshaped, swap, turned, without } from './changes.ts'
import { bendTo, boundsOf, details, edgesOf, fitted, inLayers, outline, route, routeOf, simpler, SIZES, snap, strokePath, type Point } from './geometry.ts'
import { NameField } from './NameField.tsx'
import { Thing } from './Thing.tsx'
import { useBoard } from './useBoard.ts'
import './board.css'

type Tool = 'pick' | Shape | 'arrow' | 'words' | 'pen'
type View = { x: number; y: number; zoom: number }

type Gesture =
  | { is: 'pan'; from: Point; view: View }
  | { is: 'move'; ids: ReadonlySet<string>; from: Point; by: Point }
  | { is: 'size'; id: string; corner: string; to: Point }
  | { is: 'bend'; id: string; to: Point }
  | { is: 'place'; shape: Shape; from: Point; to: Point }
  | { is: 'link'; from: string; start: Point; to: Point; over: string | null }
  | { is: 'pen'; points: number[] }
  | { is: 'write'; at: Point }
  | { is: 'around'; from: Point; to: Point; also: ReadonlySet<string> }

const NAMES: Record<Tool, string> = { pick: 'Pick', client: 'Client', service: 'Service', store: 'Store', queue: 'Queue', arrow: 'Arrow', words: 'Text', pen: 'Pen' }
const TOOLS = Object.keys(NAMES) as Tool[]
const isShape = (tool: Tool): tool is Shape => (SHAPES as readonly string[]).includes(tool)
// The smallest box, and the furthest a click may slip before it is a drag.
const LEAST = { w: 60, h: 40 }
const SLIP = 5
const STEP = 10
const PAN = 60
const ZOOMS = { least: 0.25, most: 3 }
const NONE: ReadonlySet<string> = new Set()
const CORNERS = ['nw', 'ne', 'sw', 'se']

export function Whiteboard({ onDraw }: { onDraw(drawing: Drawing): void }) {
  const { board, past, future, change, settle, undo, redo, stillAtIt, latest } = useBoard(onDraw)
  const [tool, setTool] = useState<Tool>('pick')
  const [chosen, setPicked] = useState(NONE)
  const [over, setOver] = useState<string | null>(null)
  // The start of an arrow that is made with two clicks or from the keyboard.
  const [linkStart, setLinkFrom] = useState<string | null>(null)
  const [naming, setNaming] = useState<{ id: string; fresh: boolean } | null>(null)
  const [view, setView] = useState<View>({ x: 0, y: 0, zoom: 1 })
  const [gesture, setGesture] = useState<Gesture | null>(null)

  const host = useRef<HTMLDivElement>(null)
  const surface = useRef<SVGSVGElement>(null)
  const doing = useRef<Gesture | null>(null)
  const seen = useRef(view)
  const spaceDown = useRef(false)
  const count = useRef(0)

  const newId = () => `i${++count.current}`
  const go = (next: Gesture | null) => {
    doing.current = next
    setGesture(next)
  }
  const look = (next: View) => {
    seen.current = next
    setView(next)
  }
  const focus = () => host.current?.focus()

  // Undo can take away what is picked.
  const there = new Set(board.map(({ id }) => id))
  const picked = new Set([...chosen].filter((id) => there.has(id)))
  const linkFrom = linkStart && there.has(linkStart) ? linkStart : null
  const shown = gesture ? withGesture(board, gesture) : board
  const one = picked.size === 1 ? board.find(({ id }) => picked.has(id)) : undefined

  // ---- Where things are

  const inWindow = (event: { clientX: number; clientY: number }): Point => {
    const { left, top } = surface.current!.getBoundingClientRect()
    return { x: event.clientX - left, y: event.clientY - top }
  }
  const onBoard = (at: Point): Point => ({ x: (at.x - seen.current.x) / seen.current.zoom, y: (at.y - seen.current.y) / seen.current.zoom })
  const thingAt = (event: { clientX: number; clientY: number }) =>
    document.elementFromPoint(event.clientX, event.clientY)?.closest<SVGElement>('[data-id]')?.dataset.id ?? null
  const canHold = (id: string | null): id is string => board.some((item) => item.id === id && isPlaced(item))

  function zoomTo(wanted: number, around?: Point) {
    const { width, height } = surface.current!.getBoundingClientRect()
    const at = around ?? { x: width / 2, y: height / 2 }
    const zoom = Math.max(ZOOMS.least, Math.min(ZOOMS.most, wanted))
    const { x, y } = onBoard(at)
    look({ x: at.x - x * zoom, y: at.y - y * zoom, zoom })
  }

  function showAll() {
    const bounds = boundsOf(latest())
    if (!bounds) return look({ x: 0, y: 0, zoom: 1 })
    const { width, height } = surface.current!.getBoundingClientRect()
    const zoom = Math.max(ZOOMS.least, Math.min(1, (width - 80) / bounds.w, (height - 80) / bounds.h))
    look({ x: (width - bounds.w * zoom) / 2 - bounds.x * zoom, y: (height - bounds.h * zoom) / 2 - bounds.y * zoom, zoom })
  }

  useEffect(() => {
    // Not through React, which doesn't let a wheel event be stopped.
    const turn = (event: WheelEvent) => {
      event.preventDefault()
      const { x, y, zoom } = seen.current
      if (event.ctrlKey || event.metaKey) return zoomTo(zoom * Math.exp(-event.deltaY * 0.0025), inWindow(event))
      const [across, down] = event.shiftKey && !event.deltaX ? [event.deltaY, 0] : [event.deltaX, event.deltaY]
      look({ x: x - across, y: y - down, zoom })
    }
    const on = surface.current!
    on.addEventListener('wheel', turn, { passive: false })
    focus()
    return () => on.removeEventListener('wheel', turn)
  }, [])

  // ---- What can be done

  function choose(next: Tool) {
    setTool(next)
    setLinkFrom(null)
    if (next !== 'arrow') return
    const ends = [...picked].filter(canHold)
    if (ends.length === 2) link(ends[0]!, ends[1]!)
  }

  function name(id: string, fresh = false) {
    if (board.find((item) => item.id === id)?.is === 'stroke') return
    setPicked(new Set([id]))
    setNaming({ id, fresh })
  }

  // They get to see it when it has a name, not while it is a box with nothing in it.
  function add(items: Item[], toName: Item) {
    change([...latest(), ...items], true)
    setTool('pick')
    setPicked(new Set([toName.id]))
    setNaming({ id: toName.id, fresh: true })
  }

  function link(from: string, to: string) {
    setTool('pick')
    setLinkFrom(null)
    if (from === to) return
    const id = newId()
    change([...latest(), { id, is: 'arrow', from, to, both: false, bend: 0, text: '' }])
    setPicked(new Set([id]))
  }

  function place(shape: Shape, from: Point, to: Point) {
    const box = boxFrom(newId(), shape, from, to)
    add([box], box)
  }

  function write(at: Point) {
    const words: Item = { id: newId(), is: 'words', x: snap(at.x), y: snap(at.y - 10), w: 0, h: 21, text: '' }
    add([words], words)
  }

  function remove() {
    change(without(latest(), picked))
    setPicked(NONE)
  }

  function copy() {
    const next = copied(latest(), picked, newId)
    if (!next.copies.size) return
    change(next.board)
    setPicked(next.copies)
  }

  function rename(id: string, text: string, closes: boolean) {
    const next = named(latest(), id, text)
    if (naming?.fresh || next === latest()) settle(next)
    else {
      // The first time it changes is the step to go back to.
      change(next)
      if (!closes) setNaming({ id, fresh: true })
    }
    if (!closes) return
    setNaming(null)
    if (!next.some((item) => item.id === id)) setPicked(NONE)
    focus()
  }

  // ---- Mouse, pen and finger

  function down(event: PointerEvent<SVGSVGElement>) {
    if (doing.current) return
    const at = onBoard(inWindow(event))
    if (event.button === 1 || event.button === 2 || spaceDown.current) go({ is: 'pan', from: { x: event.clientX, y: event.clientY }, view })
    else if (event.button !== 0) return
    else {
      const target = event.target as Element
      const id = target.closest<SVGElement>('[data-id]')?.dataset.id ?? null
      const handle = target.closest<SVGElement>('[data-handle]')?.dataset.handle
      if (tool === 'pen') go({ is: 'pen', points: [at.x, at.y] })
      else if (isShape(tool)) go({ is: 'place', shape: tool, from: at, to: at })
      else if (tool === 'words') go({ is: 'write', at })
      else if (tool === 'arrow' || handle === 'link') {
        if (!canHold(id)) return setLinkFrom(null)
        if (linkFrom && linkFrom !== id) return link(linkFrom, id)
        go({ is: 'link', from: id, start: at, to: at, over: id })
      } else if (id && handle === 'bend') go({ is: 'bend', id, to: at })
      else if (id && handle) go({ is: 'size', id, corner: handle, to: at })
      else if (id) {
        const ids = event.shiftKey ? toggled(picked, id) : picked.has(id) ? picked : new Set([id])
        setPicked(ids)
        go({ is: 'move', ids, from: at, by: { x: 0, y: 0 } })
      } else {
        if (!event.shiftKey) setPicked(NONE)
        go({ is: 'around', from: at, to: at, also: event.shiftKey ? picked : NONE })
      }
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function move(event: PointerEvent<SVGSVGElement>) {
    const now = doing.current
    if (!now) return setOver(thingAt(event))
    const at = onBoard(inWindow(event))
    if (now.is === 'pan') return look({ ...now.view, x: now.view.x + event.clientX - now.from.x, y: now.view.y + event.clientY - now.from.y })
    if (now.is !== 'around') stillAtIt()
    if (now.is === 'move') go({ ...now, by: { x: snap(at.x - now.from.x), y: snap(at.y - now.from.y) } })
    else if (now.is === 'link') {
      const id = thingAt(event)
      go({ ...now, to: at, over: canHold(id) ? id : null })
    } else if (now.is === 'pen') {
      const more = event.nativeEvent.getCoalescedEvents().flatMap((one) => Object.values(onBoard(inWindow(one))))
      go({ ...now, points: [...now.points, ...(more.length ? more : [at.x, at.y])] })
    } else if (now.is !== 'write') go({ ...now, to: at })
  }

  function up() {
    const now = doing.current
    if (!now) return
    go(null)
    if (now.is === 'place') return place(now.shape, now.from, now.to)
    if (now.is === 'write') return write(now.at)
    if (now.is === 'around') return setPicked(new Set([...now.also, ...within(board, now.from, now.to)]))
    if (now.is === 'link') return endLink(now)
    if (now.is === 'move' && !now.by.x && !now.by.y) return
    if (now.is !== 'pan') change(withGesture(latest(), now.is === 'pen' ? { ...now, points: simpler(now.points) } : now, newId))
  }

  function endLink({ from, start, to, over }: Extract<Gesture, { is: 'link' }>) {
    if (over && over !== from) return link(from, over)
    if (Math.hypot(to.x - start.x, to.y - start.y) < SLIP * 2) {
      // Only clicked, so the next click says where it goes.
      setTool('arrow')
      return setLinkFrom(from)
    }
    if (over) return setTool('pick')
    // Let go over nothing: there is a new box there.
    const box = boxFrom(newId(), 'service', to, to)
    add([box, { id: newId(), is: 'arrow', from, to: box.id, both: false, bend: 0, text: '' }], box)
    setLinkFrom(null)
  }

  // ---- Keys

  function press(event: KeyboardEvent) {
    // The field for a name, and the buttons on top, have their own keys.
    if (event.target !== host.current) return
    const { key, shiftKey } = event
    // What the mouse has hold of can't go away or change in the middle of it.
    if (doing.current && key !== 'Escape') return event.preventDefault()
    const command = event.ctrlKey || event.metaKey
    const act = (what: () => void) => {
      event.preventDefault()
      what()
    }
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key]
    if (command) {
      const letter = key.toLowerCase()
      if (letter === 'z') act(shiftKey ? redo : undo)
      else if (letter === 'y') act(redo)
      else if (letter === 'a') act(() => setPicked(new Set(board.map(({ id }) => id))))
      else if (letter === 'd') act(copy)
    } else if (event.altKey) return
    else if (by) {
      act(() => {
        if (picked.size) change(moved(latest(), picked, { x: by[0]! * STEP, y: by[1]! * STEP }))
        else look({ ...view, x: view.x - by[0]! * PAN, y: view.y - by[1]! * PAN })
      })
    } else if (key === 'Tab') {
      const things = board.filter((item) => tool !== 'arrow' || isPlaced(item)).toSorted(readingOrder(board))
      const at = things.findIndex(({ id }) => picked.has(id))
      const next = things[at < 0 ? (shiftKey ? things.length - 1 : 0) : at + (shiftKey ? -1 : 1)]
      // Past the last one, it leaves the whiteboard as usual.
      if (next) act(() => setPicked(new Set([next.id])))
      else setPicked(NONE)
    } else if (key === 'Enter' || key === 'F2') act(enter)
    else if (key === 'Delete' || key === 'Backspace') act(remove)
    else if (key === 'Escape') {
      act(() => {
        go(null)
        if (tool === 'pick') setPicked(NONE)
        choose('pick')
      })
    } else if (key === ' ') act(() => void (spaceDown.current = true))
    else if (key === '+' || key === '=') act(() => zoomTo(view.zoom * 1.2))
    else if (key === '-') act(() => zoomTo(view.zoom / 1.2))
    else if (key === '0') act(showAll)
    else if (TOOLS[Number(key) - 1]) act(() => choose(TOOLS[Number(key) - 1]!))
    // Typing names what is picked. The letter itself lands in the field that opens, also when it takes
    // more than one key, as é does.
    else if ((key.length === 1 || key === 'Dead' || key === 'Process') && one) flushSync(() => name(one.id))
  }

  function enter() {
    const { width, height } = surface.current!.getBoundingClientRect()
    // Next to what is picked, or else in the middle of what they see.
    const beside = one && isPlaced(one) ? { x: one.x + one.w + 130, y: one.y + one.h / 2 } : onBoard({ x: width / 2, y: height / 2 })
    if (isShape(tool)) place(tool, beside, beside)
    else if (tool === 'words') write(beside)
    else if (tool === 'arrow') {
      if (linkFrom && one && canHold(one.id)) link(linkFrom, one.id)
      else if (one && canHold(one.id)) setLinkFrom(one.id)
    } else if (one) name(one.id)
  }

  const hovered = tool === 'pick' && !gesture && !naming && over ? board.find((item) => item.id === over && isPlaced(item)) : undefined
  const toName = naming && board.find(({ id }) => id === naming.id)
  const about = one && linesOf(board).find(({ ids }) => ids.includes(one.id))?.text

  return (
    <div className="work board">
      <div className="work-bar">
        {/* With a mouse, the keys go on working on the whiteboard after a tool is picked. */}
        <div className="board-tools" onPointerUp={() => setTimeout(focus)}>
          <Choices label="Tool" hideLabel fit value={tool} onChange={choose} options={TOOLS.map((value, i) => ({ value, label: <ToolName tool={value} digit={i + 1} /> }))} />
        </div>
        <div className="work-run">
          {/* A name that is being typed goes in first. */}
          <button className="txt" disabled={!past.length} onMouseDown={naming ? undefined : keepFocus} onClick={undo}>
            Undo
          </button>
          <button className="txt" disabled={!future.length} onMouseDown={naming ? undefined : keepFocus} onClick={redo}>
            Redo
          </button>
        </div>
      </div>
      <div
        className="board-room"
        ref={host}
        tabIndex={0}
        role="application"
        aria-label="Whiteboard. The digits pick a tool, Enter places or names, Tab goes from one thing to the next."
        onKeyDown={press}
        onKeyUp={(event) => event.key === ' ' && (spaceDown.current = false)}
        onBlur={() => (spaceDown.current = false)}
      >
        <svg
          ref={surface}
          className={`board-surface ${gesture?.is === 'pan' ? 'panning' : tool === 'pick' ? '' : 'drawing'}`}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => go(null)}
          onPointerLeave={() => setOver(null)}
          onContextMenu={(event) => event.preventDefault()}
          onDoubleClick={(event) => {
            const id = thingAt(event)
            if (tool !== 'pick') return
            if (id) name(id)
            else write(onBoard(inWindow(event)))
          }}
        >
          <Dots {...view} />
          <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
            {inLayers(shown).map((item) => (
              <Thing
                key={item.id}
                item={item}
                board={shown}
                picked={picked.has(item.id) || linkFrom === item.id || (gesture?.is === 'link' && gesture.over === item.id)}
                untold={naming?.id === item.id}
              />
            ))}
            {gesture?.is === 'pen' && (
              <g className="thing stroke">
                <path className="line" d={strokePath(gesture.points)} />
              </g>
            )}
            {gesture?.is === 'link' && gesture.over !== gesture.from && <Growing gesture={gesture} board={board} />}
            {gesture?.is === 'around' && <rect className="board-around" {...rectOf(gesture.from, gesture.to)} />}
            {tool === 'pick' && !gesture && !naming && one && <Handles item={one} board={board} />}
            {hovered && <Ends item={hovered} board={board} />}
          </g>
        </svg>
        {toName && toName.is !== 'stroke' && (
          <NameField key={toName.id} item={toName} board={board} view={view} onTyping={stillAtIt} onSettle={(text, closes) => rename(toName.id, text, closes)} />
        )}
        {board.length === 0 && !gesture && (
          <p className="board-hint muted">
            Draw it here while you talk. Take a shape and click where it goes, then drag from its edge to connect it. A double click writes text.
          </p>
        )}
        {linkFrom && <p className="board-hint low">Now pick where the arrow goes.</p>}
        {picked.size > 0 && !naming && !gesture && !linkFrom && (
          <div className="board-picked">
            {one && isBox(one) && (
              <Choices label="What it is" hideLabel fit value={one.is} onChange={(is) => change(reshaped(board, one.id, is))} options={SHAPES.map((value) => ({ value, label: NAMES[value] }))} />
            )}
            {one?.is === 'arrow' && (
              <>
                <Choices
                  label="Which way it goes"
                  hideLabel
                  fit
                  value={one.both}
                  onChange={(both) => change(swap(board, { ...one, both }))}
                  options={[
                    { value: false, label: 'One way' },
                    { value: true, label: 'Both ways' },
                  ]}
                />
                {!one.both && (
                  <button className="txt" onMouseDown={keepFocus} onClick={() => change(turned(board, one))}>
                    Turn around
                  </button>
                )}
              </>
            )}
            {one && one.is !== 'stroke' && (
              <button className="txt" onClick={() => name(one.id)}>
                {one.is === 'words' ? 'Edit' : one.text ? 'Rename' : 'Name it'}
              </button>
            )}
            {one?.is !== 'arrow' && (
              <button className="txt" onMouseDown={keepFocus} onClick={copy}>
                Copy
              </button>
            )}
            <button className="txt" onMouseDown={keepFocus} onClick={remove}>
              Delete
            </button>
          </div>
        )}
        <div className="board-zoom">
          <button className="txt" aria-label="Zoom out" onMouseDown={keepFocus} onClick={() => zoomTo(view.zoom / 1.2)}>
            −
          </button>
          <span className="muted">{Math.round(view.zoom * 100)}%</span>
          <button className="txt" aria-label="Zoom in" onMouseDown={keepFocus} onClick={() => zoomTo(view.zoom * 1.2)}>
            +
          </button>
          <button className="txt" onMouseDown={keepFocus} onClick={showAll}>
            Show all
          </button>
        </div>
      </div>
      <p className="unseen" role="status">
        {about}
      </p>
    </div>
  )
}

function ToolName({ tool, digit }: { tool: Tool; digit: number }) {
  return (
    <span className="tool">
      {isShape(tool) && (
        <svg viewBox="-3 -3 66 46" aria-hidden="true">
          <path d={outline({ is: tool, w: 60, h: 40 }) + details({ is: tool, w: 60, h: 40 })} />
        </svg>
      )}
      {NAMES[tool]}
      <span className="tool-key">{digit}</span>
    </span>
  )
}

// So that an empty whiteboard shows that it moves.
function Dots({ x, y, zoom }: View) {
  const apart = 40 * zoom * (zoom < 0.6 ? 2 : 1)
  return (
    <>
      <pattern id="board-dots" width={apart} height={apart} x={x} y={y} patternUnits="userSpaceOnUse">
        <circle className="board-dot" cx="1.5" cy="1.5" r="1.5" />
      </pattern>
      <rect width="100%" height="100%" fill="url(#board-dots)" />
    </>
  )
}

function Growing({ gesture: { from, to, over }, board }: { gesture: Extract<Gesture, { is: 'link' }>; board: Board }) {
  const start = board.find(({ id }) => id === from)!
  const end = board.find(({ id }) => id === over)
  const { line, heads } = route(edgesOf(start, board), end ? edgesOf(end, board) : { ...to, w: 0, h: 0 })
  return (
    <g className="thing arrow">
      <path className="line" d={line} />
      <path className="heads" d={heads} />
    </g>
  )
}

function Handles({ item, board }: { item: Item; board: Board }) {
  if (item.is === 'arrow') {
    const middle = routeOf(item, board)?.middle
    const down = item.text ? edgesOf(item, board).h / 2 + 12 : 0
    return middle ? <circle className="board-handle bend" data-id={item.id} data-handle="bend" cx={middle.x} cy={middle.y + down} r="7" /> : null
  }
  if (!isBox(item)) return null
  return CORNERS.map((corner) => (
    <rect
      key={corner}
      className={`board-handle ${corner}`}
      data-id={item.id}
      data-handle={corner}
      x={item.x + (corner.includes('e') ? item.w : 0) - 6}
      y={item.y + (corner.includes('s') ? item.h : 0) - 6}
      width="12"
      height="12"
    />
  ))
}

// Where an arrow can be pulled out.
function Ends({ item, board }: { item: Item; board: Board }) {
  const { x, y, w, h } = edgesOf(item, board)
  const [across, down] = item.is === 'words' ? [9, 9] : [0, 0]
  const places = [[x + w / 2, y - down], [x + w + across, y + h / 2], [x + w / 2, y + h + down], [x - across, y + h / 2]]
  return places.map(([cx, cy], i) => (
    <g key={i} data-id={item.id} data-handle="link">
      <circle className="board-reach" cx={cx} cy={cy} r="13" />
      <circle className="board-handle link" cx={cx} cy={cy} r="6" />
    </g>
  ))
}

// ---- What a gesture makes of the whiteboard, while it goes on and when it is over

function withGesture(board: Board, gesture: Gesture, newId?: () => string): Board {
  switch (gesture.is) {
    case 'move':
      return moved(board, gesture.ids, gesture.by)
    case 'bend': {
      const arrow = board.find(({ id }) => id === gesture.id)
      return arrow?.is === 'arrow' ? swap(board, { ...arrow, bend: bendTo(arrow, gesture.to, board) }) : board
    }
    case 'size': {
      const box = board.find(({ id }) => id === gesture.id)
      if (!box || !isBox(box)) return board
      const left = gesture.corner.includes('w')
      const top = gesture.corner.includes('n')
      const w = Math.max(LEAST.w, snap(left ? box.x + box.w - gesture.to.x : gesture.to.x - box.x))
      const h = Math.max(LEAST.h, snap(top ? box.y + box.h - gesture.to.y : gesture.to.y - box.y))
      const sized = fitted({ ...box, w, h }, board)
      return swap(board, { ...sized, x: left ? box.x + box.w - sized.w : box.x, y: top ? box.y + box.h - sized.h : box.y })
    }
    case 'place':
      return [...board, boxFrom('new', gesture.shape, gesture.from, gesture.to)]
    case 'pen':
      return newId ? [...board, { id: newId(), is: 'stroke', points: gesture.points }] : board
    default:
      return board
  }
}

// Pulled open, or as big as they usually are around where it was clicked.
function boxFrom(id: string, is: Shape, from: Point, to: Point): Item {
  const pulled = rectOf(from, to)
  if (pulled.width >= LEAST.w / 2 && pulled.height >= LEAST.h / 2) {
    return { id, is, x: snap(pulled.x), y: snap(pulled.y), w: Math.max(LEAST.w, snap(pulled.width)), h: Math.max(LEAST.h, snap(pulled.height)), text: '' }
  }
  const { w, h } = SIZES[is]
  return { id, is, x: snap(to.x - w / 2), y: snap(to.y - h / 2), w, h, text: '' }
}

const rectOf = (a: Point, b: Point) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) })

function within(board: Board, from: Point, to: Point): string[] {
  const { x, y, width, height } = rectOf(from, to)
  return board.flatMap((item) => {
    const at = edgesOf(item, board)
    return at.x >= x && at.y >= y && at.x + at.w <= x + width && at.y + at.h <= y + height ? [item.id] : []
  })
}

function toggled(ids: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(ids)
  if (!next.delete(id)) next.add(id)
  return next
}

const readingOrder = (board: Board) => (a: Item, b: Item) => {
  const [one, two] = [edgesOf(a, board), edgesOf(b, board)]
  return Math.round(one.y / 60) - Math.round(two.y / 60) || one.x - two.x
}

const keepFocus = (event: { preventDefault(): void }) => event.preventDefault()
