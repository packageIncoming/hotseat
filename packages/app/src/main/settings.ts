import { DEFAULT_MODELS, DEFAULT_VOICE_ID } from '@hotseat/core'
import { app } from 'electron'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { Settings } from '../shared/api.ts'
import { DEFAULT_THEME } from '../shared/premade-themes.ts'
import { readJson, writeJson } from './json.ts'

const file = () => join(app.getPath('userData'), 'settings.json')

export async function readSettings(): Promise<Settings> {
  const home = join(app.getPath('home'), 'Hotseat')
  const saved = await readJson<Partial<Settings>>(file(), {})
  return {
    models: { ...DEFAULT_MODELS, ...saved.models },
    voiceId: saved.voiceId ?? DEFAULT_VOICE_ID,
    mic: saved.mic ?? null,
    speaker: saved.speaker ?? null,
    packsDir: saved.packsDir ?? join(home, 'packs'),
    personasDir: saved.personasDir ?? join(home, 'personas'),
    sessionsDir: saved.sessionsDir ?? join(home, 'sessions'),
    theme: saved.theme ?? DEFAULT_THEME,
    keepRecordings: saved.keepRecordings ?? true,
  }
}

export const saveSettings = (settings: Settings) => writeJson(file(), settings)

export async function makeFolders() {
  const { packsDir, personasDir, sessionsDir } = await readSettings()
  for (const folder of [packsDir, personasDir, sessionsDir]) await mkdir(folder, { recursive: true })
}
