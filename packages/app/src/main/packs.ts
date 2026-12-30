import { checkReferences, loadPack, loadStyles, type LoadedPack, type Pack, type Shell } from '@hotseat/core'
import { app } from 'electron'
import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJson } from './json.ts'
import { readSettings } from './settings.ts'

// The app runs from a checkout, so the packs and styles that come with it are two folders up.
const repo = () => join(app.getAppPath(), '..', '..')

export const styles = () => loadStyles(join(repo(), 'styles'))

async function packFolders(): Promise<Map<string, string>> {
  const { packsDir } = await readSettings()
  const found = new Map<string, string>()
  for (const parent of [packsDir, join(repo(), 'packs')]) {
    for (const name of await readdir(parent).catch(() => [])) {
      const folder = join(parent, name)
      if (name.startsWith('.') || found.has(name) || !(await stat(folder)).isDirectory()) continue
      found.set(name, folder)
    }
  }
  return found
}

export async function allPacks(): Promise<{ id: string; loaded: LoadedPack }[]> {
  const folders = [...(await packFolders())]
  return Promise.all(folders.map(async ([id, folder]) => ({ id, loaded: await loadPack(folder) })))
}

export async function findPack(id: string): Promise<LoadedPack> {
  const folder = (await packFolders()).get(id)
  return folder ? loadPack(folder) : { ok: false, problems: [`There is no pack called ${id} in your packs folder.`] }
}

const checkedFile = () => join(app.getPath('userData'), 'checked-packs.json')

// Slow, so a pack that passed isn't checked again until one of its files changes.
export async function checkOnce(pack: Pack, shell: Shell): Promise<string[]> {
  const passed = await readJson<string[]>(checkedFile(), [])
  if (passed.includes(pack.hash)) return []
  const problems = await checkReferences(pack, shell)
  if (problems.length === 0) await writeJson(checkedFile(), [...passed, pack.hash])
  return problems
}
