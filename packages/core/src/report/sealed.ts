import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { replaceFile } from '../files.ts'
import { packFrom, type LoadedPack } from '../pack/load.ts'
import type { Pack } from '../pack/schema.ts'

// What a session is graded from later has the answers in it. Packed and under a name that nothing opens, so
// that nobody who looks into the folder reads them by accident.
export const seal = (file: string, value: unknown) => replaceFile(file, gzipSync(JSON.stringify(value)))

export function unseal(file: string): any {
  try {
    return JSON.parse(gunzipSync(readFileSync(file)).toString())
  } catch {
    return null
  }
}

const NAME = 'interview.bin'

export function keepPack(folder: string, { id, tree }: Pack): void {
  if (tree) seal(join(folder, NAME), { id, files: [...tree].map(([path, bytes]) => [path, bytes.toString('base64')]) })
}

export async function keptPack(folder: string): Promise<LoadedPack | null> {
  const kept = unseal(join(folder, NAME))
  return kept && packFrom(new Map(kept.files.map(([path, text]: [string, string]) => [path, Buffer.from(text, 'base64')])), kept.id)
}
