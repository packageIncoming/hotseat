import type { ModelChoice, PackCard, Report, SessionControls, SessionUpdate, Style } from '@hotseat/core'

export type KeyName = 'anthropic' | 'elevenlabs'

export type Settings = {
  models: ModelChoice
  voiceId: string
  packsDir: string
  sessionsDir: string
}

export type PackEntry = { card: PackCard; problems: [] } | { card: null; id: string; problems: string[] }

export type PastSession = { id: string; packTitle: string; date: string; score: number | null }

// Exposed to the window as `window.hotseat`. Keys go in and never come back out.
export type Api = {
  packs(): Promise<PackEntry[]>
  styles(): Promise<Pick<Style, 'id' | 'name' | 'blurb'>[]>
  settings(): Promise<Settings>
  saveSettings(settings: Settings): Promise<void>
  hasKeys(): Promise<Record<KeyName, boolean>>
  saveKey(name: KeyName, value: string): Promise<void>
  modelIds(): Promise<string[]>
  voices(): Promise<{ id: string; name: string }[]>
  chooseFolder(): Promise<string | null>
  // Runs the pack's reference solutions the first time, then opens the session.
  open(packId: string, styleId: string): Promise<{ ok: true; sessionId: string; card: PackCard } | { ok: false; problems: string[] }>
  session: SessionControls
  onUpdate(listener: (update: SessionUpdate) => void): () => void
  // Resolves when grading is finished.
  report(sessionId: string): Promise<Report>
  pastSessions(): Promise<PastSession[]>
  showFolder(sessionId: string): Promise<void>
}
