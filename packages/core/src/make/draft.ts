import { mkdir, mkdtemp, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { shipped } from '../shipped.ts'
import type { Made } from './types.ts'

// Everything the writer has sent, by path. What is under wrong/ is only for checking and never
// becomes part of the pack.
export type Draft = Map<string, string>

const PLACES = /^(pack\.yaml|interviewer\.md|rubric\.yaml|stages\/[^/]+|(files|tests|reference|wrong)\/.+)$/
const NAME = /^(?!\.$)[\w.@+-]([\w.@+ -]*[\w@+-])?$/
// Windows keeps these names for devices, with any ending.
const DEVICE = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i

// The paths come from a model, so only plain names in the folders a pack has are let through.
export function allowed(path: string): boolean {
  return path.length <= 150 && PLACES.test(path) && path.split('/').every((name) => NAME.test(name) && !DEVICE.test(name))
}

export async function writeDraft(draft: Draft, dir: string): Promise<void> {
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir)
  for (const [path, content] of draft) {
    if (path.startsWith('wrong/')) continue
    await mkdir(dirname(join(dir, path)), { recursive: true })
    // It costs dollars and becomes a pack in one rename, so it has to be on the disk by then.
    await writeFile(join(dir, path), content, { flush: true })
  }
}

const HIDDEN = '.making-'
const open = new Set<string>()

// Gives `work` a hidden folder to leave a finished pack in. When it returns the title, the pack gets
// its real name. When it throws, or was stopped, nothing is left.
export async function inDraftFolder(packsDir: string, signal: AbortSignal, work: (dir: string) => Promise<string>): Promise<Made> {
  let dir: string | undefined
  try {
    await mkdir(packsDir, { recursive: true })
    // Whatever nobody is working in was left by an app that was closed or crashed in the middle.
    for (const name of await readdir(packsDir)) {
      if (name.startsWith(HIDDEN) && !open.has(join(packsDir, name))) await rm(join(packsDir, name), { recursive: true, force: true })
    }
    dir = await mkdtemp(join(packsDir, HIDDEN))
    open.add(dir)
    const id = await publish(dir, packsDir, await work(dir))
    return { ok: true, dir: join(packsDir, id), id }
  } catch (error) {
    if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 5 }).catch(() => {})
    return { ok: false, reason: signal.aborted ? 'Stopped. Nothing was added.' : reason(error, packsDir) }
  } finally {
    if (dir) open.delete(dir)
  }
}

function reason(error: unknown, packsDir: string): string {
  const { code, message } = error as NodeJS.ErrnoException
  // The system's own message has the file's name in it, which can give the interview away.
  return code ? `Could not write to ${packsDir} (${code}). Check that the folder exists and has space, then try again.` : message
}

// Gives the finished draft a visible name of its own. The title is already free of spoilers.
async function publish(dir: string, packsDir: string, title: string): Promise<string> {
  const base = title.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60).replace(/^-|-$/g, '') || 'interview'
  // One with the name of an interview that comes with the app would take its place in the list.
  const names = [...(await readdir(packsDir)), ...(await readdir(shipped('packs')).catch(() => []))]
  const taken = new Set(names.map((name) => name.toLowerCase()))
  let id = base
  for (let n = 2; taken.has(id) || DEVICE.test(id); n++) id = `${base}-${n}`
  for (let tries = 5; ; tries--) {
    try {
      await rename(dir, join(packsDir, id))
      return id
    } catch (error) {
      // Windows refuses to rename a folder while the virus scanner is still reading it.
      if (tries === 0) throw error
      await wait(1000)
    }
  }
}
