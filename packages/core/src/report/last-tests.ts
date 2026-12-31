import type { Pack } from '../pack/schema.ts'
import { activeCases } from '../run/runner.ts'
import type { Runner } from '../run/types.ts'
import type { SessionEvent } from '../session/types.ts'
import { messageOf } from '../session/utterance.ts'

// What to add to a session after the goodbye: the hidden tests that never ran on the code as it was left.
// That is a stage that was still open at the end, and one where they couldn't run when it was over.
export async function testMissed(pack: Pack, events: SessionEvent[], openRunner: () => Promise<Runner>): Promise<SessionEvent[]> {
  if (!pack.meta.code) return []
  const open = events.findLast((e) => e.type === 'stage_started')?.stageId
  const missed = pack.stages.flatMap((stage) => {
    const end = events.findIndex((e) => e.type === 'stage_done' && e.stageId === stage.id)
    const done = events[end]
    if (done?.type === 'stage_done' ? done.moved !== 'untested' : stage.id !== open) return []
    const before = done ? events.slice(0, end) : events
    const code = before.filter((e) => e.type === 'code')
    if (!code.length || !activeCases(pack, stage.id).length || testedLast(before, stage.id)) return []
    const files = { ...pack.files, ...Object.fromEntries(code.map((e) => [e.path, e.text])) }
    const told = new Set(before.filter((e) => e.type === 'told').map((e) => e.key))
    return [{ stage, files, told, at: (done ?? events.at(-1)!).at }]
  })
  if (!missed.length) return []

  let runner: Runner | null = null
  const found: SessionEvent[] = []
  try {
    const opened = (runner = await openRunner())
    for (const { stage, files, told, at } of missed) {
      const result = await opened.test(files, stage.id, told).catch(() => opened.test(files, stage.id, told))
      found.push({ at, type: 'tests', stageId: stage.id, result })
    }
  } catch (error) {
    const { stage, at } = missed[found.length]!
    found.push({ at, type: 'problem', message: `The hidden cases for "${stage.title}" could not run on the last code. ${messageOf(error)}` })
  } finally {
    await runner?.dispose().catch(() => {})
  }
  return found
}

// Whether the stage's hidden tests ran on the code as it was left.
export function testedLast(events: SessionEvent[], stageId: string): boolean {
  const tests = events.findLastIndex((e) => e.type === 'tests' && e.stageId === stageId)
  return tests > events.findLastIndex((e) => e.type === 'code')
}
