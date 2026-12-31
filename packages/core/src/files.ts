import { existsSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'

const HELD = new Set(['EBUSY', 'EPERM', 'EACCES'])

// In one step: whatever happens in the middle, what is there afterwards is the old file or all of this.
export function replaceFile(file: string, text: string, mode?: number): void {
  // A link stays a link.
  const real = existsSync(file) ? realpathSync(file) : file
  const next = `${real}.new`
  try {
    // Not flushed, a power cut can leave the new name with nothing in it.
    writeFileSync(next, text, { mode, flush: true })
    for (let tries = 10; ; tries--) {
      try {
        return renameSync(next, real)
      } catch (error) {
        // Windows refuses while a virus scanner or a backup is still reading one of the two.
        if (tries === 0 || !HELD.has((error as NodeJS.ErrnoException).code ?? '')) throw error
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100)
      }
    }
  } catch (error) {
    rmSync(next, { force: true, recursive: true })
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

// What went wrong with a file or a folder, and what to do about it.
export function fileTrouble(error: unknown): string {
  const { code = '', message } = error as NodeJS.ErrnoException
  return HELP[code] ? `${HELP[code]} (${code})` : message
}
