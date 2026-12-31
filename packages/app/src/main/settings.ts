import { DEFAULT_MODELS, DEFAULT_VOICE_ID, fileTrouble, type ModelChoice } from '@hotseat/core'
import { app } from 'electron'
import { mkdir, mkdtemp, rmdir, statfs } from 'node:fs/promises'
import { join } from 'node:path'
import type { Settings } from '../shared/api.ts'
import { DEFAULT_THEME } from '../shared/premade-themes.ts'
import { readJson, writeJson } from './json.ts'

const file = () => join(app.getPath('userData'), 'settings.json')

let saved: Partial<Settings> = {}

// Every page needs them, so there is always an answer: what isn't there or makes no sense is as it comes.
export async function readSettings(): Promise<Settings> {
  saved = await readJson<Partial<Settings>>(file(), {}).catch(() => saved)
  const home = join(app.getPath('home'), 'Hotseat')
  const models = Object.entries(DEFAULT_MODELS).map(([role, id]) => [role, like(id, saved.models?.[role as keyof ModelChoice])])
  return {
    models: Object.fromEntries(models),
    voiceId: like(DEFAULT_VOICE_ID, saved.voiceId),
    mic: typeof saved.mic?.id === 'string' ? saved.mic : null,
    speaker: typeof saved.speaker?.id === 'string' ? saved.speaker : null,
    packsDir: like(join(home, 'packs'), saved.packsDir),
    personasDir: like(join(home, 'personas'), saved.personasDir),
    sessionsDir: like(join(home, 'sessions'), saved.sessionsDir),
    theme: like(DEFAULT_THEME, saved.theme),
    keepRecordings: like(true, saved.keepRecordings),
  }
}

const like = <T>(usual: T, found: unknown) => (typeof found === typeof usual && found !== '' ? (found as T) : usual)

export const saveSettings = (settings: Settings) => writeJson(file(), settings)

// One can be on a drive that isn't there today. The pages that need it say so.
export async function makeFolders() {
  const { packsDir, personasDir, sessionsDir } = await readSettings()
  for (const folder of [packsDir, personasDir, sessionsDir]) await mkdir(folder, { recursive: true }).catch(() => {})
}

const ROOM = 50 * 1024 * 1024

// Tried for real, since a folder can be there and take no files.
async function whyNoFiles(folder: string): Promise<string | null> {
  try {
    await mkdir(folder, { recursive: true })
    await rmdir(await mkdtemp(join(folder, '.try-')))
    const { blocks, bavail, bsize } = await statfs(folder)
    return blocks > 0 && bavail * bsize < ROOM ? 'There is almost no room left on the disk. An hour takes up to 20 MB.' : null
  } catch (error) {
    return fileTrouble(error)
  }
}

export async function cantWrite(folder: string): Promise<string | null> {
  const why = await whyNoFiles(folder)
  return why && `Nothing can be saved in ${folder}. ${why}`
}

// Why an interview couldn't be saved, before anything is spent on it.
export async function whyNotSaved(folder: string): Promise<string | null> {
  const why = await whyNoFiles(folder)
  return why && `The interview couldn't be saved in ${folder}. ${why} You can also pick another folder in Settings.`
}
