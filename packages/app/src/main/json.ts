import { fileTrouble, replaceFile } from '@hotseat/core'
import { mkdir, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'

// Damaged counts as missing, and so does anything that isn't the kind of thing that `missing` is.
export async function readJson<T extends object | null>(file: string, missing: T): Promise<T> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return missing
    throw new Error(`${file} can't be read. ${fileTrouble(error)}`)
  }
  try {
    const found = JSON.parse(text)
    return found && typeof found === 'object' && Array.isArray(found) === Array.isArray(missing) ? found : missing
  } catch {
    return missing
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
  replaceFile(file, JSON.stringify(value, null, 2), 0o600)
}
