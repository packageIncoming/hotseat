import { fileTrouble, replaceFile } from '@hotseat/core'
import { readFile, rename } from 'node:fs/promises'

// What was put aside, for the window to say once.
export const damage: string[] = []

// The file as it was stays next to it, under a name of its own.
export async function putAside(file: string, lost: string, how = rename) {
  const aside = file.replace(/\.json$/, `-damaged-${Date.now()}.json`)
  // Whoever else read it at the same moment has done it already.
  if (await how(file, aside).then(() => true, () => false)) damage.push(`${lost} The file as it was is kept as ${aside}.`)
}

// Damaged counts as missing, and so does anything that isn't the kind of thing that `missing` is. With
// `lost`, which says what is gone with it, it is put aside.
export async function readJson<T extends object | null>(file: string, missing: T, lost?: string): Promise<T> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return missing
    throw new Error(`${file} can't be read. ${fileTrouble(error)}`)
  }
  try {
    const found = JSON.parse(text)
    if (found && typeof found === 'object' && Array.isArray(found) === Array.isArray(missing)) return found
  } catch {}
  if (lost) await putAside(file, lost)
  return missing
}

export const writeJson = async (file: string, value: unknown) => replaceFile(file, JSON.stringify(value, null, 2), 0o600)
