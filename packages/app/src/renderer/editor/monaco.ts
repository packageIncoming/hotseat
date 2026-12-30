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

self.MonacoEnvironment = { getWorker: () => new EditorWorker() }

editor.defineTheme('hotseat', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: '', foreground: 'e4dfd7' },
    { token: 'comment', foreground: '8d857b' },
    { token: 'keyword', foreground: 'd9b382' },
    { token: 'string', foreground: 'a9c293' },
    { token: 'number', foreground: 'd3a4b8' },
    { token: 'type', foreground: '9cc7c1' },
    { token: 'delimiter', foreground: 'b9b1a6' },
  ],
  colors: {
    'editor.background': '#1f1e1d',
    'editor.foreground': '#e4dfd7',
    'editorLineNumber.foreground': '#6d665e',
    'editorLineNumber.activeForeground': '#b9b1a6',
    'editor.lineHighlightBackground': '#262422',
    'editor.lineHighlightBorder': '#00000000',
    'editor.selectionBackground': '#4a4640',
    'editorCursor.foreground': '#ebe7e0',
    'editorIndentGuide.background1': '#302d2b',
    'editorIndentGuide.activeBackground1': '#4a4640',
    'editorWidget.background': '#282725',
    'editorWidget.border': '#3f3c39',
    focusBorder: '#8fb6ea',
  },
})

export function createEditor(host: HTMLElement) {
  const mono = getComputedStyle(host).getPropertyValue('--mono')
  return editor.create(host, {
    model: null,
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
