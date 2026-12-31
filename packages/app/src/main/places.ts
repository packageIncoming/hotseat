import { fileTrouble, openStore, patiently, type Store } from '@hotseat/core'
import { app } from 'electron'
import { cp, mkdir, mkdtemp, readdir, realpath, rename, rm, rmdir, stat, statfs } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { readSettings } from './settings.ts'

// Interviews are held and made in the first two, on the computer's own disk, whatever is chosen in Settings. A
// network drive can be slow or gone in the middle, and OneDrive can hold a file. What is finished goes to
// the chosen folder, or stays here when that isn't there. Both are always looked through.
export const HERE = {
  sessions: () => join(app.getPath('home'), 'Hotseat', 'sessions'),
  packs: () => join(app.getPath('home'), 'Hotseat', 'packs'),
  personas: () => join(app.getPath('home'), 'Hotseat', 'personas'),
}

const PATIENCE_MS = 2000
const NO_ANSWER = "It doesn't answer. If it's on another drive, check that the drive is connected."
const asked = new Map<string, { answer: Promise<true>; until: number }>()

// Whether a folder says anything at all, if only that it isn't there. A drive that is gone can leave a
// question open for minutes, and four open ones are enough to stop everything else, so there is only ever one.
export function answers(folder: string): Promise<boolean> {
  let question = asked.get(folder)
  if (!question) {
    const answer = stat(folder).then(() => true as const, () => true as const).finally(() => asked.delete(folder))
    question = { answer, until: performance.now() + PATIENCE_MS }
    asked.set(folder, question)
  }
  return Promise.race([question.answer, wait(Math.max(0, question.until - performance.now()), false)])
}

// The one interviews are held in, for whoever can't wait for a drive.
export const storeHere = () => openStore(HERE.sessions())

export async function sessionStore(): Promise<Store> {
  const { sessionsDir } = await readSettings()
  return sessionsDir !== HERE.sessions() && (await answers(sessionsDir)) ? openStore(HERE.sessions(), sessionsDir) : storeHere()
}

// Never one that somebody chose. When that is missing its drive is too, and a new one in its place would
// hide what is on the drive. The first page says so.
export async function makeFolders() {
  for (const folder of Object.values(HERE)) await patiently(() => mkdir(folder(), { recursive: true }), 10).catch(() => {})
}

const ROOM = 50 * 1024 * 1024

// Tried for real, since a folder can be there and take no files.
async function whyNoFiles(folder: string): Promise<string | null> {
  if (!(await answers(folder))) return NO_ANSWER
  try {
    await rmdir(await patiently(() => mkdtemp(join(folder, '.try-')), 10))
    const { blocks, bavail, bsize } = await statfs(folder)
    return blocks > 0 && bavail * bsize < ROOM ? 'There is almost no room left on the disk. An hour takes up to 20 MB.' : null
  } catch (error) {
    return fileTrouble(error)
  }
}

export async function cantWrite(folder: string): Promise<string | null> {
  const why = await whyNoFiles(folder)
  return why && `Nothing can be saved in ${folder}. ${why}`
}

// Why an interview couldn't be saved, before anything is spent on it.
export async function whyNotSaved(folder: string): Promise<string | null> {
  await mkdir(folder, { recursive: true }).catch(() => {})
  const why = await whyNoFiles(folder)
  return why && `The interview couldn't be saved in ${folder}. ${why}`
}

const LEFT = /^\.(moving|moved)-/
let line: Promise<unknown> = Promise.resolve()

// Moves a folder from here to the chosen one, one after the other. Gives its name there, or null when it stays.
export function putAway(from: string, chosen: string, nameFor: (name: string, taken: string[]) => string | null): Promise<string | null> {
  const moved = line.then(() => move(from, chosen, nameFor)).catch(() => null)
  line = moved
  return moved
}

async function move(from: string, chosen: string, nameFor: (name: string, taken: string[]) => string | null) {
  const [here, id] = [dirname(from), basename(from)]
  if (!(await answers(chosen))) return null
  if ((await realpath(chosen)) === (await realpath(here))) return null
  // Left by an app that was closed in the middle.
  for (const parent of [here, chosen]) for (const name of await readdir(parent)) if (LEFT.test(name)) await rm(join(parent, name), { recursive: true, force: true })
  const name = nameFor(id, await readdir(chosen))
  if (!name) return null
  const going = join(chosen, `.moving-${id}`)
  // Something can still be saved in it meanwhile.
  for (let seen = '', now; (now = await lookOf(from)) !== seen; seen = now) await patiently(() => cp(from, going, { recursive: true }))
  await patiently(() => rename(going, join(chosen, name)))
  // Out of sight in one step, since half a folder would be looked at before the whole one there.
  const gone = join(here, `.moved-${id}`)
  await patiently(() => rename(from, gone))
  await patiently(() => rm(gone, { recursive: true, force: true })).catch(() => {})
  return name
}

async function lookOf(folder: string): Promise<string> {
  const names = await readdir(folder)
  return JSON.stringify(await Promise.all(names.map(async (name) => [name, (await stat(join(folder, name))).mtimeMs])))
}

// Once there is nothing left to do with it.
export async function putSessionAway(id: string): Promise<void> {
  await putAway(join(HERE.sessions(), id), (await readSettings()).sessionsDir, (name, taken) => (taken.includes(name) ? null : name))
}

// A line for each folder from Settings that can't be used now.
export async function troubles(): Promise<string[]> {
  const { sessionsDir, packsDir, personasDir } = await readSettings()
  const places = [
    { folder: sessionsDir, what: 'sessions', meanwhile: ` Until it's back, interviews are kept in ${HERE.sessions()}.` },
    { folder: packsDir, what: 'interviews', meanwhile: '' },
    { folder: personasDir, what: 'interviewers', meanwhile: '' },
  ]
  const found = await Promise.all(
    places.map(async ({ folder, what, meanwhile }) => {
      const why = (await answers(folder)) ? await readdir(folder).then(() => null, fileTrouble) : NO_ANSWER
      return why && `Your folder for ${what} can't be opened: ${folder}. ${why}${folder === HERE.sessions() ? '' : meanwhile}`
    }),
  )
  return found.filter((one) => one !== null)
}
