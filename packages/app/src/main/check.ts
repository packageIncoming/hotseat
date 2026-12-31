import { createShell, tryCode, tryHearing, tryRole } from '@hotseat/core'
import { app } from 'electron'
import type { KeyName } from '../shared/api.ts'
import type { CheckApi } from '../shared/check.ts'
import { readKey } from './keys.ts'
import { cantWrite, HERE } from './places.ts'
import { readSettings } from './settings.ts'

const LIMIT_MS = 60_000

let stopping = new AbortController()

function limited<T>(work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const signal = AbortSignal.any([stopping.signal, AbortSignal.timeout(LIMIT_MS)])
  const over = new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => reject(new Error('This took more than a minute. Try again, and close other programs that are busy.')), { once: true })
  })
  return Promise.race([work(signal), over])
}

export const checkCalls = (needKey: (name: KeyName) => Promise<string>): CheckApi => ({
  hearing: async (sample) => {
    const key = await needKey('elevenlabs')
    return limited((signal) => tryHearing(key, sample, signal))
  },
  role: async (role) => {
    const [key, { models }] = await Promise.all([needKey('anthropic'), readSettings()])
    return limited((signal) => tryRole(key, models[role], role, signal))
  },
  code: () => limited((signal) => tryCode(createShell(), signal)),
  async folders() {
    const { sessionsDir, packsDir, personasDir } = await readSettings()
    const problems = await Promise.all([HERE.sessions(), sessionsDir, packsDir, personasDir, app.getPath('userData')].map(cantWrite))
    const problem = problems.find((one) => one !== null)
    if (problem) throw new Error(problem)
  },
  async stop() {
    stopping.abort()
    stopping = new AbortController()
  },
  async clean(text) {
    const kept = await Promise.all((['anthropic', 'elevenlabs', 'leetcode'] as const).map(readKey))
    const [anthropic, elevenlabs, leetcode] = kept
    const { session, csrftoken } = JSON.parse(leetcode ?? '{}')
    const hidden = [anthropic, elevenlabs, session, csrftoken].filter(Boolean)
    const without = hidden.reduce((left, secret) => left.replaceAll(secret, '[hidden]'), text)
    return without.replace(/\bsk[-_][\w-]{8,}/g, '[hidden]').replaceAll(app.getPath('home'), '~')
  },
})
