import type { ComponentType } from 'react'
import type { Settings } from '../../shared/api.ts'
import type { Start } from '../themes/index.ts'

export type Loaded<T> = { value: T | null; problem: string | null }

export type SectionProps = {
  settings: Settings
  // Shown and saved at once.
  change(some: Partial<Settings>): void
  // What each service has to choose from. That it answers also says that its key works.
  models: Loaded<string[]>
  voices: Loaded<{ id: string; name: string }[]>
  // Asks both again, after a key has changed.
  reload(): void
  // Takes the whole window until it is done.
  makeTheme(start: Start): void
}

// One line in the list on the left, and the whole right side when it is picked.
export type Section = {
  name: string
  // How it is set now, in a few words.
  Now: ComponentType<SectionProps>
  Side: ComponentType<SectionProps>
}
