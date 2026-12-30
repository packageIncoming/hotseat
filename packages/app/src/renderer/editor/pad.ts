import type { Authors, Edit, Typing, Who } from '@hotseat/core'
import { applyEdit, toFile, type CodeFile } from '@hotseat/core/code'
import { editor, Range, Uri } from 'monaco-editor/editor'
import { createEditor } from './monaco.ts'

// Lines that came with the pack. Core counts them as the interviewer's, but here they aren't
// highlighted, since nobody typed them.
const GIVEN = 'given' as string as Who

const QUIET_MS = 2000
// How long the name flag stays up after the last character.
const LINGER_MS = 1500

type File = {
  path: string
  model: editor.ITextModel
  // Kept by the same rule core uses, so what is highlighted is what the grader leaves out.
  code: CodeFile
  // Who wrote each line at each version, so that undo and redo bring back the right names.
  authorsAt: Map<number, Authors>
  latest: Authors
  marks: string[]
  view: editor.ICodeEditorViewState | null
}

type Job = {
  typing: Typing
  file: File
  // Tracks the text being replaced, then the text written so far, through the candidate's edits.
  spot: string
  started: boolean
  waited: boolean
  replaced: string
  written: string
  left: string[]
  // A closing line break goes in first and the rest is typed ahead of it, the way a person opens
  // a line. Otherwise the candidate's next line would pass through the interviewer's hands.
  ending: string
}

type Hooks = {
  edit(edit: Edit): void
  addFile(path: string): void
  typed(id: string): void
  // Something in `view()` is different.
  changed(): void
}

export type Pad = ReturnType<typeof createPad>

export function createPad(host: HTMLElement, hooks: Hooks) {
  const code = createEditor(host)
  const files = new Map<string, File>()
  let open: File | null = null

  let job: Job | null = null
  const waiting: Typing[] = []
  let last: { file: File; spot: string; replaced: string; written: string } | null = null
  let interviewerWriting = false
  let touchedAt = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  function create(path: string, text: string, by: Who) {
    const language = path.endsWith('.h') ? 'cpp' : undefined
    const model = editor.createModel(text, language, Uri.from({ scheme: 'pad', path: `/${path}` }))
    model.setEOL(editor.EndOfLineSequence.LF)
    model.updateOptions({ bracketColorizationOptions: { enabled: false, independentColorPoolPerBracketType: false } })
    const file: File = { path, model, code: toFile(text, by), authorsAt: new Map(), latest: [], marks: [], view: null }
    remember(file)
    model.onDidChangeContent((event) => changed(file, event))
    files.set(path, file)
    return file
  }

  function remember(file: File) {
    const { authors } = file.code
    const same = file.latest.length === authors.length && file.latest.every((who, i) => who === authors[i])
    if (!same) file.latest = [...authors]
    file.authorsAt.set(file.model.getAlternativeVersionId(), file.latest)
  }

  function report(file: File, edit: Omit<Edit, 'path'>) {
    applyEdit(file.code, { ...edit, path: file.path })
    hooks.edit({ ...edit, path: file.path, who: edit.who === GIVEN ? 'interviewer' : edit.who })
  }

  function changed(file: File, event: editor.IModelContentChangedEvent) {
    const who = interviewerWriting ? 'interviewer' : 'you'
    if (who === 'you') touchedAt = Date.now()
    const authors = event.isUndoing || event.isRedoing ? file.authorsAt.get(file.model.getAlternativeVersionId()) : undefined
    if (authors) restore(file, event.changes, authors)
    else for (const { range, text } of event.changes) report(file, { who, ...pick(range), text })
    remember(file)
    mark(file)
    if (last?.file === file && last.written && file.model.getDecorationRange(last.spot)?.isEmpty()) {
      last = null
      hooks.changed()
    }
  }

  // Undo and redo bring back whole lines under the name of whoever wrote them, one edit per line.
  // Changes come last first, so an earlier line number still holds while the later ones are applied.
  function restore(file: File, changes: editor.IModelContentChange[], authors: Authors) {
    const widthOf = (line: number) => file.code.lines[line - 1]!.length + 1
    changes.forEach(({ range, text }, index) => {
      const { startLineNumber: first, endLineNumber: end } = range
      const shift = changes
        .slice(index + 1)
        .reduce((sum, above) => sum + newlines(above.text) - (above.range.endLineNumber - above.range.startLineNumber), 0)
      for (let i = 0; i <= newlines(text); i++) {
        const now = first + shift + i
        const written = file.model.getLineContent(now)
        const who = authors[now - 1] ?? 'you'
        if (i === 0) {
          report(file, { who, startLine: first, startColumn: 1, endLine: end, endColumn: widthOf(end), text: written })
        } else {
          const above = first + i - 1
          const column = widthOf(above)
          report(file, { who, startLine: above, startColumn: column, endLine: above, endColumn: column, text: `\n${written}` })
        }
      }
    })
  }

  function mark(file: File) {
    const busyLine = job?.started && job.file === file ? penOf(job).lineNumber : 0
    file.marks = file.model.deltaDecorations(
      file.marks,
      theirBlocks(file.code.authors).flatMap(({ from, to }) => {
        const lines = { range: new Range(from, 1, to, 1), options: { isWholeLine: true, className: 'theirs', linesDecorationsClassName: 'theirs-edge' } }
        // The flag on its cursor already names the block being typed.
        if (from <= busyLine && busyLine <= to) return [lines]
        const end = file.model.getLineMaxColumn(from)
        const name = {
          range: new Range(from, end, from, end),
          options: {
            showIfCollapsed: true,
            after: { content: 'Interviewer', inlineClassName: 'theirs-name', cursorStops: editor.InjectedTextCursorStops.None },
          },
        }
        return [lines, name]
      }),
    )
  }

  function show(path: string) {
    const file = files.get(path)
    if (!file || file === open) return
    if (open) open.view = code.saveViewState()
    open = file
    code.setModel(file.model)
    if (file.view) code.restoreViewState(file.view)
    placeFlag()
    hooks.changed()
  }

  // The interviewer's hands.

  const spotOf = (job: Job) => job.file.model.getDecorationRange(job.spot) ?? job.file.model.getFullModelRange()

  // Where the next character goes.
  function penOf(job: Job) {
    const { model } = job.file
    return model.getPositionAt(model.getOffsetAt(spotOf(job).getEndPosition()) - (job.started ? job.ending.length : 0))
  }

  function track(file: File, range: Range, old: string[] = []) {
    const options = { stickiness: editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges, description: 'interviewer' }
    return file.model.deltaDecorations(old, [{ range, options }])[0]!
  }

  function type(typing: Typing) {
    if (job) {
      waiting.push(typing)
      return
    }
    let file = files.get(typing.path)
    if (!file) {
      file = create(typing.path, '', 'you')
      hooks.addFile(typing.path)
      hooks.changed()
    }
    const range = file.model.validateRange(
      new Range(typing.startLine, typing.startColumn, typing.endLine, typing.endColumn),
    )
    const [, body = '', ending = ''] = /^([^]*?)(\n[ \t]*)?$/.exec(typing.text.replaceAll('\r\n', '\n')) ?? []
    job = {
      typing,
      file,
      spot: track(file, range),
      started: false,
      waited: false,
      replaced: file.model.getValueInRange(range),
      written: '',
      // A new line comes with its indentation, the way an editor gives it.
      left: body.match(/\n[ \t]*|[^\n]/gu) ?? [],
      ending,
    }
    clearTimeout(timer)
    step()
  }

  function step() {
    if (!job) return
    const quietIn = touchedAt + QUIET_MS - Date.now()
    if (quietIn > 0) {
      job.waited = true
      timer = setTimeout(step, quietIn)
      return
    }
    const { file } = job
    // Its typing and the candidate's are undone separately, never in one step.
    if (job.waited) file.model.pushStackElement()
    job.waited = false
    if (!job.started) {
      show(file.path)
      code.revealPositionInCenterIfOutsideViewport(spotOf(job).getStartPosition())
      file.model.pushStackElement()
      if (job.replaced || job.ending) write(job, spotOf(job), job.ending)
      job.started = true
    } else if (!file.model.getValueInRange(spotOf(job)).endsWith(job.written.slice(-20) + job.ending)) {
      // The candidate undid or rewrote the part it was in the middle of, so it leaves that alone.
      finish()
      return
    }

    const next = job.left.shift()
    if (next === undefined) {
      finish()
      return
    }
    const pen = penOf(job)
    write(job, Range.fromPositions(pen), next)
    job.written += next
    placeFlag()
    timer = setTimeout(step, pause(next))
  }

  function write(job: Job, range: Range, text: string) {
    const { model } = job.file
    const { startLineNumber: line, startColumn: column } = spotOf(job)
    const after = model.getOffsetAt(spotOf(job).getEndPosition()) - model.getOffsetAt(range.getEndPosition())
    const at = range.getStartPosition()
    // A cursor sitting exactly here stays before the new text instead of being carried along.
    const cursor = open === job.file ? code.getSelection() : null

    interviewerWriting = true
    model.pushEditOperations(null, [{ range, text }], () => null)
    interviewerWriting = false

    if (cursor?.isEmpty() && cursor.getPosition().equals(at)) code.setPosition(at)
    const end = model.getPositionAt(model.getOffsetAt(at) + text.length + after)
    job.spot = track(job.file, new Range(line, column, end.lineNumber, end.column), [job.spot])
  }

  function finish() {
    if (!job) return
    const done = job
    job = null
    clearTimeout(timer)
    if (done.started) {
      done.file.model.pushStackElement()
      if (last) last.file.model.deltaDecorations([last.spot], [])
      last = { file: done.file, spot: done.spot, replaced: done.replaced, written: done.written + done.ending }
      mark(done.file)
    }
    hooks.typed(done.typing.id)
    hooks.changed()
    const next = waiting.shift()
    if (next) type(next)
    else timer = setTimeout(placeFlag, LINGER_MS)
  }

  function stopTyping() {
    for (const typing of waiting.splice(0)) hooks.typed(typing.id)
    finish()
  }

  function undoTheirs() {
    stopTyping()
    if (!last) return
    const { file, spot, replaced } = last
    const range = file.model.getDecorationRange(spot)
    last = null
    if (range) {
      show(file.path)
      file.model.pushStackElement()
      file.model.pushEditOperations(null, [{ range, text: replaced }], () => null)
      file.model.pushStackElement()
      file.model.deltaDecorations([spot], [])
      code.revealPositionInCenterIfOutsideViewport(range.getStartPosition())
    }
    placeFlag()
    hooks.changed()
  }

  const flag = document.createElement('div')
  flag.className = 'their-cursor'
  flag.append(Object.assign(document.createElement('span'), { textContent: 'Interviewer' }))
  const widget: editor.IContentWidget = {
    getId: () => 'interviewer-cursor',
    getDomNode: () => flag,
    getPosition: () =>
      job?.started && job.file === open
        ? { position: penOf(job), preference: [editor.ContentWidgetPositionPreference.EXACT] }
        : null,
  }
  code.addContentWidget(widget)

  function placeFlag() {
    if (job) flag.classList.toggle('below', penOf(job).lineNumber === 1)
    code.layoutContentWidget(widget)
  }

  function touched() {
    touchedAt = Date.now()
    if (!job?.started || job.waited) return
    job.file.model.pushStackElement()
    job.waited = true
  }
  window.addEventListener('keydown', touched, true)

  return {
    load(all: Record<string, string>, first: string | null) {
      for (const [path, text] of Object.entries(all)) create(path, text, GIVEN)
      const path = first ?? Object.keys(all)[0]
      if (path) show(path)
      code.focus()
      hooks.changed()
    },
    addFile(path: string) {
      create(path, '', 'you')
      hooks.addFile(path)
      show(path)
      code.focus()
    },
    show(path: string) {
      show(path)
      code.focus()
    },
    view: () => ({ paths: [...files.keys()].sort(), open: open?.path ?? null, canUndoTheirs: last !== null || job?.started === true }),
    focus: () => code.focus(),
    type,
    stopTyping,
    undoTheirs,
    dispose() {
      window.removeEventListener('keydown', touched, true)
      clearTimeout(timer)
      job = null
      code.dispose()
      for (const { model } of files.values()) model.dispose()
    },
  }
}

const newlines = (text: string) => text.split('\n').length - 1

function theirBlocks(authors: Authors) {
  const blocks: { from: number; to: number }[] = []
  authors.forEach((who, index) => {
    if (who !== 'interviewer') return
    const block = blocks.at(-1)
    if (block?.to === index) block.to++
    else blocks.push({ from: index + 1, to: index + 1 })
  })
  return blocks
}

const pick = (range: { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number }) => ({
  startLine: range.startLineNumber,
  startColumn: range.startColumn,
  endLine: range.endLineNumber,
  endColumn: range.endColumn,
})

function pause(text: string) {
  const base = 50 + Math.random() * 60
  if (text.startsWith('\n')) return base + 220
  return /[;{}(),]/.test(text) ? base + 50 : base
}
