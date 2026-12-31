import { tryAnthropicKey, tryElevenLabsKey } from '@hotseat/core'
import { app, safeStorage } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { KeyName } from '../shared/api.ts'
import { readJson, writeJson } from './json.ts'
import { followSystem } from './network.ts'

type Stored = Partial<Record<KeyName | 'leetcode', string>>

const file = () => join(app.getPath('userData'), 'keys.json')

export const keysAreSaved = () => existsSync(file())

const NO_STORE =
  process.platform === 'darwin'
    ? 'The key was not saved, because the Mac did not let Hotseat use the Keychain. ' +
      'Start Hotseat again and choose Always Allow when it asks about "Hotseat Safe Storage".'
    : 'The key was not saved, because this computer has no password store to encrypt it with. ' +
      'On Linux, install and unlock GNOME Keyring or KWallet, then start Hotseat again.'

// Electron looks for a keyring only on desktops it knows, and i3, Sway and Hyprland aren't among them.
// It has to be told before it is ready.
export function lookForKeyring() {
  if (process.platform !== 'linux' || app.commandLine.hasSwitch('password-store')) return
  if (!/kde/i.test(process.env.XDG_CURRENT_DESKTOP ?? '')) app.commandLine.appendSwitch('password-store', 'gnome-libsecret')
}

// Without a password store, Linux encrypts with a password that anyone can read in Chromium's source, and says
// that all went well. Only the first three letters tell.
const isWeak = (encrypted: Buffer) => process.platform === 'linux' && encrypted.toString('latin1', 0, 3) === 'v10'

const TRY: Record<KeyName, (key: string) => Promise<void>> = { anthropic: tryAnthropicKey, elevenlabs: tryElevenLabsKey }

// Saves it only if it works.
export async function saveKey(name: KeyName, value: string) {
  const key = value.trim()
  if (!key) throw new Error('The key is empty.')
  // Sent as a header later, where a stray character gives an error that can repeat the whole key.
  if (!/^[\x21-\x7e]+$/.test(key)) throw new Error('That key has a space or an odd character in it. Copy it again.')
  const encrypted = await encrypt(key)
  await followSystem()
  await TRY[name](key)
  await keep(name, encrypted)
}

// It works by the time it gets here. Null forgets it.
export const saveLeetcode = async (session: string | null) => keep('leetcode', session === null ? undefined : await encrypt(session))

async function encrypt(text: string): Promise<string> {
  const encrypted = await safeStorage.encryptStringAsync(text).catch(() => null)
  if (!encrypted || isWeak(encrypted)) throw new Error(NO_STORE)
  return encrypted.toString('base64')
}

// One after the other, or of two that are saved at the same moment one would be lost.
let last: Promise<unknown> = Promise.resolve()
function keep(name: keyof Stored, encrypted: string | undefined): Promise<void> {
  const kept = last.then(async () => writeJson(file(), { ...(await readJson<Stored>(file(), {})), [name]: encrypted }))
  last = kept.catch(() => {})
  return kept
}

// Whoever asks for a key is about to use it.
export async function readKey(name: keyof Stored): Promise<string | null> {
  await followSystem()
  const stored = (await readJson<Stored>(file(), {}))[name]
  if (!stored) return null
  try {
    return (await safeStorage.decryptStringAsync(Buffer.from(stored, 'base64'))).result
  } catch {
    // Encrypted by another user account or on another computer. It has to be entered again.
    return null
  }
}
