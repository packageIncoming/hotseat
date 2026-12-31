import { useSyncExternalStore } from 'react'

// `broken` is when nobody can be heard. Otherwise another device has taken over, and it is only news.
export type Trouble = { message: string; broken: boolean }

type Now = Record<'mic' | 'speaker', Trouble | null>

let trouble: Now = { mic: null, speaker: null }
const listeners = new Set<() => void>()

export function setTrouble(which: keyof Now, next: Trouble | null) {
  if (trouble[which]?.message === next?.message) return
  trouble = { ...trouble, [which]: next }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useTrouble = () => useSyncExternalStore(subscribe, () => trouble)
