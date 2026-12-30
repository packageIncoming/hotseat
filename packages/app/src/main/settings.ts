import { DEFAULT_MODELS, DEFAULT_VOICE_ID } from '@hotseat/core'
import { app } from 'electron'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { Settings } from '../shared/api.ts'
import { readJson, writeJson } from './json.ts'

const file = () => join(app.getPath('userData'), 'settings.json')

export async function readSettings(): Promise<Settings> {
  const home = join(app.getPath('home'), 'Hotseat')
  const saved = await readJson<Partial<Settings>>(file(), {})
  return {
    models: { ...DEFAULT_MODELS, ...saved.models },
    voiceId: saved.voiceId ?? DEFAULT_VOICE_ID,
    packsDir: saved.packsDir ?? join(home, 'packs'),
    sessionsDir: saved.sessionsDir ?? join(home, 'sessions'),
  }
}

export const saveSettings = (settings: Settings) => writeJson(file(), settings)

export async function makeFolders() {
  const { packsDir, sessionsDir } = await readSettings()
  await mkdir(packsDir, { recursive: true })
  await mkdir(sessionsDir, { recursive: true })
}
