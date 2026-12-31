import {
  createModels,
  knownFrom,
  openStore,
  PassingError,
  progressFrom,
  readPatterns,
  readRecord,
  weakPointAsRequest,
  withRematch,
  type GradedSession,
  type Progress,
} from '@hotseat/core'
import { readKey } from './keys.ts'
import { allPacks } from './packs.ts'
import { readSettings } from './settings.ts'

let reading: Promise<string | null> | null = null

const store = async () => openStore((await readSettings()).sessionsDir)

async function gather(): Promise<GradedSession[]> {
  const sessions = await store()
  const types = new Map((await allPacks()).flatMap(({ id, loaded }) => (loaded.ok ? [[id, loaded.pack.meta.type] as const] : [])))
  return sessions.list().flatMap(({ id, score }) => {
    try {
      // Without a score it isn't graded, or it is a round of an onsite that is still going.
      const report = score === null ? null : sessions.report(id)
      if (!report) return []
      return { id, report, type: types.get(sessions.started(id)?.packId ?? '') ?? readRecord(sessions.folder(id))?.pack.meta.type ?? null, patterns: withRematch(sessions.patterns(id), sessions.rematch(id)) }
    } catch {
      // Another program is holding one of its files. The rest still counts.
      return []
    }
  })
}

// Reads every graded session that has no patterns yet. Gives the reason if some couldn't be read.
export function readNew(): Promise<string | null> {
  return (reading ??= readAll().finally(() => (reading = null)))
}

// One at a time and oldest first, because each reading is given the names that the ones before it settled on.
async function readAll(): Promise<string | null> {
  const failed = new Map<string, string>()
  for (;;) {
    const graded = await gather()
    const { unread, ...known } = progressFrom(graded)
    const next = graded.find(({ id }) => id === unread.find((one) => !failed.has(one)))
    if (!next) return [...failed.values()].at(-1) ?? null

    const key = await readKey('anthropic')
    if (!key) return 'The Anthropic key is missing or can no longer be read. Enter it again in Settings.'
    try {
      const models = createModels(key, (await readSettings()).models)
      const patterns = await readPatterns({ report: next.report, known: knownFrom(known), models })
      ;(await store()).savePatterns(next.id, patterns)
    } catch (error) {
      // The others would only run into the same.
      if (error instanceof PassingError) return error.message
      failed.set(next.id, error instanceof Error ? error.message : String(error))
    }
  }
}

export const progressSoFar = async (): Promise<Progress> => progressFrom(await gather())

export async function progress(): Promise<Progress & { problem: string | null }> {
  const problem = await readNew()
  return { ...(await progressSoFar()), problem }
}

export async function practise(topicName: string): Promise<string> {
  const { weak, strong } = await progressSoFar()
  const topic = [...weak, ...strong].find(({ name }) => name === topicName)
  if (!topic) throw new Error(`None of your sessions has "${topicName}" in it any more. Go back and open Progress again.`)
  return weakPointAsRequest(topic)
}
