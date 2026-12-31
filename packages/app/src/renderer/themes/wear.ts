import type { Theme } from '../../shared/theme.ts'
import { paintEditor } from '../editor/monaco.ts'
import { tokensOf } from './tokens.ts'

// Everything in the window changes with this: the styles follow the variables by themselves.
export function wear(theme: Theme) {
  const root = document.documentElement.style
  const tokens = tokensOf(theme)
  root.colorScheme = theme.mode
  for (const [name, color] of Object.entries(tokens)) root.setProperty(name, color)
  paintEditor(theme.mode, tokens)
}
