import type { PackMeta } from '../pack/schema.ts'

export type Language = 'cpp' | 'python' | 'java' | 'go' | 'rust' | 'javascript'

export type PackRequest = {
  type: PackMeta['type']
  // Technical and behavioral rounds are always spoken, and have no language and no pair.
  statement: PackMeta['statement']
  pair: boolean
  language: Language | null
  minutes: number
  difficulty: PackMeta['difficulty']
  // What the person wants to be asked about, in their own words.
  about: string
}

// Says how far along it is without giving the pack away.
export type MakingStep = 'planning' | 'solving' | 'writing' | 'testing' | 'fixing' | 'reading'

export type Made = { ok: true; dir: string; id: string } | { ok: false; reason: string }
