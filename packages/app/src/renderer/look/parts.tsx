import { useId, type CSSProperties, type ReactNode } from 'react'
import { Chair, MyChair } from './chairs.tsx'

export type Option<T> = { value: T; label: ReactNode; note?: string; disabled?: boolean }

type ChoicesProps<T> = {
  label: string
  options: Option<T>[]
  value: T | null
  onChange(value: T): void
  // Only as wide as the words.
  fit?: boolean
  // For when what is being chosen is plain to see. A screen reader still says it.
  hideLabel?: boolean
  disabled?: boolean
}

export function Choices<T extends string | number | boolean>({ label, options, value, onChange, fit, hideLabel, disabled }: ChoicesProps<T>) {
  const name = useId()
  return (
    <fieldset className="set" disabled={disabled}>
      <legend className={hideLabel ? 'unseen' : 'label'}>{label}</legend>
      <div className={fit ? 'set-strip fit' : 'set-strip'}>
        {options.map((one) => (
          <label key={String(one.value)} className="set-one">
            <input type="radio" name={name} checked={one.value === value} disabled={one.disabled} onChange={() => onChange(one.value)} />
            <span>
              {one.label}
              {one.note && <small>{one.note}</small>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

type FieldProps = {
  label: string
  hint?: ReactNode
  problem?: string | null
  // Spread what it is given onto the input, textarea or select.
  children(props: { id: string; className: string; 'aria-invalid': true | undefined; 'aria-describedby': string }): ReactNode
}

export function Field({ label, hint, problem, children }: FieldProps) {
  const id = useId()
  return (
    <div className="field-block">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      {children({ id, className: 'entry', 'aria-invalid': problem ? true : undefined, 'aria-describedby': `${id}-about` })}
      <div id={`${id}-about`}>
        {problem && (
          <p className="wrong" role="alert">
            {problem}
          </p>
        )}
        {hint && <p className="hint">{hint}</p>}
      </div>
    </div>
  )
}

type PickRowProps = { name: string; checked: boolean; disabled?: boolean; onPick(): void; children: ReactNode }

// One line of a list where one can be chosen. The list sets the columns with `--columns`.
export function PickRow({ name, checked, disabled, onPick, children }: PickRowProps) {
  return (
    <label className="list-row pickable">
      <input type="radio" name={name} checked={checked} disabled={disabled} onChange={onPick} />
      {children}
    </label>
  )
}

export type Tone = 'good' | 'warn' | 'bad'

// How full it is says how it went, so it still reads without the color. The word for it goes next to it.
export function Disc({ full, tone }: { full: number; tone?: Tone }) {
  return <i className={tone ? `disc ${tone}` : 'disc'} style={{ '--full': full } as CSSProperties} aria-hidden="true" />
}

// A hidden test that never ran.
export const NotRun = () => <i className="disc not-run" aria-hidden="true" />

// A disc is an hour, so 90 minutes is one and a half.
export function Length({ minutes }: { minutes: number }) {
  return (
    <span className="length">
      {Array.from({ length: Math.ceil(minutes / 60) }, (_, i) => (
        <Disc key={i} full={Math.min(1, minutes / 60 - i)} />
      ))}
      <span>{minutes} min</span>
    </span>
  )
}

type QuoteProps = {
  // Milliseconds from the start of the session.
  at: number
  // Left out for what you said or wrote yourself. Null is a surprise.
  persona?: string | null
  code?: boolean
  // Typed to the assistant, or code of its that you took.
  assistant?: 'asked' | 'taken'
  // For words that can be heard.
  play?: { on: boolean; onClick(): void }
  children: string
}

export function Quote({ at, persona, code = false, assistant, play, children }: QuoteProps) {
  return (
    <figure className="quote">
      {persona === undefined ? <MyChair /> : <Chair persona={persona} is="live" />}
      <figcaption>{clock(at / 1000)}</figcaption>
      {code ? (
        <pre>{children}</pre>
      ) : (
        <blockquote>
          “{children}”
          {play && (
            <button className="txt" aria-label={`${play.on ? 'Stop' : 'Play'} what was said at ${clock(at / 1000)}`} onClick={play.onClick}>
              {play.on ? 'Stop' : 'Play'}
            </button>
          )}
        </blockquote>
      )}
      {assistant && <small className="muted">{{ asked: 'Typed to the assistant', taken: "The assistant's code, which you took" }[assistant]}</small>}
    </figure>
  )
}

export function Nothing({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="nothing">
      <h2>{title}</h2>
      {children}
    </div>
  )
}

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds) % 60).padStart(2, '0')}`
