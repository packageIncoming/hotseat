import { useEffect, useRef, useState } from 'react'

export const WHOLE = 'whole'

// Null while there is none, or none yet. The report never waits for it or depends on it.
export type Recording = {
  // In seconds.
  length: number
  now: number
  bytes: number
  broken: boolean
  // Which part is playing, by the name it was started with.
  playing: string | null
  // Without `to` it goes on until the end. One plays at a time.
  play(name: string, from: number, to?: number): void
  stop(): void
  seek(to: number): void
  remove(): Promise<void>
}

// Asked for once the report is there, because by then the last of it is written.
export function useRecording(sessionId: string, wanted: boolean): Recording | null {
  const [sound, setSound] = useState<{ length: number; bytes: number; broken: boolean } | null>(null)
  const [now, setNow] = useState(0)
  const [playing, setPlaying] = useState<string | null>(null)
  const audio = useRef<HTMLAudioElement | null>(null)
  const until = useRef(Infinity)

  useEffect(() => {
    if (!wanted) return
    const player = (audio.current = new Audio())
    let url: string | null = null
    let over = false
    async function load() {
      const file = await window.hotseat.recording(sessionId)
      if (over || !file) return
      url = URL.createObjectURL(new Blob([file.slice()], { type: 'audio/ogg' }))
      player.onloadedmetadata = () => setSound({ length: player.duration, bytes: file.length, broken: false })
      player.onerror = () => setSound({ length: 0, bytes: file.length, broken: true })
      player.onpause = () => setPlaying(null)
      player.ontimeupdate = () => {
        setNow(player.currentTime)
        if (player.currentTime >= until.current) player.pause()
      }
      player.src = url
    }
    load().catch(() => {})
    return () => {
      over = true
      player.onerror = null
      player.onpause = null
      player.pause()
      if (url) URL.revokeObjectURL(url)
      setSound(null)
      setNow(0)
      setPlaying(null)
    }
  }, [sessionId, wanted])

  function seek(to: number) {
    until.current = Infinity
    if (audio.current) audio.current.currentTime = to
    setNow(to)
    if (playing) setPlaying(WHOLE)
  }

  return (
    sound && {
      ...sound,
      now,
      playing,
      play(name, from, to = Infinity) {
        const player = audio.current!
        player.currentTime = Math.max(0, from)
        until.current = to
        setPlaying(name)
        player.play().catch(() => setPlaying(null))
      },
      stop: () => audio.current?.pause(),
      seek,
      async remove() {
        await window.hotseat.deleteRecording(sessionId)
        audio.current?.pause()
        setSound(null)
      },
    }
  )
}
