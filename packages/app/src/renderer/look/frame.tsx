import { createContext, useContext, useEffect, useRef, type MouseEvent, type ReactNode, type RefObject } from 'react'
import { Logo } from './logo.tsx'

export type Place = 'home' | 'calendar' | 'interviewers' | 'progress' | 'settings'

const PLACES: [Place, string][] = [
  ['home', 'Interviews'],
  ['calendar', 'Calendar'],
  ['interviewers', 'Interviewers'],
  ['progress', 'Progress'],
  ['settings', 'Settings'],
]

type Ask = (leave: () => void) => void

// The app provides it. On the first run there is none, since there is nowhere to go yet.
export const Navigation = createContext<{ go(place: Place): void; asking: RefObject<Ask | null> } | null>(null)

// For a form with changes that aren't saved. While `ask` isn't null, nobody leaves through the
// navigation: it is called instead, with what to do if the person wants to leave anyway.
export function useAskBeforeLeaving(ask: Ask | null) {
  const asking = useContext(Navigation)?.asking
  useEffect(() => {
    if (!asking) return
    asking.current = ask
    return () => void (asking.current = null)
  })
}

export function Nav({ at }: { at?: Place }) {
  const go = useContext(Navigation)?.go
  return (
    <header className="nav">
      <Logo />
      {go && (
        <nav>
          {PLACES.map(([place, name]) => (
            <button key={place} type="button" aria-current={place === at ? 'page' : undefined} onClick={() => go(place)}>
              {name}
            </button>
          ))}
        </nav>
      )}
    </header>
  )
}

type SplitProps = {
  nav: ReactNode
  // Ends with the Slab, which stays in view.
  side: ReactNode
  // A wider side, for the report's chart.
  wide?: boolean
  children: ReactNode
}

// Choose or read on the left, see what you're getting on the right.
export function Split({ nav, side, wide = false, children }: SplitProps) {
  return (
    <div className={wide ? 'split wide' : 'split'}>
      <main className="sheet">
        {nav}
        {children}
      </main>
      <aside className="side">{side}</aside>
    </div>
  )
}

export function Title({ children, right }: { children: string; right?: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null)
  // A new page starts with the focus at its top, so that Tab, Page Down and screen readers do too.
  useEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus()
  }, [children])
  return (
    <div className="title">
      <h1 ref={heading} tabIndex={-1}>
        {children}
      </h1>
      {right}
    </div>
  )
}

type SlabProps = {
  title: string
  note?: ReactNode
  // Makes the whole slab a button. `form` submits the form with that id instead.
  onClick?(): void
  form?: string
  autoFocus?: boolean
  // `wait` is an outline: something is missing, or there is nothing to do yet.
  // `busy` has the moving bar: something is going on and nobody knows how long it takes.
  is?: 'ready' | 'wait' | 'busy'
  // What it says changes all the time, and a screen reader would read out every change.
  counts?: boolean
  // Buttons that belong to it, when the slab itself isn't one.
  children?: ReactNode
}

// What a slab does mostly brings up the next one in the same place, where the second click of a double
// click would cancel, start or pay for something that nobody has read yet.
const onceOnly = {
  onClickCapture(event: MouseEvent) {
    if (event.detail < 2) return
    event.preventDefault()
    event.stopPropagation()
  },
}

export function Slab({ title, note, onClick, form, autoFocus, is = 'ready', counts = false, children }: SlabProps) {
  const words = (
    <>
      <strong>{title}</strong>
      {note && <span>{note}</span>}
    </>
  )
  if (onClick || form) {
    return (
      <button className={`slab ${is}`} type={form ? 'submit' : 'button'} form={form} autoFocus={autoFocus} onClick={onClick} {...onceOnly}>
        {words}
      </button>
    )
  }
  return (
    <section className={`slab ${is}`} role={is === 'ready' || counts ? undefined : 'status'} {...onceOnly}>
      {is === 'busy' && <i className="moving" aria-hidden="true" />}
      {words}
      {children}
    </section>
  )
}
