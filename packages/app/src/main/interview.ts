import {
  checkShell,
  createEars,
  createModels,
  createMouth,
  createRunner,
  createSession,
  createShell,
  fileTrouble,
  gradeSession,
  hearRest,
  hearWhole,
  keepPack,
  keepPaid,
  keptPack,
  listModelIds,
  nameFrom,
  PassingError,
  readRecord,
  surpriseOrder,
  testMissed,
  tryVoice,
  type Found,
  type Pack,
  type Report,
  type Runner,
  type SessionControls,
  type SessionUpdate,
  type Store,
  type Target,
} from '@hotseat/core'
import { access, constants } from 'node:fs/promises'
import { join } from 'node:path'
import type { Api, PastSession } from '../shared/api.ts'
import { letSleep, stayAwake } from './awake.ts'
import type { Unfinished } from './closing.ts'
import { readKey } from './keys.ts'
import { judgeFor } from './leetcode.ts'
import { allowed, allPacks, checkOnce, failedBefore, findPack } from './packs.ts'
import { allPersonas, findPersona } from './personas.ts'
import { readNew } from './progress.ts'
import { goOver, pickFor } from './rematch.ts'
import { HERE, putSessionAway, sessionStore as store, storeHere, whyNotSaved } from './places.ts'
import { readSettings } from './settings.ts'

const AGAIN_MS = 1000
const SAY_AFTER_MS = 4000

type Active = { controls: SessionControls; started: boolean; close(): Promise<void> }

let active: Active | null = null
let opening: { cancelled: boolean; done: Promise<void> } | null = null
const grading = new Map<string, Promise<Report>>()

export const controls = () => active?.controls ?? null

// What was being got ready is still finished, out of sight, and then put away.
export async function cancelOpening() {
  if (opening) opening.cancelled = true
  // It can have got ready in that very moment, and then nobody would ever start or end it.
  else if (active && !active.started) await active.close()
}

export async function openInterview(
  // Finds the pack and gets it ready.
  choose: () => Promise<Room | Problems>,
  // Null for a surprise.
  personaId: string | null,
  rematch: boolean,
  onUpdate: (update: SessionUpdate) => void,
): Promise<Awaited<ReturnType<Api['open']>>> {
  if (opening?.cancelled) await opening.done
  if (active || opening) return { ok: false, problems: ['An interview is already open. End it first.'] }
  const { promise: done, resolve } = Promise.withResolvers<void>()
  const mine = (opening = { cancelled: false, done })
  try {
    // Once it is called off, nothing more is asked or run.
    const opened = await prepare(async () => (mine.cancelled ? [] : choose()), personaId, rematch, onUpdate)
    if (!mine.cancelled) return opened
    if (opened.ok) await active!.close()
    return { ok: false, problems: [] }
  } finally {
    opening = null
    resolve()
  }
}

// `keep` is for one that isn't in the packs folder. It gets the session's folder once the interview starts.
export type Room = { pack: Pack; runner: Runner | null; keep?(folder: string): void }
export type Problems = string[]

const SAID_NO = "You said no to running this interview's code. Pick another one, or start again to be asked again."

export async function whatsWrong(pack: Pack): Promise<Problems> {
  if (!pack.meta.code) return []
  if ((await allowed([pack])).length === 0) return [SAID_NO]
  const shell = createShell()
  const missing = await checkShell(shell, pack.meta)
  return missing.length > 0 ? missing : checkOnce(pack, shell)
}

export async function setUp(pack: Pack): Promise<Room | Problems> {
  const problems = await whatsWrong(pack)
  if (problems.length > 0) return problems
  return { pack, runner: pack.meta.code ? await createRunner(pack, createShell()) : null }
}

export async function pickedPack(id: string): Promise<Room | Problems> {
  const loaded = await findPack(id)
  if (!loaded.ok) return loaded.problems
  return (await allowed([loaded.pack], () => true)).length > 0 ? setUp(loaded.pack) : []
}

// The ones to draw from, in the order to try them.
export async function surprises(fits: (pack: Pack) => boolean): Promise<Pack[]> {
  const failed = await failedBefore()
  const usable = (await allPacks()).flatMap(({ loaded }) => (loaded.ok && fits(loaded.pack) && !failed.has(loaded.pack.hash) ? loaded.pack : []))
  const packs = new Map((await allowed(usable)).map((pack) => [pack.id, pack]))
  return surpriseOrder([...packs.keys()], (await hadBefore()).map(({ packId }) => packId)).map((id) => packs.get(id)!)
}

// One that doesn't work is passed over without a word, since what is wrong with it would name it.
export async function surprisePack(among?: string[]): Promise<Room | Problems> {
  for (const pack of await surprises(({ id }) => among?.includes(id) ?? true)) {
    const room = await setUp(pack).catch(() => [])
    if (!Array.isArray(room)) return room
  }
  return ["None of your interviews can be used right now. Pick one yourself to see what's wrong with it."]
}

async function surprisePersona() {
  const usable = (await allPersonas()).filter(({ problems }) => problems.length === 0)
  const lastTime = (await hadBefore()).slice(0, 1).map(({ personaId }) => personaId)
  const [id] = surpriseOrder(usable.map(({ persona }) => persona.id), lastTime)
  return usable.find(({ persona }) => persona.id === id)
}

// How each session began, newest first.
export async function hadBefore() {
  const sessions = await store()
  return sessions.list().flatMap(({ id }) => sessions.started(id) ?? [])
}

async function prepare(
  choose: () => Promise<Room | Problems>,
  personaId: string | null,
  rematch: boolean,
  onUpdate: (update: SessionUpdate) => void,
): Promise<Awaited<ReturnType<Api['open']>>> {
  const no = (...problems: string[]) => ({ ok: false as const, problems })

  const [anthropic, elevenlabs] = await Promise.all([readKey('anthropic'), readKey('elevenlabs')])
  if (!anthropic) return no('The Anthropic key is missing or can no longer be read. Enter it again in Settings.')
  if (!elevenlabs) return no('The ElevenLabs key is missing or can no longer be read. Enter it again in Settings.')

  const settings = await readSettings()
  const notSaved = await whyNotSaved(HERE.sessions())
  if (notSaved) return no(notSaved)
  const usable = await listModelIds(anthropic)
  // The writer only makes packs.
  const { background, speaker, grader } = settings.models
  const missing = [...new Set([background, speaker, grader])].filter((id) => !usable.includes(id))
  if (missing.length > 0) return no(...missing.map((id) => `Your Anthropic key can't use ${id}. Pick another model in Settings.`))

  const mouth = createMouth(elevenlabs, settings.voiceId)
  await tryVoice(mouth)

  const interviewer = await (personaId === null ? surprisePersona() : findPersona(personaId))
  if (!interviewer) return no(personaId === null ? 'None of your interviewers can be used right now.' : 'That interviewer is gone. Pick another one.')
  if (interviewer.problems.length > 0) return no(...interviewer.problems)
  const { persona } = interviewer

  const room = await choose()
  if (Array.isArray(room)) return no(...room)
  const { pack, runner, keep } = room
  if (pack.meta.assistant && !usable.includes(settings.models.assistant)) {
    await runner?.dispose()
    return no(`Your Anthropic key can't use ${settings.models.assistant}, which is the assistant in this interview. Pick another model in Settings.`)
  }
  const models = createModels(anthropic, settings.models)

  let targets: Target[] | undefined
  try {
    if (rematch) targets = await pickFor(pack, models)
  } catch (error) {
    await runner?.dispose()
    throw error
  }

  const sessionId = (await store()).create()
  const sessions = storeHere()

  // What a session needs besides its events, once its folder is there.
  let begin: (() => void) | null = () => {
    const folder = sessions.folder(sessionId)
    keep?.(folder)
    // Graded later, it has to be against this one, and an update or a change by hand can have replaced it.
    keepPack(folder, pack)
    if (targets) sessions.saveRematch(sessionId, { targets, found: null })
  }

  // Tried again until it works. Most of the time that is before anybody has to know.
  let failingSince: number | null = null
  let again: NodeJS.Timeout | undefined
  function save(write: () => void) {
    clearTimeout(again)
    try {
      write()
      begin?.()
      begin = null
      failingSince = null
    } catch (error) {
      again = setTimeout(() => save(() => sessions.flush(sessionId)), AGAIN_MS)
      failingSince ??= performance.now()
      if (performance.now() - failingSince < SAY_AFTER_MS) return
      const message = `The interview isn't being saved right now. ${fileTrouble(error)} Nothing is lost while Hotseat stays open.`
      onUpdate({ type: 'problem', message, fatal: false })
    }
  }

  let closed: Promise<void> | undefined
  const close = () =>
    (closed ??= (async () => {
      active = null
      letSleep()
      await runner?.dispose()
    })())

  const session = createSession({
    pack,
    persona,
    runner,
    ears: createEars(elevenlabs),
    mouth,
    models,
    targets,
    // First, since a session without its first line is lost, whatever else goes wrong.
    onEvent: (event) => save(() => sessions.append(sessionId, event)),
    onUpdate(update) {
      if (update.type === 'ended') void close()
      onUpdate(update)
    },
    onUnheard(sound) {
      try {
        sessions.saveUnheard(sessionId, sound)
      } catch (error) {
        onUpdate({ type: 'problem', message: `What the interviewer couldn't hear isn't being saved. ${fileTrouble(error)}`, fatal: false })
      }
    },
  })
  active = { controls: session, started: false, close }
  const { type, statement, assistant = false } = pack.meta
  const card = { type, statement, assistant, own: Boolean(pack.own), persona: personaId === null ? null : { id: persona.id, name: persona.name } }
  return { ok: true, sessionId, card }
}

export async function startInterview() {
  if (!active) throw new Error('There is no interview to start.')
  active.started = true
  const { controls, close } = active
  stayAwake('told otherwise')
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
  leaving.controls.leave()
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

export const unfinished = (): Unfinished[] =>
  grading.size > 0
    ? [
        {
          message: 'A report is still being written.',
          detail: 'It takes a minute or two. The interview is saved, so you can also close Hotseat and have it graded later, under Past sessions. A part of it is then charged again.',
          stop: 'Close anyway',
        },
      ]
    : []

// Sessions whose last words ElevenLabs refused to listen to after the end. They have been told.
const unheard = new Set<string>()

async function hearLastWords(sessions: Store, sessionId: string, pack: Pack) {
  try {
    const hear = async (pcm: Uint8Array) => {
      const key = await readKey('elevenlabs')
      if (!key) throw new Error('The ElevenLabs key is missing or can no longer be read. Enter it again in Settings.')
      return (await hearWhole(key, pcm, { keyTerms: pack.meta.key_terms })).lines
    }
    await hearRest(sessions, sessionId, hear, unheard.has(sessionId))
  } catch (error) {
    if (!((error as Error).cause instanceof PassingError)) unheard.add(sessionId)
    throw error
  }
}

// What a session is graded from.
async function whatHappened(sessionId: string) {
  const sessions = await store()
  const started = sessions.started(sessionId)
  if (!started) {
    const why = await access(join(sessions.folder(sessionId), 'events.jsonl'), constants.R_OK).then(() => 'Its beginning is damaged. What is left is in its folder.', fileTrouble)
    throw new Error(`The record of this interview can't be read, so it can't be graded. ${why}`)
  }
  const events = sessions.events(sessionId)
  const record = readRecord(sessions.folder(sessionId))
  const kept = record ? null : await keptPack(sessions.folder(sessionId))
  const loaded = record ? { ok: true as const, pack: record.pack } : kept?.ok && kept.pack.hash === started.packHash ? kept : await findPack(started.packId)
  // It stays unnamed until the report, but there has to be a way to find out which one to put right.
  const which = "The first line of events.jsonl in this session's folder says which pack it was."
  if (!loaded.ok) throw new Error(`This session can't be graded, because its pack is gone or can't be used any more. ${which}`)
  if (loaded.pack.hash !== started.packHash) {
    throw new Error(`The pack has changed since this interview, so it can't be graded fairly. Put the old version back to grade it. ${which}`)
  }
  return { sessions, events, started, record, pack: loaded.pack }
}

// Sessions whose report was held back once for a new LeetCode session.
const waitedFor = new Set<string>()

async function grade(sessionId: string): Promise<Report> {
  const done = (await store()).report(sessionId)
  if (done) return done

  const { pack, sessions, started, record } = await whatHappened(sessionId)
  await hearLastWords(sessions, sessionId, pack)
  const events = sessions.events(sessionId)
  const key = await readKey('anthropic')
  if (!key) throw new Error('The Anthropic key is missing or can no longer be read. Enter it again in Settings.')

  let ranOut = false
  const late = await testMissed(pack, events, async () => {
    if (record) return judgeFor(record, () => (ranOut = true))
    // Somebody else's session can be in the folder too, with its interview in it.
    if ((await allowed([pack])).length === 0) throw new Error("You said no to running this interview's code.")
    return createRunner(pack, createShell())
  })
  // Only once. Without a new session there would never be a report.
  if (ranOut && !waitedFor.has(sessionId)) {
    waitedFor.add(sessionId)
    throw new Error('LeetCode still has to check your code, and your session there has run out. Paste a new one, then try again. If you try again without one, the report goes by what happened in the interview.')
  }
  for (const event of late) {
    try {
      sessions.append(sessionId, event)
    } catch {
      // It counts all the same. Saving the report says so if there is still no room.
    }
    events.push(event)
  }

  const choice = (await readSettings()).models
  const { models } = keepPaid(createModels(key, choice), choice, sessions.paid(sessionId), (paid) => sessions.savePaid(sessionId, paid))
  const personaName = (await findPersona(started.personaId))?.persona.name ?? nameFrom(started.personaId)
  const report = await gradeSession({ pack, personaName, events, models })
  try {
    sessions.saveReport(sessionId, report)
  } catch (error) {
    throw new Error(`The report is done, but it couldn't be saved. ${fileTrouble(error)} Then try again, and leave Hotseat open until it worked.`)
  }
  // The report stands without it, and the page asks again if it failed.
  await goOver(sessions, sessionId, async () => ({ pack, events })).catch(() => {})
  // Not waited for. It gets the progress page ready, which tries again if this fails. It goes through every
  // session there is, so not while somebody sits in the next round.
  void (active ? Promise.resolve() : readNew().catch(() => {})).then(() => putSessionAway(sessionId))
  return report
}

// What the interviewer was after and how it went. Null when they weren't after anything, and until
// there is a report, since nobody may find out before.
export async function rematchOf(sessionId: string): Promise<Found[] | null> {
  return goOver(await store(), sessionId, () => whatHappened(sessionId))
}

export async function pastSessions(): Promise<PastSession[]> {
  const types = new Map((await allPacks()).flatMap(({ id, loaded }) => (loaded.ok ? [[id, loaded.pack.meta.type]] : [])))
  const sessions = await store()
  return sessions.list().map((session) => ({
    ...session,
    type: types.get(sessions.started(session.id)?.packId ?? '') ?? readRecord(sessions.folder(session.id))?.pack.meta.type ?? null,
    grading: grading.has(session.id),
  }))
}

export const sessionFolder = async (sessionId: string) => (await store()).folder(sessionId)
