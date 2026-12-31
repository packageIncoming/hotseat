import { hasCode, PackFile, type PackMeta } from '../pack/schema.ts'
import type { Topic } from '../progress/types.ts'
import type { Kind, Practised } from './types.ts'

// The kinds that can be planned. A new pack type is one by itself, with its id as the name. Add it
// here to give it a better one.
const ABOUT: Record<string, { name: string; common: number; minutes?: number }> = {
  coding: { name: 'Coding', common: 3 },
  leetcode: { name: 'LeetCode', common: 3 },
  repo: { name: 'In a repo', common: 1 },
  technical: { name: 'Technical', common: 2 },
  behavioral: { name: 'Behavioral', common: 2 },
  design: { name: 'System design', common: 2 },
  projects: { name: 'Your projects', common: 1 },
  // Only when they ask for one or their interview is one.
  onsite: { name: 'Full onsite', common: 0, minutes: 145 },
}
const USUAL_MINUTES = 45
const HEAVY_MINUTES = 60

export const kindOf = ({ type, projects }: { type: PackMeta['type']; projects?: boolean }) => (projects ? 'projects' : type)

const capital = (id: string) => id[0]!.toUpperCase() + id.slice(1).replaceAll('_', ' ')
export const kindName = (id: string) => ABOUT[id]?.name ?? capital(id)

export function kindsFrom(packs: { kind: string; minutes: number }[], leetcodeReady: boolean): Kind[] {
  const types: string[] = PackFile.shape.type.options
  return [...new Set([...Object.keys(ABOUT), ...types])].map((id) => {
    const lengths = packs.filter(({ kind }) => kind === id).map(({ minutes }) => minutes).sort((a, b) => a - b)
    const minutes = lengths[Math.floor((lengths.length - 1) / 2)] ?? ABOUT[id]?.minutes ?? USUAL_MINUTES
    return {
      id,
      name: kindName(id),
      common: ABOUT[id]?.common ?? 1,
      minutes,
      heavy: minutes >= HEAVY_MINUTES || id === 'leetcode' || (types.includes(id) && hasCode(id as PackMeta['type'])),
      ready: id === 'leetcode' ? leetcodeReady : lengths.length > 0,
    }
  })
}

// Once isn't a trend, so it takes two slips in the same kind. `weak` has the worst first.
export function slipsFrom(weak: Topic[], sessions: Practised[]): Record<string, string> {
  const kinds = new Map(sessions.map(({ id, kind }) => [id, kind]))
  const slips: Record<string, string> = {}
  for (const { name, moments } of weak) {
    const times = new Map<string, number>()
    for (const { sessionId, outcome } of moments) {
      const kind = kinds.get(sessionId)
      if (!kind || outcome !== 'slipped') continue
      times.set(kind, (times.get(kind) ?? 0) + 1)
      if (times.get(kind) === 2) slips[kind] ??= name
    }
  }
  return slips
}
