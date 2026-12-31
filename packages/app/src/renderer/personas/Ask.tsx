import { useLayoutEffect, useRef, type ReactNode } from 'react'

type Props = { question: string; onClose(): void; children: ReactNode }

// Escape closes it. The last button is the one that changes nothing, and starts with the focus.
export function Ask({ question, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  // Not useEffect: closing it gives the focus back, and only while it is still on the page.
  useLayoutEffect(() => {
    const shown = dialog.current!
    shown.showModal()
    shown.querySelector<HTMLElement>('button:last-of-type')?.focus()
    return () => shown.close()
  }, [])
  return (
    <dialog ref={dialog} className="ask" aria-label={question} onCancel={onClose}>
      <p>{question}</p>
      <div className="buttons">{children}</div>
    </dialog>
  )
}
