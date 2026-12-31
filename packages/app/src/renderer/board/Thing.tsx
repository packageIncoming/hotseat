import { isBox, type Board, type Item } from '@hotseat/core/board'
import { memo } from 'react'
import { details, LINE, linesIn, nameArea, outerOnes, outline, routeOf, sizeOf, strokePath, type Point } from './geometry.ts'

type LinesProps = { lines: string[]; x: number; y: number; middle?: boolean }

// The first line's top is at y.
const Lines = ({ lines, x, y, middle }: LinesProps) => (
  <text x={x} y={y} textAnchor={middle ? 'middle' : undefined}>
    {lines.map((line, i) => (
      <tspan key={i} x={x} y={y + i * LINE + LINE / 2} dominantBaseline="central">
        {line || ' '}
      </tspan>
    ))}
  </text>
)

const LABEL_WIDTH = 200

export function Label({ text, at }: { text: string; at: Point }) {
  const { w, h } = sizeOf(text, LABEL_WIDTH)
  return (
    <>
      <rect className="label-back" x={at.x - w / 2 - 6} y={at.y - h / 2 - 1} width={w + 12} height={h + 2} />
      <Lines lines={linesIn(text, LABEL_WIDTH)} x={at.x} y={at.y - h / 2} middle />
    </>
  )
}

type ThingProps = {
  item: Item
  board: Board
  picked?: boolean
  // Its text is in the field that is open on top of it.
  untold?: boolean
}

// Only what looks different is drawn again. Most steps change one of many things.
const looksOf = ({ item, board, picked, untold }: ThingProps) => {
  const route = item.is === 'arrow' ? routeOf(item, board) : null
  return [item, picked, untold, route?.line, route?.heads, outerOnes(board).has(item.id)]
}
export const Thing = memo(Drawn, (before, now) => {
  const looks = looksOf(now)
  return looksOf(before).every((look, i) => look === looks[i])
})

function Drawn({ item, board, picked = false, untold = false }: ThingProps) {
  const look = `thing ${item.is === 'arrow' || item.is === 'stroke' || item.is === 'words' ? item.is : 'box'}${picked ? ' picked' : ''}`
  if (isBox(item)) {
    const around = outerOnes(board).has(item.id)
    const area = nameArea(item, around)
    const lines = linesIn(item.text, area.w)
    return (
      <g className={around ? `${look} around` : look} data-id={item.id} transform={`translate(${item.x} ${item.y})`}>
        <path className="shape" d={outline(item)} />
        <path className="line" d={details(item)} />
        {!untold && item.text && <Lines lines={lines} x={area.x + area.w / 2} y={area.y + (area.h - lines.length * LINE) / 2} middle />}
      </g>
    )
  }
  if (item.is === 'words') {
    return (
      <g className={look} data-id={item.id}>
        <rect className="words-back" x={item.x - 5} y={item.y - 3} width={item.w + 10} height={item.h + 6} />
        {!untold && <Lines lines={linesIn(item.text)} x={item.x} y={item.y} />}
      </g>
    )
  }
  const path = item.is === 'stroke' ? strokePath(item.points) : null
  const route = item.is === 'arrow' ? routeOf(item, board) : null
  const line = path ?? route?.line
  if (!line) return null
  return (
    <g className={look} data-id={item.id}>
      {picked && <path className="under" d={line} />}
      <path className="line" d={line} />
      {route && <path className="heads" d={route.heads} />}
      <path className="hit" d={line} />
      {item.is === 'arrow' && item.text && !untold && <Label text={item.text} at={route!.middle} />}
    </g>
  )
}
