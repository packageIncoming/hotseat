import { useRef, useState } from 'react'
import type { Api, SessionCard } from '../../shared/api.ts'
import { startMic } from '../audio/index.ts'
import { useAskBeforeLeaving } from '../look/index.ts'
import { messageOf } from '../parts.tsx'

export type Hear = (pcm: Uint8Array) => void

export type Opened = { sessionId: string; card: SessionCard; stopMic: () => void; listen: (hear: Hear) => void }

// Gets an interview ready, which can take a minute the first time, and can be called off.
export function useStart(onOpened: (opened: Opened) => void) {
  const [opening, setOpening] = useState(false)
  const [problems, setProblems] = useState<string[]>([])
  // The one being got ready. Whatever comes of another one is thrown away.
  const current = useRef<{ stopMic(): void } | null>(null)

  async function start(open: () => ReturnType<Api['open']>) {
    if (current.current) return
    const mine = (current.current = { stopMic() {} })
    setOpening(true)
    setProblems([])
    let wrong: string[]
    try {
      // The microphone comes first, so a missing one is found before anything else is spent.
      let hear: Hear = () => {}
      const stopMic = await startMic((pcm) => hear(pcm))
      if (current.current !== mine) return stopMic()
      mine.stopMic = stopMic
      const opened = await open()
      if (current.current !== mine) return
      if (opened.ok) {
        onOpened({ sessionId: opened.sessionId, card: opened.card, stopMic, listen: (next) => (hear = next) })
        return
      }
      wrong = opened.problems
    } catch (error) {
      wrong = [messageOf(error)]
    }
    if (current.current !== mine) return
    cancel()
    setProblems(wrong)
  }

  function cancel() {
    current.current?.stopMic()
    current.current = null
    setOpening(false)
    void window.hotseat.cancelOpening()
  }

  useAskBeforeLeaving(
    opening
      ? (leave) => {
          cancel()
          leave()
        }
      : null,
  )

  return { opening, problems, start, cancel }
}
