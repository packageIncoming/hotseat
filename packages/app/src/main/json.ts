import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export async function readJson<T>(file: string, missing: T): Promise<T> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT' || error instanceof SyntaxError) return missing
    throw error
  }
}

let line: Promise<unknown> = Promise.resolve()

// One after the other. Two at once would write the same new file, and what is left can't be read, which
// counts as no settings and no keys at all.
export function writeJson(file: string, value: unknown): Promise<void> {
  const mine = line.then(() => write(file, value))
  line = mine.catch(() => {})
  return mine
}

async function write(file: string, value: unknown) {
  await mkdir(dirname(file), { recursive: true })
  await writeFile(`${file}.new`, JSON.stringify(value, null, 2), { mode: 0o600 })
  await rename(`${file}.new`, file)
}
