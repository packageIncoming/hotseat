import { appendFile, readdir, readFile, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { sessionFolder } from './interview.ts'
import { readSettings } from './settings.ts'

const NAME = 'recording.ogg'

const fileOf = async (sessionId: string) => join(await sessionFolder(sessionId), NAME)

let last: Promise<unknown> = Promise.resolve()

// One after the other, because the file only makes sense in order.
export function addTo(sessionId: string, sound: Uint8Array): Promise<void> {
  const added = last.then(async () => appendFile(await fileOf(sessionId), sound))
  last = added.catch(() => {})
  return added
}

export const read = async (sessionId: string): Promise<Uint8Array | null> => readFile(await fileOf(sessionId)).catch(() => null)

export const remove = async (sessionId: string) => rm(await fileOf(sessionId), { force: true })

async function all() {
  const { sessionsDir } = await readSettings()
  const sessions = await readdir(sessionsDir).catch(() => [])
  return sessions.map((id) => join(sessionsDir, id, NAME))
}

export async function size(): Promise<number> {
  const sizes = (await all()).map((file) => stat(file).then((found) => found.size, () => 0))
  return (await Promise.all(sizes)).reduce((sum, one) => sum + one, 0)
}

export async function removeAll(): Promise<void> {
  for (const file of await all()) await rm(file, { force: true })
}
