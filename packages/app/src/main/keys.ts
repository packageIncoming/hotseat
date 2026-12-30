import { app, safeStorage } from 'electron'
import { join } from 'node:path'
import type { KeyName } from '../shared/api.ts'
import { readJson, writeJson } from './json.ts'

type Stored = Partial<Record<KeyName, string>>

const file = () => join(app.getPath('userData'), 'keys.json')

async function canEncrypt() {
  // With no password store, Linux falls back to a password that is written in Electron's source.
  if (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text') return false
  return safeStorage.isAsyncEncryptionAvailable()
}

export async function saveKey(name: KeyName, value: string) {
  const key = value.trim()
  if (!key) throw new Error('The key is empty.')
  // Sent as a header later, where a stray character gives an error that can repeat the whole key.
  if (!/^[\x21-\x7e]+$/.test(key)) throw new Error('That key has a space or an odd character in it. Copy it again.')
  if (!(await canEncrypt())) {
    throw new Error(
      'The key was not saved, because this computer has no password store to encrypt it with. ' +
        'On Linux, install and unlock GNOME Keyring or KWallet, then start Hotseat again.',
    )
  }
  const stored = await readJson<Stored>(file(), {})
  stored[name] = (await safeStorage.encryptStringAsync(key)).toString('base64')
  await writeJson(file(), stored)
}

export async function readKey(name: KeyName): Promise<string | null> {
  const stored = (await readJson<Stored>(file(), {}))[name]
  if (!stored) return null
  try {
    return (await safeStorage.decryptStringAsync(Buffer.from(stored, 'base64'))).result
  } catch {
    // Encrypted by another user account or on another computer. It has to be entered again.
    return null
  }
}
