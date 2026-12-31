import { DEFAULT_MODELS, DEFAULT_VOICE_ID, type ModelChoice } from '@hotseat/core'
import { app } from 'electron'
import { copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Settings } from '../shared/api.ts'
import { DEFAULT_THEME } from '../shared/premade-themes.ts'
import { putAside, readJson, writeJson } from './json.ts'

const file = () => join(app.getPath('userData'), 'settings.json')

const LOST = "Some of your settings could not be read, so those are back to how they come. If you had picked other folders, pick them again."

let saved: Partial<Settings> = {}
let mending = false

// Every page needs them, so there is always an answer.
export async function readSettings(): Promise<Settings> {
  saved = await readJson<Partial<Settings>>(file(), {}, LOST).catch(() => saved)
  const home = join(app.getPath('home'), 'Hotseat')
  let damaged = false
  // What isn't there is as it comes, and so is what makes no sense.
  function like<T>(usual: T, found: unknown): T {
    if (found === undefined) return usual
    if (typeof found === typeof usual && found !== '') return found as T
    damaged = true
    return usual
  }
  const device = (found: Settings['mic'] | undefined) => (found ? like({ id: '', label: '' }, typeof found.id === 'string' ? found : 0) : null)
  const models = Object.entries(DEFAULT_MODELS).map(([role, id]) => [role, like(id, saved.models?.[role as keyof ModelChoice])])
  const settings: Settings = {
    models: Object.fromEntries(models),
    voiceId: like(DEFAULT_VOICE_ID, saved.voiceId),
    mic: device(saved.mic),
    speaker: device(saved.speaker),
    packsDir: like(join(home, 'packs'), saved.packsDir),
    personasDir: like(join(home, 'personas'), saved.personasDir),
    sessionsDir: like(join(home, 'sessions'), saved.sessionsDir),
    theme: like(DEFAULT_THEME, saved.theme),
    keepRecordings: like(true, saved.keepRecordings),
  }
  if (damaged && !mending) {
    mending = true
    await putAside(file(), LOST, copyFile)
    await saveSettings(settings).finally(() => (mending = false))
  }
  return settings
}

export const saveSettings = (settings: Settings) => writeJson(file(), settings)
