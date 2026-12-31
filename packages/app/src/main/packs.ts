import { cardOf, checkReferences, fileTrouble, loadPack, openStore, shipped, type LoadedPack, type Pack, type Shell } from '@hotseat/core'
import { app, BrowserWindow, dialog } from 'electron'
import { existsSync } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { PackEntry } from '../shared/api.ts'
import { readJson, writeJson } from './json.ts'
import { readSettings } from './settings.ts'

async function packFolders(): Promise<Map<string, string>> {
  const { packsDir } = await readSettings()
  const found = new Map<string, string>()
  for (const parent of [packsDir, shipped('packs')]) {
    for (const name of await readdir(parent).catch(() => [])) {
      const folder = join(parent, name)
      if (name.startsWith('.') || found.has(name)) continue
      // One link that leads nowhere must not empty the whole list.
      if (!(await stat(folder).catch(() => null))?.isDirectory()) continue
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

export async function packEntries(): Promise<PackEntry[]> {
  const { sessionsDir, packsDir } = await readSettings()
  const sessions = openStore(sessionsDir)
  const scores = new Map<string, number | null>()
  // Newest first, so the last score is the one that is there already.
  try {
    for (const { id, graded, old, score } of sessions.list()) {
      const packId = graded ? sessions.started(id)?.packId : undefined
      if (packId && !scores.has(packId)) scores.set(packId, old ? null : score)
    }
  } catch {
    // The list of past sessions says that their folder can't be opened. The interviews are still there.
  }
  const asked = await readJson<Record<string, string>>(askedFile(), {})
  const unopened = await readdir(packsDir).then(() => [], (error) => [`This folder can't be opened. ${fileTrouble(error)}`])
  const entries = (await allPacks()).map(({ id, loaded }): PackEntry => {
    if (!loaded.ok) return { card: null, id, problems: loaded.problems }
    const lastScore = scores.get(id) ?? null
    const title = scores.has(id) ? loaded.pack.meta.title : null
    return { card: { ...cardOf(loaded.pack), title, lastScore, about: asked[id] ?? null }, problems: [] }
  })
  return unopened.length > 0 ? [...entries, { card: null, id: packsDir, problems: unopened }] : entries
}

// What people asked for, by the pack that was made from it.
const askedFile = () => join(app.getPath('userData'), 'asked-for.json')

const MOST_ASKED = 100

export async function rememberAsked(packId: string, about: string) {
  const text = about.trim().replace(/\s+/g, ' ')
  const start = text.length > MOST_ASKED ? `${text.slice(0, MOST_ASKED).replace(/\S*$/, '').trim()}...` : text
  await writeJson(askedFile(), { ...(await readJson<Record<string, string>>(askedFile(), {})), [packId]: start })
}

const checkedFile = () => join(app.getPath('userData'), 'checked-packs.json')
const failedFile = () => join(app.getPath('userData'), 'failed-packs.json')

// Slow, so a pack that passed isn't checked again until one of its files changes.
export async function checkOnce(pack: Pack, shell: Shell): Promise<string[]> {
  const passed = await readJson<string[]>(checkedFile(), [])
  if (passed.includes(pack.hash)) return []
  const problems = await checkReferences(pack, shell)
  if (problems.length === 0) await writeJson(checkedFile(), [...passed, pack.hash])
  else await writeJson(failedFile(), [...(await failedBefore()), pack.hash])
  return problems
}

// By hash. A surprise doesn't try these again. Picking one does, since it can have been the computer's fault.
export async function failedBefore(): Promise<Set<string>> {
  const passed = await readJson<string[]>(checkedFile(), [])
  return new Set((await readJson<string[]>(failedFile(), [])).filter((hash) => !passed.includes(hash)))
}

const mayRunFile = () => join(app.getPath('userData'), 'may-run.json')

// The ones whose code may run here. Any code in one that comes from somewhere else could do anything, so the
// person is asked first, about all of them at once, since that is before a surprise is drawn. The answer is
// kept by hash: one that changed is asked about again. After a no, only those in `again` are.
export async function allowed(packs: Pack[], again: (pack: Pack) => boolean = () => false): Promise<Pack[]> {
  const [answers, passed] = await Promise.all([readJson<Record<string, boolean>>(mayRunFile(), {}), readJson<string[]>(checkedFile(), [])])
  // One that passed has run here before.
  const ours = ({ meta, dir, hash }: Pack) => !meta.code || dirname(dir) === shipped('packs') || passed.includes(hash)
  const open = packs.filter((pack) => !ours(pack) && !answers[pack.hash] && (answers[pack.hash] === undefined || again(pack)))
  if (open.length > 0) {
    const yes = await askToRun(open.length, packs.length === 1)
    for (const { hash } of open) answers[hash] = yes
    // It counts all the same. Next time they are asked again.
    await answerFor(open, yes).catch(() => {})
  }
  return packs.filter((pack) => ours(pack) || answers[pack.hash])
}

export async function answerFor(packs: Pack[], yes: boolean) {
  const answers = packs.map(({ hash }) => [hash, yes])
  await writeJson(mayRunFile(), { ...(await readJson<Record<string, boolean>>(mayRunFile(), {})), ...Object.fromEntries(answers) })
}

async function askToRun(count: number, alone: boolean): Promise<boolean> {
  const window = BrowserWindow.getAllWindows()[0]
  if (!window) return false
  const one = count === 1
  const { response } = await dialog.showMessageBox(window, {
    type: 'warning',
    title: 'Hotseat',
    message: `${alone ? 'This interview' : `${one ? 'One' : count} of these interviews`} didn't come with Hotseat and ${one ? "wasn't" : "weren't"} made on this computer.`,
    detail: `${one ? 'It runs its' : 'They run their'} own code here, which can do anything that you can. Only ${alone ? 'start' : 'use'} ${one ? 'it' : 'them'} if you trust where you got ${one ? 'it' : 'them'}.`,
    buttons: alone ? ["Don't start it", 'Start it'] : [`Leave ${one ? 'it' : 'them'} out`, `Use ${one ? 'it' : 'them'}`],
    defaultId: 0,
    cancelId: 0,
  })
  return response === 1
}

// Whoever used Hotseat before it asked put what is in their folder there themselves.
export async function trustWhatIsThere(usedBefore: boolean) {
  if (existsSync(mayRunFile())) return
  await answerFor(usedBefore ? (await allPacks()).flatMap(({ loaded }) => (loaded.ok ? loaded.pack : [])) : [], true)
}
