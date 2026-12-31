import { useEffect, useRef, useState } from 'react'
import { messageOf } from '../parts.tsx'
import type { Settings } from '../../shared/api.ts'
import { chime } from './chime.ts'
import { loudness } from './level.ts'
import { startMic } from './mic.ts'
import { createPlayer, NOT_PLAYING } from './player.ts'
import { useTrouble } from './trouble.ts'

export type SoundChoice = Pick<Settings, 'mic' | 'speaker'>

const SPEECH = 0.35
const QUIET_MS = 3000
const RETRY_MS = 2000

// Listens for as long as it is on screen, and plays a test through the chosen speakers.
export function useSound({ mic, speaker }: SoundChoice) {
  // Your chair, which shows how loud you are.
  const meter = useRef<HTMLSpanElement>(null)
  const [hears, setHears] = useState(false)
  const [heard, setHeard] = useState(false)
  const [micProblem, setMicProblem] = useState<string | null>(null)
  const [test, setTest] = useState<'new' | 'playing' | 'played'>('new')
  const [testProblem, setTestProblem] = useState<string | null>(null)
  const player = useRef<ReturnType<typeof createPlayer>>(null)
  const trouble = useTrouble()

  useEffect(() => {
    let stop = () => {}
    let over = false
    let retry: ReturnType<typeof setTimeout>
    let quiet: ReturnType<typeof setTimeout>

    function hear(pcm: Uint8Array) {
      const level = loudness(pcm)
      meter.current?.style.setProperty('--level', level.toFixed(2))
      if (level < SPEECH) return
      setHears(true)
      setHeard(true)
      clearTimeout(quiet)
      quiet = setTimeout(() => setHears(false), QUIET_MS)
    }
    async function start() {
      try {
        const started = await startMic(hear, mic)
        if (over) return started()
        stop = started
        setMicProblem(null)
      } catch (error) {
        if (over) return
        setMicProblem(messageOf(error))
        // It may be plugged in, or allowed, while this is on screen.
        retry = setTimeout(() => void start(), RETRY_MS)
      }
    }
    void start()
    return () => {
      over = true
      clearTimeout(retry)
      clearTimeout(quiet)
      stop()
      meter.current?.style.setProperty('--level', '0')
      setHears(false)
      setHeard(false)
    }
  }, [mic?.id])

  useEffect(
    () => () => {
      player.current?.stop()
      player.current = null
      setTest('new')
      setTestProblem(null)
    },
    [speaker?.id],
  )

  async function play() {
    if (test === 'playing') return
    setTest('playing')
    setTestProblem(null)
    let heardAll = () => {}
    const played = new Promise<string | null>((resolve) => {
      heardAll = () => resolve(null)
      setTimeout(resolve, 5000, NOT_PLAYING)
    })
    const mine = (player.current = createPlayer(() => heardAll(), speaker))
    const silent = await mine.ready
    if (!silent) {
      mine.push('test', chime())
      mine.end('test')
    }
    const problem = silent ?? (await played)
    // Other speakers were picked while it played.
    if (player.current !== mine) return
    setTestProblem(problem)
    setTest('played')
  }

  return {
    meter,
    hears,
    heard,
    micProblem: micProblem ?? (trouble.mic?.broken ? trouble.mic.message : null),
    micNews: trouble.mic?.broken === false ? trouble.mic.message : null,
    test,
    testProblem,
    play,
  }
}
