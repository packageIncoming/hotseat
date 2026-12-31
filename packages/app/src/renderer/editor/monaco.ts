// Only the parts an interview pad has: no suggestions, hovers or hints are even loaded.
import 'monaco-editor/features/bracketMatching/register'
import 'monaco-editor/features/caretOperations/register'
import 'monaco-editor/features/clipboard/register'
import 'monaco-editor/features/codeEditor/register'
import 'monaco-editor/features/codicon/register'
import 'monaco-editor/features/comment/register'
import 'monaco-editor/features/find/register'
import 'monaco-editor/features/folding/register'
import 'monaco-editor/features/indentation/register'
import 'monaco-editor/features/lineSelection/register'
import 'monaco-editor/features/linesOperations/register'
import 'monaco-editor/features/multicursor/register'
import 'monaco-editor/features/wordHighlighter/register'
import 'monaco-editor/features/wordOperations/register'
import 'monaco-editor/languages/definitions/cpp/register'
import 'monaco-editor/languages/definitions/csharp/register'
import 'monaco-editor/languages/definitions/go/register'
import 'monaco-editor/languages/definitions/java/register'
import 'monaco-editor/languages/definitions/javascript/register'
import 'monaco-editor/languages/definitions/markdown/register'
import 'monaco-editor/languages/definitions/python/register'
import 'monaco-editor/languages/definitions/rust/register'
import 'monaco-editor/languages/definitions/shell/register'
import 'monaco-editor/languages/definitions/sql/register'
import 'monaco-editor/languages/definitions/typescript/register'
import 'monaco-editor/languages/definitions/yaml/register'
import { editor } from 'monaco-editor/editor'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import type { Tokens } from '../themes/tokens.ts'
import { colorNames } from './names.ts'

self.MonacoEnvironment = { getWorker: () => new EditorWorker() }

colorNames()

// Monaco can't follow CSS variables, so this is called whenever the theme changes.
export function paintEditor(mode: 'light' | 'dark', color: Tokens) {
  const plain = (name: keyof Tokens) => color[name].slice(1)
  const text = plain('--code-text')
  editor.defineTheme('hotseat', {
    base: mode === 'light' ? 'vs' : 'vs-dark',
    // Without this, whatever isn't named here would come from Monaco's own theme.
    inherit: false,
    rules: [
      { token: '', foreground: text },
      { token: 'comment', foreground: plain('--code-comment') },
      { token: 'keyword', foreground: plain('--code-kw') },
      { token: 'string', foreground: plain('--code-str') },
      { token: 'regexp', foreground: plain('--code-str') },
      { token: 'number', foreground: plain('--code-num') },
      { token: 'function', foreground: plain('--code-fn') },
      { token: 'annotation', foreground: plain('--code-fn') },
      { token: 'type', foreground: plain('--code-type') },
      { token: 'tag', foreground: plain('--code-type') },
    ],
    colors: {
      foreground: color['--text'],
      focusBorder: color['--focus'],
      'editor.background': color['--editor-bg'],
      'editor.foreground': color['--code-text'],
      'editorLineNumber.foreground': color['--editor-number'],
      'editorLineNumber.activeForeground': color['--code-text'],
      'editorLineNumber.dimmedForeground': color['--editor-number'],
      'editor.lineHighlightBackground': color['--editor-line'],
      'editor.rangeHighlightBackground': color['--editor-line'],
      'editor.selectionBackground': color['--editor-select'],
      'editor.selectionHighlightBackground': `${color['--editor-select']}80`,
      'editor.wordHighlightBackground': `#${text}1a`,
      'editor.findMatchBackground': color['--editor-select'],
      'editor.findMatchBorder': color['--focus'],
      'editor.findMatchHighlightBackground': `${color['--editor-select']}80`,
      'editorCursor.foreground': color['--voice'],
      'editorBracketMatch.background': '#00000000',
      'editorBracketMatch.border': color['--edge'],
      'editorBracketHighlight.foreground1': color['--code-text'],
      'editorBracketHighlight.foreground2': color['--code-kw'],
      'editorBracketHighlight.foreground3': color['--code-fn'],
      'editorIndentGuide.background1': `#${text}1f`,
      'editorIndentGuide.activeBackground1': `#${text}47`,
      'editorWidget.background': color['--surface-2'],
      'editorWidget.foreground': color['--text'],
      'editorWidget.border': color['--edge'],
      'icon.foreground': color['--text-muted'],
      'input.background': color['--surface-3'],
      'input.foreground': color['--text'],
      'input.border': color['--edge'],
      'input.placeholderForeground': color['--text-muted'],
      'inputOption.activeBackground': color['--surface-4'],
      'inputOption.activeForeground': color['--text'],
      'inputOption.activeBorder': color['--focus'],
      'scrollbarSlider.background': `#${text}29`,
      'scrollbarSlider.hoverBackground': `#${text}47`,
      'scrollbarSlider.activeBackground': `#${text}66`,
    },
  })
}

export function createEditor(host: HTMLElement) {
  const mono = getComputedStyle(host).getPropertyValue('--mono')
  return editor.create(host, {
    model: null,
    ariaLabel: 'Code. F6 leaves it.',
    theme: 'hotseat',
    automaticLayout: true,
    fontFamily: mono,
    fontSize: 14,
    lineHeight: 21,
    fontLigatures: false,
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    padding: { top: 12, bottom: 12 },
    renderLineHighlight: 'line',
    overviewRulerLanes: 0,
    overviewRulerBorder: false,
    detectIndentation: true,
    tabSize: 4,
    fixedOverflowWidgets: true,
    links: false,
    unicodeHighlight: { ambiguousCharacters: false, invisibleCharacters: false },
    scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10, useShadows: false },
  })
}
