import type { ColorName, Theme } from '../../shared/theme.ts'
import { SHAPE, TEXT, brightness, contrast, mix, readable, reads } from './color.ts'
import { tokensOf, type Tokens } from './tokens.ts'

export type Problem = { color: ColorName; on: string; need: number }

type Place = [keyof Tokens, string]

const EVERYWHERE: Place[] = [
  ['--bg', 'the background'],
  ['--surface-2', 'the panel'],
  ['--surface-3', 'a field'],
  ['--surface-4', 'a button under the mouse'],
]
const CODE: Place[] = [
  ['--editor-bg', 'the code background'],
  ['--editor-line', 'the line your cursor is on'],
  ['--editor-theirs', 'a line the interviewer typed'],
]
const [WINDOW, PANEL, FIELD] = EVERYWHERE as [Place, Place, Place]

// Where each color that the person picks ends up.
const USES: [ColorName, number, Place[]][] = [
  ['text', TEXT, EVERYWHERE],
  ['quiet', TEXT, [WINDOW, PANEL, FIELD]],
  ['onSelected', TEXT, [['--highlight', 'the selected color']]],
  ['button', SHAPE, [WINDOW, PANEL]],
  ['pass', SHAPE, [WINDOW, PANEL]],
  ['fail', SHAPE, [WINDOW, PANEL]],
  ['warning', SHAPE, [WINDOW, PANEL]],
  ...(['keyword', 'string', 'number', 'function', 'type', 'comment'] as const).map((color): [ColorName, number, Place[]] => [color, TEXT, CODE]),
]

// One for each color that is hard to see somewhere, with the first place where it is.
export function problemsOf(theme: Theme): Problem[] {
  const tokens = tokensOf(theme)
  return USES.flatMap(([color, need, places]) => {
    const hard = places.find(([token]) => contrast(theme.colors[color], tokens[token]) < need)
    return hard ? [{ color, on: hard[1], need }] : []
  })
}

// The nearest shade of that color that can be seen wherever it is used.
export function fixed(theme: Theme, color: ColorName): Theme {
  const [, need, places] = USES.find(([one]) => one === color)!
  let next = theme
  // More than once, since what is behind the text is a little of the text itself.
  for (let round = 0; round < 5; round++) {
    const tokens = tokensOf(next)
    const grounds = places.map(([token]) => tokens[token])
    if (reads(next.colors[color], grounds, need)) return next
    next = paint(next, { [color]: readable(next.colors[color], grounds, need) })
  }
  return fixed(clearer(theme), color)
}

// Nothing reads on both white and black, or on a middle gray. This brings the panel near the
// background, and moves both and the code away from the middle.
function clearer(theme: Theme): Theme {
  const { background, panel, codeBackground } = theme.colors
  const apart = (color: string) => mix(color, brightness(color) > 0.18 ? '#ffffff' : '#000000', 0.2)
  const near = paint(theme, { panel: mix(background, panel, 0.15) })
  return contrast(background, panel) > 1.6 ? near : paint(near, { background: apart(background), codeBackground: apart(codeBackground) })
}

const paint = (theme: Theme, some: Partial<Theme['colors']>): Theme => ({ ...theme, colors: { ...theme.colors, ...some } })
