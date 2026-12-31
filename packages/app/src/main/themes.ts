import { fileTrouble, patiently } from '@hotseat/core'
import { app, dialog, nativeTheme, shell, type BrowserWindow } from 'electron'
import { mkdir, readdir, readFile, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { SavedThemes } from '../shared/api.ts'
import { DEFAULT_THEME, PREMADE } from '../shared/premade-themes.ts'
import { readTheme, type Theme } from '../shared/theme.ts'
import { writeJson } from './json.ts'
import { readSettings } from './settings.ts'

const folder = () => join(app.getPath('home'), 'Hotseat', 'themes')

// A file name with its ending is never the id of a premade one.
export async function savedThemes(): Promise<SavedThemes> {
  const found: SavedThemes = { themes: [], problems: [] }
  const names = await readdir(folder()).catch((error: NodeJS.ErrnoException) => {
    // The app wears one of these from the start, so it has to come up without them too.
    if (error.code !== 'ENOENT') found.problems.push(`Your themes folder can't be opened: ${folder()}. ${fileTrouble(error)}`)
    return []
  })
  for (const id of names.filter((name) => /^[^.].*\.json$/i.test(name))) {
    try {
      found.themes.push({ id, theme: await readFrom(join(folder(), id)) })
    } catch (error) {
      found.problems.push(`${id} can't be used. ${(error as Error).message}`)
    }
  }
  found.themes.sort((a, b) => a.theme.name.localeCompare(b.theme.name))
  return found
}

// The one that was picked, or the default if its file is gone or broken.
export async function themeInUse(): Promise<Theme> {
  const { theme: id } = await readSettings()
  const all = [...PREMADE, ...(await savedThemes()).themes]
  return (all.find((one) => one.id === id) ?? all.find((one) => one.id === DEFAULT_THEME)!).theme
}

// What isn't on the page: the window behind it, its title bar, and the system's own dialogs.
export async function dress(window: BrowserWindow | null) {
  const { mode, colors } = await themeInUse()
  nativeTheme.themeSource = mode
  window?.setBackgroundColor(colors.background)
}

export async function saveTheme(id: string | null, draft: Theme): Promise<string> {
  const theme = readTheme(JSON.stringify(draft))
  const { themes } = await savedThemes()
  if (id !== null && !themes.some((one) => one.id === id)) throw new Error("That theme's file is gone. Save it as a new one.")
  if ([...PREMADE, ...themes].some((one) => one.id !== id && plain(one.theme.name) === plain(theme.name))) {
    throw new Error(`There is already a theme called ${theme.name}. Give this one another name.`)
  }
  const file = id ?? (await freeName(theme.name))
  await writeJson(join(folder(), file), theme)
  return file
}

export async function deleteTheme(id: string) {
  if (!(await savedThemes()).themes.some((one) => one.id === id)) throw new Error('That theme is already gone.')
  await patiently(() => shell.trashItem(join(folder(), id)))
}

export async function addThemeFile(window: BrowserWindow): Promise<string | null> {
  const { canceled, filePaths } = await dialog.showOpenDialog(window, {
    properties: ['openFile'],
    filters: [{ name: 'Themes', extensions: ['json'] }],
  })
  const file = filePaths[0]
  if (canceled || !file) return null
  const theme = await readFrom(file).catch((error: Error) => {
    throw new Error(`${basename(file)} can't be used. ${error.message}`)
  })
  const taken = new Set([...PREMADE, ...(await savedThemes()).themes].map((one) => plain(one.theme.name)))
  const { name } = theme
  for (let n = 2; taken.has(plain(theme.name)); n++) theme.name = `${name.slice(0, 36)} ${n}`
  return saveTheme(null, theme)
}

export async function openThemesFolder() {
  await mkdir(folder(), { recursive: true })
  const problem = await shell.openPath(folder())
  if (problem) throw new Error(`The folder could not be opened. ${problem}`)
}

async function readFrom(file: string) {
  if ((await stat(file)).size > 100_000) throw new Error('It is too big to be a theme.')
  return readTheme(await readFile(file, 'utf8'))
}

async function freeName(name: string) {
  const taken = new Set((await readdir(folder()).catch(() => [])).map(plain))
  const words = plain(name).replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'theme'
  let file = `${words}.json`
  for (let n = 2; taken.has(file); n++) file = `${words}-${n}.json`
  return file
}

// Windows and macOS see Dusk.json and dusk.json as one file.
const plain = (words: string) => words.normalize('NFC').toLowerCase()
