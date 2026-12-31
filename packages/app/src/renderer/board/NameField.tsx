import { isBox, type Board, type Item } from '@hotseat/core/board'
import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { edgesOf, isAround, nameArea } from './geometry.ts'

// Long enough without a key to be done with it. The interviewer gets to see it then, also when the
// field stays open while they talk.
const DONE_MS = 1500

type Props = {
  item: Exclude<Item, { is: 'stroke' }>
  board: Board
  view: { x: number; y: number; zoom: number }
  onTyping(): void
  onSettle(text: string, closes: boolean): void
}

export function NameField({ item, board, view, onTyping, onSettle }: Props) {
  const field = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const closed = useRef(false)
  // Every new render has a new one, and the timer needs the last.
  const settle = useRef(onSettle)
  settle.current = onSettle

  useLayoutEffect(() => {
    const at = field.current!
    at.textContent = item.text
    at.focus()
    getSelection()!.selectAllChildren(at)
    return () => clearTimeout(timer.current)
  }, [])

  const text = () => field.current!.innerText.replace(/\n$/, '')
  function close() {
    if (closed.current) return
    closed.current = true
    clearTimeout(timer.current)
    settle.current(text().trim(), true)
  }

  const box = isBox(item)
  const at = edgesOf(item, board)
  const area = box ? nameArea(item, isAround(item, board)) : null
  const place = area ? { x: at.x + area.x, y: at.y + area.y } : item.is === 'arrow' ? { x: at.x + at.w / 2, y: at.y + at.h / 2 } : at
  return (
    <div
      className={`board-name ${box ? 'box' : item.is}`}
      style={{ left: view.x + place.x * view.zoom, top: view.y + place.y * view.zoom, '--zoom': view.zoom, ...(area && { width: area.w, height: area.h }) } as CSSProperties}
    >
      <div
        ref={field}
        contentEditable="plaintext-only"
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={item.is === 'words' ? 'Text' : 'Name'}
        spellCheck={false}
        onInput={() => {
          onTyping()
          clearTimeout(timer.current)
          timer.current = setTimeout(() => settle.current(text(), false), DONE_MS)
        }}
        onKeyDown={(event) => {
          // A name is mostly one line. Text on its own is often a list.
          const ends = event.key === 'Escape' || event.key === 'Tab' || (event.key === 'Enter' && !event.shiftKey && (item.is !== 'words' || event.ctrlKey || event.metaKey))
          if (!ends || event.nativeEvent.isComposing) return
          event.preventDefault()
          close()
        }}
        onBlur={close}
      />
    </div>
  )
}
