import { patiently } from '@hotseat/core'
import { existsSync } from 'node:fs'
import { appendFile, readFile, rm, stat, truncate } from 'node:fs/promises'
import { join } from 'node:path'
import { sessionStore, storeHere } from './places.ts'

const NAME = 'recording.ogg'
// About this many seconds of it are kept when they can't be written, for when they can.
const MOST_WAITING = 120

async function fileOf(sessionId: string) {
  // The one of an interview that is going on is here, and mustn't wait for a drive.
  const here = storeHere().folder(sessionId)
  return join(existsSync(here) ? here : (await sessionStore()).folder(sessionId), NAME)
}

let last: Promise<unknown> = Promise.resolve()
let waiting: { sessionId: string; sound: Uint8Array[] } = { sessionId: '', sound: [] }

// One after the other, because the file only makes sense in order.
export function addTo(sessionId: string, sound: Uint8Array): Promise<void> {
  if (waiting.sessionId !== sessionId) waiting = { sessionId, sound: [] }
  const mine = waiting
  mine.sound.push(sound)
  const added = last.then(() => write(mine))
  last = added.catch(() => {})
  return added
}

async function write({ sessionId, sound }: typeof waiting) {
  const count = sound.length
  if (count === 0) return
  const file = await fileOf(sessionId)
  const { size } = await stat(file).catch(() => ({ size: 0 }))
  try {
    await patiently(() => appendFile(file, Buffer.concat(sound.slice(0, count))), 5)
    sound.splice(0, count)
  } catch (error) {
    // Half of it can be there.
    await truncate(file, size).catch(() => {})
    if (count > MOST_WAITING) throw error
  }
}

export const read = async (sessionId: string): Promise<Uint8Array | null> => readFile(await fileOf(sessionId)).catch(() => null)

const removeFile = (file: string) => patiently(() => rm(file, { force: true }))

export const remove = async (sessionId: string) => removeFile(await fileOf(sessionId))

async function all() {
  const sessions = await sessionStore()
  return sessions.list().map(({ id }) => join(sessions.folder(id), NAME))
}

export async function size(): Promise<number> {
  const sizes = (await all()).map((file) => stat(file).then((found) => found.size, () => 0))
  return (await Promise.all(sizes)).reduce((sum, one) => sum + one, 0)
}

export async function removeAll(): Promise<void> {
  for (const file of await all()) await removeFile(file)
}
