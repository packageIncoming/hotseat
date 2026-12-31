import { useEffect, useState } from 'react'
import type { Making } from '../../shared/api.ts'

// Undefined until the first answer is in.
export function useMaking(): Making | null | undefined {
  const [making, setMaking] = useState<Making | null>()
  useEffect(() => {
    const stop = window.hotseat.onMaking(setMaking)
    // Something newer may have come in while this was on its way.
    void window.hotseat.making().then((now) => setMaking((known) => (known === undefined ? now : known)))
    return stop
  }, [])
  return making
}

export function useElapsed(startedAt: string): string {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const seconds = Math.max(0, Math.round((now - Date.parse(startedAt)) / 1000))
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`
}
