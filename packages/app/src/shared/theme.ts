export const COLOR_NAMES = [
  'background',
  'panel',
  'text',
  'quiet',
  'selected',
  'onSelected',
  'button',
  'pass',
  'fail',
  'warning',
  'codeBackground',
  'keyword',
  'string',
  'number',
  'function',
  'type',
  'comment',
] as const

export type ColorName = (typeof COLOR_NAMES)[number]

// Every other color in the app is worked out from these.
export type Theme = { name: string; mode: 'light' | 'dark'; colors: Record<ColorName, string> }

export const isColor = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)

// Theme files get passed around, so this takes a name, a mode and plain hex colors, and nothing else
// that is in there.
export function readTheme(text: string): Theme {
  let found: unknown
  try {
    // Notepad can put a mark in front that JSON doesn't have.
    found = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error("It isn't valid JSON.")
  }
  const { name, mode, colors } = Object(found)
  const clean = typeof name === 'string' ? name.replace(/[\p{C}\s]+/gu, ' ').trim() : ''
  if (!clean || clean.length > 40) throw new Error('It needs a "name" of 1 to 40 characters.')
  if (mode !== 'light' && mode !== 'dark') throw new Error('Its "mode" has to be "light" or "dark".')
  const wrong = COLOR_NAMES.filter((key) => !isColor(Object(colors)[key]))
  if (wrong.length > 0) throw new Error(`Every color has to be written like "#1a2b3c". Missing or wrong: ${wrong.join(', ')}.`)
  return { name: clean, mode, colors: Object.fromEntries(COLOR_NAMES.map((key) => [key, colors[key].toLowerCase()])) as Theme['colors'] }
}
