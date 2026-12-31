import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'

// Everything that comes with Hotseat and is read from disk while it runs. Here it sits at the top of the
// repo. The installers copy exactly this list next to the app, so what isn't on it is missing there.
export const SHIPPED = ['packs', 'personas', 'docs/writing-packs.md'] as const

// It is in some folder above, whether this runs from source, as a bundle or installed.
export function shipped(what: (typeof SHIPPED)[number]): string {
  for (let dir = import.meta.dirname; ; dir = dirname(dir)) {
    if (existsSync(join(dir, what))) return join(dir, what)
    if (dir === dirname(dir)) throw new Error(`${what} is missing from the folder Hotseat is in. Install Hotseat again.`)
  }
}
