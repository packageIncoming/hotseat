import { useEffect, useState, useSyncExternalStore } from 'react'
import type { LeetcodeAccount } from '../../shared/leetcode.ts'
import { messageOf } from '../parts.tsx'

// One for the whole app, since Settings shows it in two places.
let account: LeetcodeAccount | null = null
const watching = new Set<() => void>()

export function setAccount(now: LeetcodeAccount) {
  account = now
  for (const tell of watching) tell()
}

function watch(tell: () => void) {
  watching.add(tell)
  return () => void watching.delete(tell)
}

// Null until the first answer is in.
export function useAccount() {
  const now = useSyncExternalStore(watch, () => account)
  const [problem, setProblem] = useState<string | null>(null)

  function load() {
    setProblem(null)
    window.hotseat.leetcode.account().then(setAccount, (error) => setProblem(messageOf(error)))
  }
  useEffect(load, [])
  return { account: now, problem, load }
}
