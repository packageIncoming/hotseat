import type { Pack } from '../pack/schema.ts'
import { activeCases } from '../run/runner.ts'
import type { Runner } from '../run/types.ts'
import type { SessionEvent } from '../session/types.ts'
import { messageOf } from '../session/utterance.ts'

// A stage that was still open when the session ended never had its hidden tests run on the last
// code. This runs them, after the goodbye, and returns what to add to the session. Null means
// there is nothing to run.
export async function testLastCode(
  pack: Pack,
  events: SessionEvent[],
  openRunner: () => Promise<Runner>,
): Promise<SessionEvent | null> {
  const stageId = events.findLast((e) => e.type === 'stage_started')?.stageId
  const stage = pack.stages.find((s) => s.id === stageId)
  if (!stage || events.some((e) => e.type === 'stage_done' && e.stageId === stage.id)) return null
  const code = events.filter((e) => e.type === 'code')
  if (!pack.meta.code || !code.length || !activeCases(pack, stage.id).length || testedLast(events, stage.id)) return null

  const files = { ...pack.files, ...Object.fromEntries(code.map((e) => [e.path, e.text])) }
  const told = new Set(events.filter((e) => e.type === 'told').map((e) => e.key))
  const at = events.at(-1)!.at
  let runner: Runner | null = null
  try {
    const opened = (runner = await openRunner())
    const result = await opened.test(files, stage.id, told).catch(() => opened.test(files, stage.id, told))
    return { at, type: 'tests', stageId: stage.id, result }
  } catch (error) {
    return { at, type: 'problem', message: `The hidden cases for "${stage.title}" could not run on the last code. ${messageOf(error)}` }
  } finally {
    await runner?.dispose().catch(() => {})
  }
}

// Whether the stage's hidden tests ran on the code as it was left.
export function testedLast(events: SessionEvent[], stageId: string): boolean {
  const tests = events.findLastIndex((e) => e.type === 'tests' && e.stageId === stageId)
  return tests > events.findLastIndex((e) => e.type === 'code')
}
