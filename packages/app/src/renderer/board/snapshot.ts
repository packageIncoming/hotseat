import { isBox, type Board } from '@hotseat/core/board'
import { boundsOf, details, fontOf, inLayers, isAround, LINE, linesIn, nameArea, outline, routeOf, sizeOf, strokePath } from './geometry.ts'

// The longest side. A model gets no more out of a bigger one, and pays by the pixel.
const LONGEST = 1000
const AROUND = 20

// A PNG in base64 of the whole whiteboard. Null when nothing is drawn by hand, since the models get the
// rest in words.
export function snapshotOf(board: Board): string | null {
  if (!board.some((item) => item.is === 'stroke')) return null
  const bounds = boundsOf(board)!
  const [w, h] = [bounds.w + 2 * AROUND, bounds.h + 2 * AROUND]
  const scale = Math.min(1, LONGEST / Math.max(w, h))
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(w * scale)
  canvas.height = Math.ceil(h * scale)
  const pen = canvas.getContext('2d')!
  const tokens = getComputedStyle(document.documentElement)
  const [paper, ink] = [tokens.getPropertyValue('--bg'), tokens.getPropertyValue('--text')]
  pen.fillStyle = paper
  pen.fillRect(0, 0, canvas.width, canvas.height)
  pen.scale(scale, scale)
  pen.translate(AROUND - bounds.x, AROUND - bounds.y)
  pen.font = fontOf()
  pen.textBaseline = 'middle'
  pen.lineCap = pen.lineJoin = 'round'
  pen.strokeStyle = ink

  function write(lines: string[], x: number, y: number, align: CanvasTextAlign) {
    pen.fillStyle = ink
    pen.textAlign = align
    lines.forEach((line, i) => pen.fillText(line, x, y + i * LINE + LINE / 2))
  }
  for (const item of inLayers(board)) {
    pen.lineWidth = item.is === 'stroke' ? 3 : 2
    if (item.is === 'stroke') pen.stroke(new Path2D(strokePath(item.points)))
    else if (item.is === 'words') write(linesIn(item.text), item.x, item.y, 'left')
    else if (isBox(item)) {
      const area = nameArea(item, isAround(item, board))
      const lines = linesIn(item.text, area.w)
      pen.save()
      pen.translate(item.x, item.y)
      pen.fillStyle = paper
      pen.fill(new Path2D(outline(item)))
      pen.stroke(new Path2D(outline(item) + details(item)))
      write(lines, area.x + area.w / 2, area.y + (area.h - lines.length * LINE) / 2, 'center')
      pen.restore()
    } else {
      const route = routeOf(item, board)
      if (!route) continue
      pen.stroke(new Path2D(route.line))
      pen.fillStyle = ink
      pen.fill(new Path2D(route.heads))
      if (!item.text) continue
      const size = sizeOf(item.text, 200)
      pen.fillStyle = paper
      pen.fillRect(route.middle.x - size.w / 2 - 6, route.middle.y - size.h / 2, size.w + 12, size.h)
      write(linesIn(item.text, 200), route.middle.x, route.middle.y - size.h / 2, 'center')
    }
  }
  return canvas.toDataURL('image/png').split(',')[1]!
}
