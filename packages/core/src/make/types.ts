import type { PackMeta } from '../pack/schema.ts'
import type { Repo } from '../repo/types.ts'
import type { Source } from './sources.ts'

export type Language = 'cpp' | 'python' | 'java' | 'go' | 'rust' | 'javascript'

export type PackRequest = {
  type: PackMeta['type']
  // Technical, behavioral and design rounds are always spoken, and have no language and no pair.
  statement: PackMeta['statement']
  pair: boolean
  // Only with code. They have an AI assistant to type to.
  assistant?: boolean
  language: Language | null
  minutes: number
  difficulty: PackMeta['difficulty']
  // What the person wants to be asked about, in their own words.
  about: string
}

// For an interview about what the person has built, made from their own files.
export type ProjectsRequest = {
  resume: Source
  // READMEs and notes about the projects in it.
  others: Source[]
  // Their code. With `walk`, it is gone through piece by piece.
  repos: Repo[]
  walk: boolean
  // The job they want, as it was posted. Can be empty.
  posting: string
  // The one to stay on, as they call it. Empty for the whole resume.
  project: string
  minutes: number
  depth: 'engineering' | 'story' | 'both'
}

// Says how far along it is without giving the pack away.
export type MakingStep = 'planning' | 'solving' | 'writing' | 'testing' | 'fixing' | 'reading'

// `rough`: it passes every check, but the last reading for anything unclear couldn't be finished.
export type Made = { ok: true; dir: string; id: string; rough?: boolean } | { ok: false; reason: string }
