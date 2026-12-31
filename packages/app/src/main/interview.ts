import {
  cardOf,
  checkShell,
  createEars,
  createModels,
  createMouth,
  createRunner,
  createSession,
  createShell,
  gradeSession,
  listModelIds,
  openStore,
  type Mouth,
  type Report,
  type Runner,
  type SessionControls,
  type SessionUpdate,
} from '@hotseat/core'
import type { Api } from '../shared/api.ts'
import { readKey } from './keys.ts'
import { checkOnce, findPack, styles } from './packs.ts'
import { readSettings } from './settings.ts'

type Active = { controls: SessionControls; close(): Promise<void> }

let active: Active | null = null
let opening = false
const grading = new Map<string, Promise<Report>>()

export const controls = () => active?.controls ?? null

const store = async () => openStore((await readSettings()).sessionsDir)

export async function openInterview(
  packId: string,
  styleId: string,
  onUpdate: (update: SessionUpdate) => void,
): Promise<Awaited<ReturnType<Api['open']>>> {
  if (active || opening) return { ok: false, problems: ['An interview is already open. End it first.'] }
  opening = true
  try {
    return await prepare(packId, styleId, onUpdate)
  } finally {
    opening = false
  }
}

// One word finds a bad key, a plan without this voice or an empty account before the clock starts.
async function tryVoice(mouth: Mouth) {
  const enough = new AbortController()
  async function* word() {
    yield 'Hello.'
  }
  for await (const _ of mouth.speak(word(), enough.signal)) enough.abort()
}

async function prepare(
  packId: string,
  styleId: string,
  onUpdate: (update: SessionUpdate) => void,
): Promise<Awaited<ReturnType<Api['open']>>> {
  const no = (...problems: string[]) => ({ ok: false as const, problems })

  const [anthropic, elevenlabs] = await Promise.all([readKey('anthropic'), readKey('elevenlabs')])
  if (!anthropic) return no('The Anthropic key is missing or can no longer be read. Enter it again in Settings.')
  if (!elevenlabs) return no('The ElevenLabs key is missing or can no longer be read. Enter it again in Settings.')

  const settings = await readSettings()
  const usable = await listModelIds(anthropic)
  const missing = [...new Set(Object.values(settings.models))].filter((id) => !usable.includes(id))
  if (missing.length > 0) return no(...missing.map((id) => `Your Anthropic key can't use ${id}. Pick another model in Settings.`))

  const mouth = createMouth(elevenlabs, settings.voiceId)
  await tryVoice(mouth)

  const loaded = await findPack(packId)
  if (!loaded.ok) return no(...loaded.problems)
  const { pack } = loaded
  const style = (await styles()).find(({ id }) => id === styleId)
  if (!style) return no(`There is no interviewer called ${styleId}.`)

  let runner: Runner | null = null
  if (pack.meta.code) {
    const shell = createShell()
    const shellProblems = await checkShell(shell)
    if (shellProblems.length > 0) return no(...shellProblems)
    const packProblems = await checkOnce(pack, shell)
    if (packProblems.length > 0) return no(...packProblems)
    runner = await createRunner(pack, shell)
  }

  const sessions = await store()
  const sessionId = sessions.create(pack.id)

  let closed: Promise<void> | undefined
  const close = () =>
    (closed ??= (async () => {
      active = null
      await runner?.dispose()
    })())

  const session = createSession({
    pack,
    style,
    runner,
    ears: createEars(elevenlabs),
    mouth,
    models: createModels(anthropic, settings.models),
    onEvent(event) {
      try {
        sessions.append(sessionId, event)
      } catch (error) {
        const message = `The interview isn't being saved. ${(error as Error).message}`
        onUpdate({ type: 'problem', message, fatal: false })
      }
    },
    onUpdate(update) {
      if (update.type === 'ended') void close()
      onUpdate(update)
    },
  })
  active = { controls: session, close }
  return { ok: true, sessionId, card: cardOf(pack) }
}

export async function startInterview() {
  if (!active) throw new Error('There is no interview to start.')
  const { controls, close } = active
  try {
    await controls.start()
  } catch (error) {
    await close()
    throw error
  }
}

// For when the window goes away. What was said and written is already on disk.
export async function abandonInterview() {
  const leaving = active
  if (!leaving) return
  leaving.controls.end()
  await leaving.close()
}

export function reportFor(sessionId: string): Promise<Report> {
  let report = grading.get(sessionId)
  if (!report) {
    report = grade(sessionId).finally(() => grading.delete(sessionId))
    grading.set(sessionId, report)
  }
  return report
}

async function grade(sessionId: string): Promise<Report> {
  const sessions = await store()
  const done = sessions.report(sessionId)
  if (done) return done

  const events = sessions.events(sessionId)
  const started = events.find((event) => event.type === 'started')
  if (!started) throw new Error('This session has nothing in it to grade.')
  const loaded = await findPack(started.packId)
  if (!loaded.ok) throw new Error(`This session can't be graded without its pack. ${loaded.problems.join(' ')}`)
  if (loaded.pack.hash !== started.packHash) {
    throw new Error("The pack has changed since this interview, so it can't be graded fairly. Put the old version back to grade it.")
  }
  const style = (await styles()).find(({ id }) => id === started.styleId)
  if (!style) throw new Error(`This session can't be graded, because the interviewer ${started.styleId} is gone.`)
  const key = await readKey('anthropic')
  if (!key) throw new Error('The Anthropic key is missing or can no longer be read. Enter it again in Settings.')

  const models = createModels(key, (await readSettings()).models)
  const report = await gradeSession({ pack: loaded.pack, style, events, models })
  sessions.saveReport(sessionId, report)
  return report
}

export const pastSessions = async () => (await store()).list()

export const sessionFolder = async (sessionId: string) => (await store()).folder(sessionId)
