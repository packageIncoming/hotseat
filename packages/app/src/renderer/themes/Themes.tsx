import { useEffect, useRef, useState } from 'react'
import type { SavedThemes } from '../../shared/api.ts'
import { DEFAULT_THEME, PREMADE } from '../../shared/premade-themes.ts'
import type { Theme } from '../../shared/theme.ts'
import { Problems, messageOf } from '../parts.tsx'
import { Ask } from '../personas/Ask.tsx'
import type { SectionProps } from '../settings/section.ts'
import { Scrap } from './Scrap.tsx'
import { wear } from './wear.ts'
import './themes.css'

// A saved one is known by its file until its name has been read.
export function ThemeNow({ settings: { theme } }: SectionProps) {
  const [saved, setSaved] = useState<SavedThemes['themes']>([])
  useEffect(() => void window.hotseat.savedThemes().then(({ themes }) => setSaved(themes)), [theme])
  return [...PREMADE, ...saved].find(({ id }) => id === theme)?.theme.name ?? theme
}

export function Themes({ settings: { theme: chosen }, change, makeTheme }: SectionProps) {
  const [saved, setSaved] = useState<SavedThemes | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<{ id: string; name: string } | null>(null)
  const make = useRef<HTMLButtonElement>(null)

  const choose = (id: string) => change({ theme: id })
  const failed = (error: unknown) => setProblem(messageOf(error))
  const load = () => window.hotseat.savedThemes().then(setSaved, (error) => setSaved({ themes: [], problems: [messageOf(error)] }))
  useEffect(() => {
    void load()
    // Someone who just put a file in the folder comes back to this window and expects to see it.
    window.addEventListener('focus', load)
    return () => window.removeEventListener('focus', load)
  }, [])

  const own = saved?.themes ?? []
  const all = [...PREMADE, ...own]
  const worn = (all.find(({ id }) => id === chosen) ?? all.find(({ id }) => id === DEFAULT_THEME)!).theme
  // Goes back by itself when the choice couldn't be saved.
  useEffect(() => {
    if (saved) wear(worn)
  }, [saved, chosen])

  async function add() {
    setProblem(null)
    try {
      const id = await window.hotseat.addThemeFile()
      if (!id) return
      await load()
      choose(id)
    } catch (error) {
      failed(error)
    }
  }

  async function remove(id: string) {
    setDeleting(null)
    setProblem(null)
    try {
      await window.hotseat.deleteTheme(id)
      if (id === chosen) choose(DEFAULT_THEME)
    } catch (error) {
      failed(error)
    }
    await load()
    make.current?.focus()
  }

  if (!saved) return null

  const nameOfCopy = (theme: Theme) => {
    const taken = all.map((one) => one.theme.name)
    const name = `My ${theme.name}`.slice(0, 36)
    let free = name
    for (let n = 2; taken.includes(free); n++) free = `${name} ${n}`
    return free
  }

  return (
    <div className="side-scroll themes">
      <h2>Theme</h2>
      <ul role="radiogroup" aria-label="Theme">
        {all.map(({ id, theme }) => (
          <li key={id}>
            <label className="theme pickable">
              <input type="radio" name="theme" checked={theme === worn} onChange={() => choose(id)} />
              <Scrap theme={theme} />
              <span>{theme.name}</span>
            </label>
            {own.some((one) => one.id === id) && (
              <div className="buttons">
                <button type="button" className="txt" aria-label={`Edit ${theme.name}`} onClick={() => makeTheme({ id, theme, before: worn })}>
                  Edit
                </button>
                <button type="button" className="txt" aria-label={`Delete ${theme.name}`} onClick={() => setDeleting({ id, name: theme.name })}>
                  Delete
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <Problems list={[...(problem ? [problem] : []), ...saved.problems]} />
      <div className="buttons">
        <button type="button" className="btn" ref={make} onClick={() => makeTheme({ id: null, theme: { ...worn, name: nameOfCopy(worn) }, before: worn })}>
          Make your own
        </button>
        <button type="button" className="btn" onClick={() => void add()}>
          Add a theme file
        </button>
        <button type="button" className="btn" onClick={() => void window.hotseat.showThemesFolder().catch(failed)}>
          Open the folder
        </button>
      </div>
      {deleting && (
        <Ask question={`Delete ${deleting.name}? The file goes to the trash.`} onClose={() => setDeleting(null)}>
          <button className="btn" onClick={() => void remove(deleting.id)}>
            Delete
          </button>
          <button className="btn" onClick={() => setDeleting(null)}>
            Keep
          </button>
        </Ask>
      )}
    </div>
  )
}
