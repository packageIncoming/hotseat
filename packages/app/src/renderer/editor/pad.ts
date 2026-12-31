import type { Author, Authors, Change, Edit, SessionControls, Typing } from '@hotseat/core'
import { differences, placeFor } from '@hotseat/core/changes'
import { applyEdit, toFile, type CodeFile } from '@hotseat/core/code'
import { editor, Range, Selection, SelectionDirection, Uri } from 'monaco-editor/editor'
import { createEditor } from './monaco.ts'

// Lines that came with the pack. Core counts them as the interviewer's, but here they aren't
// highlighted, since nobody typed them.
const GIVEN = 'given' as string as Author

const QUIET_MS = 2000
// How long the name flag stays up after the last character.
const LINGER_MS = 1500
// Without a key, a click or a turn of the wheel for this long, nobody minds being taken to another file.
const IDLE_MS = 20_000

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
  // Where their cursors are while another file is open, since the interviewer can type above them.
  cursors: string[]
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

// A change of the assistant's that they haven't decided on. The spot moves along with the text around it.
type Offer = { change: Change; spot: string | null; was: string; text: string; shift: number }

type Hooks = {
  edit(edit: Edit): void
  addFile(path: string): void
  typed: SessionControls['typed']
  // Something in `view()` is different.
  changed(): void
}

export type Pad = ReturnType<typeof createPad>

export function createPad(host: HTMLElement, interviewer: string, hooks: Hooks) {
  const code = createEditor(host)
  const files = new Map<string, File>()
  let open: File | null = null

  let job: Job | null = null
  const waiting: Typing[] = []
  let last: { file: File; spot: string; replaced: string; written: string } | null = null
  let hands: Author = 'you'
  const offers = new Map<string, Offer>()
  const offered = new Set<string>()
  let touchedAt = 0
  let usedAt = performance.now()
  // The interviewer types, or did, where they can't see it. Nobody who is busy gets taken there.
  let unseen = false
  let composing = false
  code.onDidCompositionStart(() => (composing = true))
  code.onDidCompositionEnd(() => (composing = false))
  let timer: ReturnType<typeof setTimeout> | undefined

  function create(path: string, text: string, by: Author) {
    const language = path.endsWith('.h') ? 'cpp' : undefined
    const model = editor.createModel(text, language, Uri.from({ scheme: 'pad', path: `/${path}` }))
    model.setEOL(editor.EndOfLineSequence.LF)
    // With the trimming, a line that the interviewer types takes the indentation out of the empty line they are on.
    model.updateOptions({ bracketColorizationOptions: { enabled: false, independentColorPoolPerBracketType: false }, trimAutoWhitespace: false })
    const file: File = { path, model, code: { ...toFile(text, by), offered }, authorsAt: new Map(), latest: [], marks: [], view: null, cursors: [] }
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
    const known = (who: Author) => (who === GIVEN ? 'interviewer' : who)
    hooks.edit({ ...edit, path: file.path, authors: edit.authors?.map(known) })
  }

  function changed(file: File, event: editor.IModelContentChangedEvent) {
    const who = hands
    if (who !== 'interviewer') touchedAt = performance.now()
    const authors = event.isUndoing || event.isRedoing ? file.authorsAt.get(file.model.getAlternativeVersionId()) : undefined
    if (authors) restore(file, event.changes, authors)
    else for (const { range, text } of event.changes) report(file, { who, ...pick(range), text })
    remember(file)
    mark(file)
    if (last?.file === file && !withoutTheirs(last)) {
      last = null
      look()
      hooks.changed()
    }
  }

  // Undo and redo bring back whole lines under the name of whoever wrote them. Changes come last
  // first, so an earlier line number still holds while the later ones are applied.
  function restore(file: File, changes: editor.IModelContentChange[], authors: Authors) {
    const grows = ({ range, text }: editor.IModelContentChange) => newlines(text) - (range.endLineNumber - range.startLineNumber)
    // How far the changes above it have moved a line.
    let shift = changes.reduce((sum, change) => sum + grows(change), 0)
    const now = file.model.getLinesContent()
    for (const change of changes) {
      const { startLineNumber: startLine, endLineNumber: endLine } = change.range
      shift -= grows(change)
      const from = startLine - 1 + shift
      const to = from + newlines(change.text) + 1
      const endColumn = file.code.lines[endLine - 1]!.length + 1
      report(file, { who: 'you', startLine, startColumn: 1, endLine, endColumn, text: now.slice(from, to).join('\n'), authors: authors.slice(from, to) })
    }
  }

  function mark(file: File) {
    file.marks = file.model.deltaDecorations(
      file.marks,
      theirBlocks(file.code.authors).flatMap(({ from, to, who }) => {
        const edge = who === 'assistant' ? 'theirs-edge assistants-edge' : 'theirs-edge'
        const lines = { range: new Range(from, 1, to, 1), options: { isWholeLine: true, className: 'theirs', linesDecorationsClassName: edge } }
        const end = file.model.getLineMaxColumn(from)
        const name = {
          range: new Range(from, end, from, end),
          options: {
            showIfCollapsed: true,
            // Spaces and not a margin, which their cursor would stand after.
            after: { content: `\u00a0\u00a0\u00a0${who === 'assistant' ? 'Assistant' : interviewer}`, inlineClassName: 'theirs-name', cursorStops: editor.InjectedTextCursorStops.None },
          },
        }
        return [lines, name]
      }),
    )
  }

  function show(path: string) {
    const file = files.get(path)
    if (!file || file === open) return
    if (open) {
      const options = { stickiness: editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges, description: 'cursor' }
      open.view = code.saveViewState()
      open.cursors = open.model.deltaDecorations([], code.getSelections()!.map((range) => ({ range, options })))
    }
    open = file
    code.setModel(file.model)
    if (file.view) code.restoreViewState(file.view)
    const cursors = file.cursors.flatMap((id) => file.model.getDecorationRange(id) ?? [])
    if (cursors.length) code.setSelections(cursors.map((range) => Selection.fromRange(range, SelectionDirection.LTR)))
    file.cursors = file.model.deltaDecorations(file.cursors, [])
    placeFlag()
    look()
    hooks.changed()
  }

  // The interviewer's hands.

  const theirPlace = () => (job?.started ? job : last)

  function isInSight({ file, spot }: { file: File; spot: string }) {
    const at = file.model.getDecorationRange(spot)
    return file === open && at !== null && code.getVisibleRanges().some((seen) => seen.startLineNumber <= at.endLineNumber && at.startLineNumber <= seen.endLineNumber)
  }

  // They went to another file or another part of it.
  function look() {
    const place = theirPlace()
    if (!unseen || (place && !isInSight(place))) return
    unseen = false
    hooks.changed()
  }
  code.onDidScrollChange(look)

  function goToTheirs() {
    const place = theirPlace()
    const at = place?.file.model.getDecorationRange(place.spot)
    if (!at) return
    show(place!.file.path)
    code.revealPositionInCenterIfOutsideViewport(at.getEndPosition())
    look()
  }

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
    let range = file.model.validateRange(new Range(typing.startLine, typing.startColumn, typing.endLine, typing.endColumn))
    // The empty line that they are on stays theirs to go on in. What would fill it goes in front of it.
    const cursors = (file === open && code.getSelections()) || []
    const isOn = cursors.some(({ positionLineNumber: line }) => line >= range.startLineNumber && line <= range.endLineNumber)
    if (isOn && !file.model.getValueInRange(range).trim() && !/^\n|\n$/.test(typing.text)) {
      range = Range.fromPositions(range.getStartPosition())
      typing = { ...typing, text: `${typing.text}\n` }
    }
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
    // A word that is still being put together, as in Japanese, would land in whatever is on screen then.
    if (composing) touchedAt = performance.now()
    const quietIn = touchedAt + QUIET_MS - performance.now()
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
      const place = placeNow(file, job.spot, job.replaced, job.typing.text)
      // They changed those lines while it waited for them to stop typing.
      if (!place) {
        finish()
        return
      }
      job.spot = track(file, place, [job.spot])
      if (performance.now() - usedAt >= IDLE_MS) {
        show(file.path)
        code.revealPositionInCenterIfOutsideViewport(spotOf(job).getStartPosition())
      }
      file.model.pushStackElement()
      if (job.replaced || job.ending) write(job, spotOf(job), job.ending)
      job.started = true
      hooks.changed()
    } else if (!isInPlace(job)) {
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

  // False when the candidate undid or rewrote the part it was in the middle of, or wrote on the same
  // line. Then it leaves that alone.
  function isInPlace(job: Job) {
    const { file, written, ending } = job
    const line = written.slice(written.lastIndexOf('\n') + 1)
    return file.model.getLineContent(penOf(job).lineNumber) === line && file.model.getValueInRange(spotOf(job)).endsWith(written.slice(-20) + ending)
  }

  // Where it goes now. Lines go between lines, whatever they have typed there since. Null when they
  // changed what it would replace.
  function placeNow({ model }: File, spot: string, was: string, text: string): Range | null {
    const at = model.getDecorationRange(spot)
    if (!at || model.getValueInRange(at) !== was) return null
    const { startLineNumber: line, startColumn: from, endColumn: to } = at
    const end = model.getLineMaxColumn(line)
    if (!was && text.startsWith('\n')) return new Range(line, end, line, end)
    if (!was && text.endsWith('\n')) return new Range(line, 1, line, 1)
    const starts = from === 1 || (from === end && was.startsWith('\n') && (!text || text.startsWith('\n')))
    const ends = to === model.getLineMaxColumn(at.endLineNumber) || (to === 1 && was.endsWith('\n') && (!text || text.endsWith('\n')))
    return starts && ends ? at : null
  }

  function putIn(who: Author, { model }: File, range: Range, text: string) {
    hands = who
    model.pushEditOperations(null, [{ range, text }], () => null)
    hands = 'you'
  }

  function write(job: Job, range: Range, text: string) {
    const { model } = job.file
    const { startLineNumber: line, startColumn: column } = spotOf(job)
    const after = model.getOffsetAt(spotOf(job).getEndPosition()) - model.getOffsetAt(range.getEndPosition())
    const at = range.getStartPosition()
    const cursors = (open === job.file && code.getSelections()) || []

    const top = cursors.length ? code.getVisibleRanges()[0]?.startLineNumber : undefined
    const above = top && range.endLineNumber < top ? code.getTopForLineNumber(top) - code.getScrollTop() : null

    putIn('interviewer', job.file, range, text)

    // What they are looking at stays where it is when lines come in above it.
    if (above !== null) code.setScrollTop(code.getTopForLineNumber(top! + newlines(text) - (range.endLineNumber - range.startLineNumber)) - above)

    const behind = model.getPositionAt(model.getOffsetAt(at) + text.length)
    // A cursor sitting exactly here stays before the new text instead of being carried along, unless
    // it is on a line that the new ones go in front of. What they have selected stays as it was.
    const opens = !job.started && !job.replaced && !job.typing.text.startsWith('\n')
    const isHere = (cursor: Selection) => cursor.getStartPosition().equals(at) || cursor.getEndPosition().equals(at)
    const moved = code.getSelections() ?? []
    if (cursors.some(isHere) && moved.length === cursors.length) {
      code.setSelections(
        cursors.map((cursor, i) => {
          if (isHere(cursor) && cursor.isEmpty()) return opens ? Selection.fromPositions(behind) : cursor
          if (!isHere(cursor) || !range.isEmpty()) return moved[i]!
          return cursor.getEndPosition().equals(at) ? cursor : Selection.fromRange(Range.fromPositions(behind, moved[i]!.getEndPosition()), cursor.getDirection())
        }),
      )
    }
    const end = model.getPositionAt(model.getOffsetAt(behind) + after)
    job.spot = track(job.file, new Range(line, column, end.lineNumber, end.column), [job.spot])
    if (unseen || isInSight(job)) return
    unseen = true
    hooks.changed()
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
      if (!withoutTheirs(last)) last = null
      mark(done.file)
    }
    hooks.typed({ id: done.typing.id, got: !done.started ? 'nothing' : done.left.length ? 'part' : 'all' })
    hooks.changed()
    const next = waiting.shift()
    if (next) type(next)
    else timer = setTimeout(placeFlag, LINGER_MS)
  }

  function stopTyping() {
    for (const { id } of waiting.splice(0)) hooks.typed({ id, got: 'nothing' })
    // Half a line wouldn't compile, so the rest goes in at once.
    if (job?.started && isInPlace(job)) {
      const rest = job.left.splice(0).join('')
      if (rest) write(job, Range.fromPositions(penOf(job)), rest)
      job.written += rest
    }
    finish()
  }

  // What is left when the interviewer's lines go: what they took the place of, and lines that the
  // candidate wrote in between. Null when something else has come to stand there.
  function withoutTheirs({ file: { model, code }, spot, replaced, written }: NonNullable<typeof last>) {
    const range = model.getDecorationRange(spot)
    if (!range || (written && range.isEmpty())) return null
    const theirs = new Set(['', ...written.split('\n').map((line) => line.trim())])
    const now = model.getValueInRange(range)
    const others = now.split('\n').flatMap((text, i) => (theirs.has(text.trim()) ? [] : [{ text, line: range.startLineNumber + i }]))
    if (others.some(({ text, line }) => code.authors[line - 1] !== 'you' || text !== model.getLineContent(line))) return null
    const own = others.map(({ text }) => text)
    return { range, text: replaced || !now.endsWith('\n') ? [replaced, ...own].join('\n') : own.map((line) => `${line}\n`).join('') }
  }

  function undoTheirs() {
    stopTyping()
    if (!last) return
    const { file, spot } = last
    const left = withoutTheirs(last)
    last = null
    if (left) {
      show(file.path)
      file.model.pushStackElement()
      putIn('you', file, left.range, left.text)
      file.model.pushStackElement()
      file.model.deltaDecorations([spot], [])
      code.revealPositionInCenterIfOutsideViewport(left.range.getStartPosition())
    }
    unseen = false
    placeFlag()
    hooks.changed()
  }

  // What the assistant offers.

  const rangeOf = (at: ReturnType<typeof placeFor>) => new Range(at.startLine, at.startColumn, at.endLine, at.endColumn)

  // False when the lines it would replace have changed on the way here.
  function offer(change: Change) {
    const file = files.get(change.path)
    const lines = file?.model.getLinesContent() ?? ['']
    if (!change.was.every((line, i) => line === lines[change.line - 1 + i]) || change.line > lines.length + 1) return false
    const at = placeFor(change, lines)
    const range = rangeOf(at)
    const spot = file ? track(file, range) : null
    offers.set(change.id, { change, spot, was: file?.model.getValueInRange(range) ?? '', text: at.text, shift: change.line - at.startLine })
    return true
  }

  function placeOf({ change, spot, was, text }: Offer) {
    const file = files.get(change.path)
    // A file that wasn't there yet, or one that they made themselves since and left empty.
    if (!spot) return !file || !file.model.getValue() ? { file, range: new Range(1, 1, 1, 1) } : null
    const range = file && placeNow(file, spot, was, text)
    return range ? { file, range } : null
  }

  // Puts a change in, with what they made of it. False when the lines it replaces are no longer the same.
  function take(id: string, now: string[]) {
    const offer = offers.get(id)
    const place = offer && placeOf(offer)
    if (!offer || !place) return false
    const { change, text, shift } = offer
    let { file } = place
    if (!file) {
      file = create(change.path, '', 'you')
      hooks.addFile(change.path)
    }
    show(change.path)
    file.model.pushStackElement()
    putIn('assistant', file, place.range, text)
    // Only what they changed about it is theirs.
    const first = place.range.startLineNumber + shift
    for (const { at, was, now: theirs } of differences(change.now, now).reverse()) {
      const spot = placeFor({ line: first + at, was, now: theirs }, file.model.getLinesContent())
      putIn('you', file, rangeOf(spot), spot.text)
    }
    file.model.pushStackElement()
    drop(id)
    code.revealLineInCenterIfOutsideViewport(Math.min(first, file.model.getLineCount()))
    hooks.changed()
    return true
  }

  function drop(id: string) {
    const offer = offers.get(id)
    if (offer?.spot) files.get(offer.change.path)?.model.deltaDecorations([offer.spot], [])
    offers.delete(id)
  }

  function showOffer(id: string) {
    const offer = offers.get(id)
    const place = offer && placeOf(offer)
    if (!place?.file) return
    show(place.file.path)
    code.setSelection(place.range)
    code.revealRangeInCenterIfOutsideViewport(place.range)
  }

  // Which way it is from what they are looking at.
  function whereabouts() {
    const place = theirPlace()
    const line = place?.file.model.getDecorationRange(place.spot)?.startLineNumber ?? 1
    return { path: place && place.file !== open ? place.file.path : null, up: line < (code.getVisibleRanges()[0]?.startLineNumber ?? 1) }
  }

  const flag = document.createElement('div')
  flag.className = 'their-cursor'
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
    code.layoutContentWidget(widget)
  }

  function touched() {
    touchedAt = performance.now()
    if (!job?.started || job.waited) return
    job.file.model.pushStackElement()
    job.waited = true
  }
  window.addEventListener('keydown', touched, true)
  const used = () => (usedAt = performance.now())
  const uses = ['keydown', 'pointerdown', 'wheel'] as const
  for (const kind of uses) window.addEventListener(kind, used, { capture: true, passive: true })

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
    view: () => ({
      paths: [...files.keys()].sort(),
      open: open?.path ?? null,
      typing: job?.started === true,
      canUndoTheirs: last !== null || job?.started === true,
      unseen: unseen ? whereabouts() : null,
    }),
    focus: () => code.focus(),
    type,
    stopTyping,
    undoTheirs,
    goToTheirs,
    offer,
    take,
    drop,
    showOffer,
    // Lines of code from its answer. Pasted in, they are still the assistant's.
    wasShown: (lines: string[]) => lines.forEach((line) => offered.add(line)),
    dispose() {
      window.removeEventListener('keydown', touched, true)
      for (const kind of uses) window.removeEventListener(kind, used, true)
      clearTimeout(timer)
      job = null
      code.dispose()
      for (const { model } of files.values()) model.dispose()
    },
  }
}

const newlines = (text: string) => text.split('\n').length - 1

function theirBlocks(authors: Authors) {
  const blocks: { from: number; to: number; who: Author }[] = []
  authors.forEach((who, index) => {
    if (who !== 'interviewer' && who !== 'assistant') return
    const block = blocks.at(-1)
    if (block?.to === index && block.who === who) block.to++
    else blocks.push({ from: index + 1, to: index + 1, who })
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
