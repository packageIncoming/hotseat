import { createModels, judgeTargets, keepPaid, pickTargets, type Found, type Models, type Pack, type SessionEvent, type Store, type Target } from '@hotseat/core'
import { readKey } from './keys.ts'
import { progress } from './progress.ts'
import { readSettings } from './settings.ts'

const running = new Map<string, Promise<Found[] | null>>()

// The newest report may not have been read for weak points yet, so that comes first.
export async function pickFor(pack: Pack, models: Models): Promise<Target[]> {
  const { weak } = await progress()
  return pickTargets({ pack, weak, models })
}

export function goOver(
  sessions: Store,
  sessionId: string,
  whatHappened: () => Promise<{ pack: Pack; events: SessionEvent[] }>,
): Promise<Found[] | null> {
  let result = running.get(sessionId)
  if (!result) {
    result = once(sessions, sessionId, whatHappened).finally(() => running.delete(sessionId))
    running.set(sessionId, result)
  }
  return result
}

async function once(sessions: Store, sessionId: string, whatHappened: () => Promise<{ pack: Pack; events: SessionEvent[] }>) {
  const report = sessions.report(sessionId)
  const rematch = sessions.rematch(sessionId)
  if (!report || !rematch) return null
  if (rematch.found) return rematch.found

  const { targets } = rematch
  const { pack, events } = await whatHappened()
  const key = await readKey('anthropic')
  if (!key) throw new Error('The Anthropic key is missing or can no longer be read. Enter it again in Settings.')
  const choice = (await readSettings()).models
  const { models } = keepPaid(createModels(key, choice), choice, sessions.paid(sessionId), (paid) => sessions.savePaid(sessionId, paid))
  const found = await judgeTargets({ targets, pack, report, events, models })
  sessions.saveRematch(sessionId, { targets, found })
  return found
}
