import type { AreaGrade } from '@hotseat/core'

const RADIUS = 150
const LABEL_GAP = 16
const LINE = 18
const WRAP = 18
const HALF_WIDTH = 305

// One equal slice per area, reaching out as far as its score. The outer ring is 10.
export function ScoreChart({ areas }: { areas: AreaGrade[] }) {
  const step = (2 * Math.PI) / areas.length
  const labels = areas.map((area, i) => placeLabel(area, (i + 0.5) * step))
  const top = Math.min(-RADIUS, ...labels.map((l) => l.y)) - LINE
  const bottom = Math.max(RADIUS, ...labels.map((l) => l.y + l.lines.length * LINE)) + LINE

  return (
    <svg
      className="score-chart"
      viewBox={`${-HALF_WIDTH} ${top} ${2 * HALF_WIDTH} ${bottom - top}`}
      role="img"
      aria-label={areas.map((a) => `${a.name} ${a.score.toFixed(1)} out of 10`).join(', ')}
    >
      {areas.map((area, i) => (
        <path key={area.id} className="slice" d={slice(i * step, (i + 1) * step, (area.score / 10) * RADIUS)} />
      ))}
      {areas.map((area, i) => {
        const [x, y] = point(i * step, RADIUS)
        return <line key={area.id} className="ring" x2={x} y2={y} />
      })}
      <circle className="ring" r={RADIUS / 2} />
      <circle className="ring outer" r={RADIUS} />
      <text className={`ring-label ${areas.at(-1)!.score > 5 ? 'on-slice' : ''}`} x={-5} y={-RADIUS / 2 - 5}>5</text>
      <text className="ring-label" x={-5} y={-RADIUS - 5}>10</text>
      {labels.map(({ id, x, y, anchor, lines, score }) => (
        <text key={id} className="area-label" x={x} y={y} textAnchor={anchor}>
          {lines.map((line, i) => (
            <tspan key={i} x={x} dy={i === 0 ? LINE * 0.75 : LINE}>
              {line}
            </tspan>
          ))}
          <tspan className="area-score" x={x} dy={LINE}>
            {score}
          </tspan>
        </text>
      ))}
    </svg>
  )
}

// Angles start at the top and go clockwise.
const point = (angle: number, radius: number) => [Math.sin(angle) * radius, -Math.cos(angle) * radius] as const

function slice(from: number, to: number, radius: number): string {
  const [x1, y1] = point(from, radius)
  const [x2, y2] = point(to, radius)
  return `M0 0L${x1} ${y1}A${radius} ${radius} 0 0 1 ${x2} ${y2}Z`
}

function placeLabel({ id, name, score }: AreaGrade, angle: number) {
  const lines = wrap(name)
  const [x, y] = point(angle, RADIUS + LABEL_GAP)
  const height = (lines.length + 1) * LINE
  const anchor = Math.abs(x) < 1 ? ('middle' as const) : x > 0 ? ('start' as const) : ('end' as const)
  // Sits above its point at the top of the circle, beside it at the sides, below it at the bottom.
  return { id, x, y: y - (height / 2) * (1 + Math.cos(angle)), anchor, lines, score: score.toFixed(1) }
}

function wrap(name: string): string[] {
  const lines = ['']
  for (const word of name.split(/\s+/)) {
    const line = lines.at(-1)!
    if (line && line.length + word.length >= WRAP) lines.push(word)
    else lines[lines.length - 1] = line ? `${line} ${word}` : word
  }
  return lines
}
