import type { AreaGrade } from '@hotseat/core'

const RADIUS = 150
const LABEL_GAP = 18
const LINE = 19
const WRAP = 14
// About as wide as a letter gets, at the larger size of a small window.
const LETTER = 10.4
// What a chart with words around it usually takes, so that an empty one is the same size.
const EMPTY = 265

// One equal slice per area that has a score, reaching out as far as that. The outer ring is 10. Empty while the
// report is still being written.
export function ScoreChart({ areas: all }: { areas: Pick<AreaGrade, 'id' | 'name' | 'score'>[] }) {
  const areas = all.flatMap(({ id, name, score }) => (score === null ? [] : [{ id, name, score }]))
  const step = (2 * Math.PI) / areas.length
  const labels = areas.map((area, i) => placeLabel(area, (i + 0.5) * step))
  const top = Math.min(-RADIUS - 10, ...labels.map((l) => l.y)) - LINE
  const bottom = Math.max(RADIUS, ...labels.map((l) => l.y + (l.lines.length + 1) * LINE)) + LINE
  const side = Math.max(areas.length > 0 ? RADIUS + 12 : EMPTY, ...labels.map((l) => Math.abs(l.x) + LETTER * Math.max(...l.lines.map((line) => line.length))))
  const scores = areas.map((area) => area.score)
  const lowest = Math.min(...scores) < Math.max(...scores) ? Math.min(...scores) : null

  return (
    <svg
      className="score-chart"
      viewBox={`${-side} ${top} ${2 * side} ${bottom - top}`}
      role="img"
      aria-label={areas.length > 0 ? areas.map((a) => `${a.name} ${a.score.toFixed(1)} out of 10`).join(', ') : 'No scores yet'}
    >
      <circle className="ground" r={RADIUS} />
      {areas.map((area, i) => (
        <path
          key={area.id}
          className={area.score === lowest ? 'slice lowest' : 'slice'}
          d={slice(i * step, (i + 1) * step, (area.score / 10) * RADIUS)}
        />
      ))}
      <circle className="ring" r={RADIUS / 2} />
      <circle className="ring outer" r={RADIUS} />
      <text className="ring-label" y={-RADIUS - 8}>
        10
      </text>
      {labels.map(({ id, x, y, anchor, lines, score }) => (
        <text key={id} x={x} y={y} textAnchor={anchor}>
          <tspan className="value" x={x} dy="0.72em">
            {score}
          </tspan>
          {lines.map((line, i) => (
            <tspan key={i} x={x} dy={i === 0 ? '1.3em' : '1.15em'}>
              {line}
            </tspan>
          ))}
        </text>
      ))}
    </svg>
  )
}

// Angles start at the top and go clockwise.
const point = (angle: number, radius: number) => [Math.sin(angle) * radius, -Math.cos(angle) * radius] as const

function slice(from: number, to: number, radius: number): string {
  // An arc that ends where it began isn't drawn at all, so the only slice there is takes two.
  if (to - from > 6) return `M0 ${-radius}A${radius} ${radius} 0 0 1 0 ${radius}A${radius} ${radius} 0 0 1 0 ${-radius}Z`
  const [x1, y1] = point(from, radius)
  const [x2, y2] = point(to, radius)
  return `M0 0L${x1} ${y1}A${radius} ${radius} 0 0 1 ${x2} ${y2}Z`
}

function placeLabel({ id, name, score }: { id: string; name: string; score: number }, angle: number) {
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
