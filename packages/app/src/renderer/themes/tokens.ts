import type { Theme } from '../../shared/theme.ts'
import { SHAPE, TEXT, brightness, contrast, labelOn, mix, readable, reads } from './color.ts'

export type Tokens = ReturnType<typeof tokensOf>

// Turns a theme into every color that the styles use. What the person picks is used as it is. What is
// worked out here is always readable.
export function tokensOf({ mode, colors }: Theme) {
  const { background: bg, panel, text, selected, button, codeBackground: code } = colors
  // Raised and hovered things move from the window or the panel toward the text, whichever is nearer
  // to it already, so that they show on both.
  const nearer = contrast(bg, text) < contrast(panel, text) ? bg : panel
  const field = mix(nearer, text, 0.05)
  const pressed = mix(nearer, text, 0.1)
  const grounds = [bg, panel, field]
  const all = [...grounds, pressed]

  // Black and white is high contrast, where the lines between things have to show as well.
  const line = contrast(bg, text) > 20 ? 3 : 1
  const shape = (share: number) => readable(mix(bg, text, share), grounds, SHAPE)
  const word = (color: string) => readable(mix(color, text, 0.27), grounds, TEXT)
  // The selected color can be as faint as a highlighter on paper, where only a filled area shows.
  const signal = [selected, button].find((color) => reads(color, all, SHAPE)) ?? text

  const onButton = labelOn(button, [bg, text])
  const hovers = [brightness(button) > 0.6 ? '#ffffff' : mix(button, '#ffffff', 0.14), mix(button, '#000000', 0.1)]
  const hover = hovers.find((color) => color !== button && reads(onButton, [color], TEXT)) ?? button
  // On a dark theme, a selected color that is almost as dark would hide what is meant to stand out.
  const mark = mode === 'dark' && !reads(selected, [bg, panel], SHAPE) ? button : selected
  // The code can be dark in a light window, and the other way around. Some room is left for lines
  // with a tint behind them.
  const codeText = [text, bg, panel].find((color) => contrast(color, code) >= 5.5) ?? labelOn(code)
  const codeLine = mix(code, codeText, 0.035)
  const codeWords = [codeText, colors.keyword, colors.string, colors.number, colors.function, colors.type, colors.comment]
  let select = brightness(code) < 0.18 ? 0.26 : 0.5
  while (select > 0.1 && !codeWords.every((color) => reads(color, [mix(code, selected, select)], SHAPE))) select -= 0.02

  return {
    // The window, then between it and the panel, the panel, and what is raised or hovered on either.
    '--bg': bg,
    '--surface': mix(bg, panel, 0.5),
    '--surface-2': panel,
    '--surface-3': field,
    '--surface-4': pressed,
    // Between rows, between parts, and around anything that can be used.
    '--border': mix(bg, text, 0.1 * line),
    '--border-strong': mix(bg, text, 0.22 * line),
    '--edge': shape(0.52),

    '--text': text,
    '--text-muted': colors.quiet,
    '--text-faint': readable(mix(bg, text, 0.52), [bg, panel], TEXT),

    // What is picked.
    '--highlight': selected,
    '--on-highlight': colors.onSelected,
    // The same yellow where it isn't behind words: the lamp in the logo, and the weakest part in a chart.
    '--mark': mark,
    '--on-mark': labelOn(mark, [colors.onSelected, bg]),
    // Your chair as it fills with your voice, and your cursor.
    '--voice': signal,
    // The action block, the main buttons and your chair.
    '--accent': button,
    '--accent-hover': hover,
    '--on-accent': onButton,
    '--focus': signal,

    // Their chair: before anyone is in the room, silent, and while they talk or type.
    '--chair': shape(0.52),
    '--chair-quiet': shape(0.36),
    '--chair-live': text,

    // The first of each is for shapes, and the second for words.
    '--success': colors.pass,
    '--success-text': word(colors.pass),
    '--danger': colors.fail,
    '--danger-text': word(colors.fail),
    '--on-danger': labelOn(colors.fail, [bg, text]),
    '--warning': colors.warning,
    '--warning-text': word(colors.warning),
    '--on-warning': labelOn(colors.warning, [bg, text]),

    '--editor-bg': code,
    '--editor-line': codeLine,
    '--editor-select': mix(code, selected, select),
    // Lines the interviewer typed.
    '--editor-theirs': mix(code, codeText, 0.06),
    '--editor-number': readable(mix(code, codeText, 0.5), [code, codeLine], TEXT),
    '--code-text': codeText,
    '--code-kw': colors.keyword,
    '--code-str': colors.string,
    '--code-num': colors.number,
    '--code-fn': colors.function,
    '--code-type': colors.type,
    '--code-comment': colors.comment,
  }
}
