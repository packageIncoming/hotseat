import { existsSync, mkdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

// Windows refuses to write, rename or delete while a virus scanner, a backup or OneDrive is reading the file.
// That is over in a moment.
const HELD = new Set(['EBUSY', 'EPERM', 'EACCES'])
const isHeld = (error: unknown) => HELD.has((error as NodeJS.ErrnoException).code ?? '')
const PAUSE_MS = 100

// `work` has to be something that can be done again from the start.
export async function patiently<T>(work: () => Promise<T>, tries = 50): Promise<T> {
  for (; ; tries--) {
    try {
      return await work()
    } catch (error) {
      if (tries === 0 || !isHeld(error)) throw error
      await wait(PAUSE_MS)
    }
  }
}

// The same for what can't be waited for. Everything else in the app stands still meanwhile, so it gives up sooner.
export function patientlyNow<T>(work: () => T, tries = 10): T {
  for (; ; tries--) {
    try {
      return work()
    } catch (error) {
      if (tries <= 0 || !isHeld(error)) throw error
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, PAUSE_MS)
    }
  }
}

// With its folder if there is none yet, and in one step: whatever happens in the middle, what is there
// afterwards is the old file or all of this.
export function replaceFile(file: string, content: string | Uint8Array, mode?: number, tries?: number): void {
  // A link stays a link.
  const real = existsSync(file) ? realpathSync(file) : file
  const next = `${real}.new`
  try {
    patientlyNow(() => {
      mkdirSync(dirname(real), { recursive: true })
      // Not flushed, a power cut can leave the new name with nothing in it.
      writeFileSync(next, content, { mode, flush: true })
      renameSync(next, real)
    }, tries)
  } catch (error) {
    try {
      rmSync(next, { force: true, recursive: true })
    } catch {
      // It is held too. The next save writes over it.
    }
    throw error
  }
}

const FULL = 'The disk is full. Make some room on it.'
const REFUSED = "The system doesn't let Hotseat use it. Check who may read and change it."
const GONE = "It's gone. If it's on another drive, connect that first."
const HELP: Record<string, string> = {
  ENOSPC: FULL,
  EDQUOT: FULL,
  EACCES: REFUSED,
  EPERM: REFUSED,
  EROFS: REFUSED,
  EBUSY: 'Another program is using it. Close that, or wait a moment.',
  ENOENT: GONE,
  ENOTDIR: GONE,
  ENXIO: GONE,
  ENODEV: GONE,
  EIO: GONE,
  EISDIR: 'There is a folder with that name where a file should be.',
}

// The same for one that is named by nothing else. Only its own name, since the whole path is long.
export function unreadable(error: unknown): string {
  const { path } = error as NodeJS.ErrnoException
  return path ? `${basename(path)} can't be read. ${fileTrouble(error)}` : (error as Error).message
}

// What went wrong with a file or a folder, and what to do about it.
export function fileTrouble(error: unknown): string {
  const { code = '', message } = error as NodeJS.ErrnoException
  return HELP[code] ? `${HELP[code]} (${code})` : message
}
