import type { Lines } from '@hotseat/core'
import { editor, Range, Uri } from 'monaco-editor/editor'
import { createEditor } from './monaco.ts'

export type Reader = ReturnType<typeof createReader>

// Their own code, to look at. `changed` is called when another file is open.
export function createReader(host: HTMLElement, changed: (path: string) => void) {
  const code = createEditor(host)
  code.updateOptions({ readOnly: true, domReadOnly: true, renderLineHighlight: 'none' })
  const models = new Map<string, editor.ITextModel>()
  let files: Record<string, string> = {}
  let marked: Lines | null = null
  let marks: { path: string; ids: string[] } | null = null

  function open(path: string) {
    let model = models.get(path)
    if (!model) {
      model = editor.createModel(files[path]!, path.endsWith('.h') ? 'cpp' : path.endsWith('.ipynb') ? 'python' : undefined, Uri.from({ scheme: 'own', path: `/${path}` }))
      models.set(path, model)
    }
    if (code.getModel() !== model) code.setModel(model)
    changed(path)
    return model
  }

  return {
    load: (own: Record<string, string>) => void (files = own),
    open: (path: string) => void open(path),
    // Goes to the lines they are talking about.
    mark(lines: Lines) {
      if (marks) models.get(marks.path)?.deltaDecorations(marks.ids, [])
      marked = lines
      const { path, first, last } = lines
      const model = open(path)
      const range = new Range(first, 1, last, 1)
      marks = { path, ids: model.deltaDecorations([], [{ range, options: { isWholeLine: true, className: 'theirs', linesDecorationsClassName: 'theirs-edge' } }]) }
      code.revealRangeNearTop(range)
    },
    back() {
      if (marked) this.mark(marked)
    },
    dispose() {
      code.dispose()
      for (const model of models.values()) model.dispose()
    },
  }
}
