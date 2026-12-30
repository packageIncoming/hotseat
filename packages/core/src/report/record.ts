import type { SessionEvent } from '../session/types.ts'

// Events are saved as they finish, and speech is stamped with when it began. A said event with
// an id seen before replaces the earlier one.
export function inOrder(events: SessionEvent[]): SessionEvent[] {
  const latest = new Map(events.filter((e) => e.type === 'said').map((e) => [e.id, e]))
  return events.filter((e) => e.type !== 'said' || latest.get(e.id) === e).sort((a, b) => a.at - b.at)
}
