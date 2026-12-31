import { expect, test } from 'vitest'
import { fixed, problemsOf } from '../src/renderer/themes/check.ts'
import { contrast } from '../src/renderer/themes/color.ts'
import { tokensOf } from '../src/renderer/themes/tokens.ts'
import { PREMADE } from '../src/shared/premade-themes.ts'
import { readTheme } from '../src/shared/theme.ts'

const graphite = PREMADE[0]!.theme

test('nothing but a name, a mode and plain colors gets through from a theme file', () => {
  const file = (change: object, colors: object = {}) => JSON.stringify({ ...graphite, ...change, colors: { ...graphite.colors, ...colors } })
  expect(readTheme(file({ script: 'x' }, { background: '#ABCDEF', other: 'red' }))).toEqual({
    ...graphite,
    colors: { ...graphite.colors, background: '#abcdef' },
  })
  for (const color of ['red', '#fff', 'url(https://example.com)', '#21201e;x', 'var(--text)', 7, null]) {
    expect(() => readTheme(file({}, { panel: color }))).toThrow('panel')
  }
  for (const text of ['', 'null', '[]', '{"name":"x","mode":"dark"}', file({ mode: 'blue' }), file({ name: ' ' })]) expect(() => readTheme(text)).toThrow()
})

test('every premade theme is readable', () => {
  for (const { id, theme } of PREMADE) expect({ id, problems: problemsOf(theme) }).toEqual({ id, problems: [] })
})

test('a color that is hard to read is found, and fixing it makes it readable', () => {
  const faint = { ...graphite, colors: { ...graphite.colors, comment: '#3a3935' } }
  expect(problemsOf(faint)).toEqual([{ color: 'comment', on: 'the code background', need: 4.5 }])
  const better = fixed(faint, 'comment')
  expect(problemsOf(better)).toEqual([])
  expect(contrast(better.colors.comment, tokensOf(better)['--editor-bg'])).toBeGreaterThanOrEqual(4.5)
})
