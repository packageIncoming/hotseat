import { powerSaveBlocker } from 'electron'

// The last moment of a break is when the next round starts by itself.
const SPARE_MS = 5000

let blocker: number | null = null
let timer: NodeJS.Timeout | undefined

// Keeps the computer and its screen on, because nobody touches the keyboard while they only talk.
export function stayAwake(until: number | 'told otherwise') {
  letSleep()
  blocker = powerSaveBlocker.start('prevent-display-sleep')
  if (until !== 'told otherwise') timer = setTimeout(letSleep, until - Date.now() + SPARE_MS)
}

export function letSleep() {
  clearTimeout(timer)
  if (blocker !== null) powerSaveBlocker.stop(blocker)
  blocker = null
}
