import type { SessionEvent } from '../session/types.ts'

// Events are saved as they finish, and speech is stamped with when it began. What was said, the code and
// the whiteboard can be saved again under the same id, and then the last one counts.
export function inOrder(events: SessionEvent[]): SessionEvent[] {
  const replaces = (e: SessionEvent) => e.type === 'said' || e.type === 'code' || e.type === 'board'
  const latest = new Map(events.filter(replaces).map((e) => [(e as { id: string }).id, e]))
  return events.filter((e) => !replaces(e) || latest.get((e as { id: string }).id) === e).sort((a, b) => a.at - b.at)
}
