import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

// The files in one of its folders, by their path from there.
export const inside = (tree: ReadonlyMap<string, Buffer> = new Map(), folder: string) =>
  new Map([...tree].filter(([path]) => path.startsWith(`${folder}/`)).map(([path, bytes]) => [path.slice(folder.length + 1), bytes]))

const JUNK = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini'])

// All of it is in memory at once, and the folder can be somebody's whole Documents.
const MOST_ENTRIES = 5000
const MOST_BYTES = 50 * 1024 * 1024

// Every file under a folder, by path with forward slashes, in a fixed order. A folder that
// doesn't exist has no files.
export async function readTree(top: string, wants: (path: string) => boolean = () => true): Promise<Map<string, Buffer>> {
  const files = new Map<string, Buffer>()
  let entriesLeft = MOST_ENTRIES
  let bytesLeft = MOST_BYTES
  async function read(folder: string): Promise<void> {
    const entries = await readdir(join(top, folder), { withFileTypes: true }).catch(() => [])
    entries.sort((a, b) => (a.name < b.name ? -1 : 1))
    for (const entry of entries) {
      const path = folder + entry.name
      if (JUNK.has(entry.name) || !wants(path)) continue
      if (entry.isFile()) bytesLeft -= (await stat(join(top, path))).size
      if (--entriesLeft < 0 || bytesLeft < 0) throw new Error("There is far more in that folder than an interview can have. Take out what isn't part of it.")
      if (entry.isDirectory()) await read(`${path}/`)
      else if (!entry.isFile()) throw new Error(`${path} is a link. A pack may only have ordinary files.`)
      else files.set(path, await readFile(join(top, path)))
    }
  }
  await read('')
  return files
}
