import { useEffect, useRef, useState } from 'react'
import { isColor, type ColorName, type Theme } from '../../shared/theme.ts'
import { Field, Nav, Slab, Split, Title, useAskBeforeLeaving } from '../look/index.ts'
import { messageOf } from '../parts.tsx'
import { Ask } from '../personas/Ask.tsx'
import { SHAPE, brightness } from './color.ts'
import { fixed, problemsOf } from './check.ts'
import { More, Scrap } from './Scrap.tsx'
import { wear } from './wear.ts'

// The id is null for a new one, which starts as a copy. `before` is what the app goes back to.
export type Start = { id: string | null; theme: Theme; before: Theme }

const GROUPS: { name: string; colors: [ColorName, string][] }[] = [
  {
    name: 'The window',
    colors: [
      ['background', 'Background'],
      ['panel', 'Panel on the right'],
      ['text', 'Text'],
      ['quiet', 'Quiet text'],
      ['selected', 'Selected'],
      ['onSelected', 'Text on selected'],
      ['button', 'Main button'],
    ],
  },
  {
    name: 'How it went',
    colors: [
      ['pass', 'Passed'],
      ['warning', 'Warning'],
      ['fail', 'Failed'],
    ],
  },
  {
    name: 'Code',
    colors: [
      ['codeBackground', 'Code background'],
      ['keyword', 'Keywords'],
      ['string', 'Strings'],
      ['number', 'Numbers'],
      ['function', 'Functions'],
      ['type', 'Types'],
      ['comment', 'Comments'],
    ],
  },
]
const LABELS = Object.fromEntries(GROUPS.flatMap(({ colors }) => colors)) as Record<ColorName, string>

// Done with the id it was saved under, or null.
export function ThemeMaker({ start, onDone }: { start: Start; onDone(id: string | null): void }) {
  const [theme, setTheme] = useState(start.theme)
  const [problem, setProblem] = useState<string | null>(null)
  const [leaving, setLeaving] = useState<(() => void) | null>(null)
  const saved = useRef(false)

  useEffect(() => wear(theme), [theme])
  useEffect(() => () => void (saved.current || wear(start.before)), [])

  const changed = JSON.stringify(theme) !== JSON.stringify(start.theme)
  const leave = (go: () => void) => setLeaving(() => go)
  useAskBeforeLeaving(changed ? leave : null)

  const paint = (color: ColorName, value: string) => {
    const colors = { ...theme.colors, [color]: value }
    setTheme({ ...theme, colors, mode: brightness(colors.background) > 0.18 ? 'light' : 'dark' })
  }

  async function save() {
    try {
      const id = await window.hotseat.saveTheme(start.id, theme)
      saved.current = true
      onDone(id)
    } catch (error) {
      setProblem(messageOf(error))
    }
  }

  const cancel = () => onDone(null)
  const named = theme.name.trim() !== ''
  return (
    <Split
      nav={<Nav at="settings" />}
      side={
        <>
          <div className="side-scroll theme-preview">
            <Scrap theme={theme}>
              <More />
            </Scrap>
            <HardToRead theme={theme} onFix={setTheme} />
          </div>
          {named ? <Slab title="Save theme" form="theme" note="It becomes a file that you can give to others." /> : <Slab is="wait" title="Give it a name" />}
        </>
      }
    >
      <Title
        right={
          <button type="button" className="btn" onClick={() => (changed ? leave(cancel) : cancel())}>
            Cancel
          </button>
        }
      >
        {start.id ? `Edit ${start.theme.name}` : 'Make your own theme'}
      </Title>
      <form
        id="theme"
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <Field label="Name" problem={problem}>
          {(props) => (
            <input
              {...props}
              autoComplete="off"
              maxLength={40}
              value={theme.name}
              onChange={(event) => {
                setTheme({ ...theme, name: event.target.value })
                setProblem(null)
              }}
            />
          )}
        </Field>
        {GROUPS.map(({ name, colors }) => (
          <fieldset key={name}>
            <legend className="label">{name}</legend>
            <div className="theme-colors">
              {colors.map(([color, label]) => (
                <ColorField key={color} label={label} value={theme.colors[color]} onChange={(value) => paint(color, value)} />
              ))}
            </div>
          </fieldset>
        ))}
      </form>
      {leaving && (
        <Ask question={`${theme.name.trim() || 'This theme'} isn't saved yet.`} onClose={() => setLeaving(null)}>
          <button
            className="btn main"
            disabled={!named}
            onClick={() => {
              setLeaving(null)
              void save()
            }}
          >
            Save
          </button>
          <button className="btn" onClick={leaving}>
            Don't save
          </button>
          <button className="btn" onClick={() => setLeaving(null)}>
            Keep editing
          </button>
        </Ask>
      )}
    </Split>
  )
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange(value: string): void }) {
  // Half a color can't be shown, so what is typed stays here until it is a whole one.
  const [typed, setTyped] = useState<string | null>(null)
  return (
    <div className="theme-color">
      <input type="color" aria-label={`Pick a color for ${label}`} value={value} onChange={(event) => onChange(event.target.value)} />
      <label>
        {label}
        <input
          className="entry"
          spellCheck={false}
          autoComplete="off"
          maxLength={7}
          aria-invalid={typed !== null || undefined}
          title={typed !== null ? 'Write it like #1a2b3c' : undefined}
          value={typed ?? value}
          onChange={(event) => {
            const text = event.target.value.trim()
            const color = text.startsWith('#') ? text : `#${text}`
            if (isColor(color)) onChange(color.toLowerCase())
            setTyped(isColor(color) ? null : event.target.value)
          }}
          onBlur={() => setTyped(null)}
        />
      </label>
    </div>
  )
}

function HardToRead({ theme, onFix }: { theme: Theme; onFix(theme: Theme): void }) {
  const problems = problemsOf(theme)
  if (problems.length === 0) return <p className="muted">Everything is easy to read.</p>

  function fixAll() {
    let next = theme
    // More than once, since hover colors and the like follow the text.
    for (let round = 0; round < 3; round++) for (const { color } of problemsOf(next)) next = fixed(next, color)
    onFix(next)
  }

  return (
    <section className="theme-warnings" role="status">
      <div>
        <h2>Hard to read</h2>
        {problems.length > 1 && (
          <button type="button" className="btn" onClick={fixAll}>
            Fix all
          </button>
        )}
      </div>
      <ul>
        {problems.map(({ color, on, need }) => (
          <li key={color}>
            <p>
              {LABELS[color]} on {on} is hard to {need === SHAPE ? 'see' : 'read'}.
            </p>
            <button type="button" className="btn" onClick={() => onFix(fixed(theme, color))}>
              Fix
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
