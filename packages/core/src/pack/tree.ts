import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const JUNK = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini'])

// Every file under a folder, by path with forward slashes, in a fixed order. A folder that
// doesn't exist has no files.
export async function readTree(dir: string, prefix = ''): Promise<Map<string, Buffer>> {
  const files = new Map<string, Buffer>()
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  entries.sort((a, b) => (a.name < b.name ? -1 : 1))
  for (const entry of entries) {
    const path = prefix + entry.name
    if (JUNK.has(entry.name)) continue
    if (entry.isDirectory()) {
      for (const [below, content] of await readTree(join(dir, entry.name), `${path}/`)) files.set(below, content)
    } else if (!entry.isFile()) {
      throw new Error(`${path} is a link. A pack may only have ordinary files.`)
    } else {
      files.set(path, await readFile(join(dir, entry.name)))
    }
  }
  return files
}
