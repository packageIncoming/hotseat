import { useEffect, useRef, useState } from 'react'
import { createPlayer } from '../audio/index.ts'
import { PickRow } from '../look/index.ts'
import { messageOf } from '../parts.tsx'
import type { SectionProps } from './section.ts'

export const VoiceNow = ({ settings, voices }: SectionProps) =>
  voices.value?.find(({ id }) => id === settings.voiceId)?.name ?? (voices.value ? 'One that is no longer in My Voices' : '')

export function Voice({ settings, change, voices }: SectionProps) {
  const { hearing, wrong, hear } = useSamples()
  return (
    <div className="side-scroll voices">
      <h2>Voice</h2>
      <p className="muted">
        Who the interviewer sounds like. Listening costs a few ElevenLabs credits the first time. The list is the My Voices
        page at elevenlabs.io, so add one there to see it here.
      </p>
      {voices.problem && <p className="wrong">Couldn't get the list of voices. {voices.problem}</p>}
      {!voices.value && !voices.problem && <p role="status">Getting the list</p>}
      <ul className="list">
        {voices.value?.map(({ id, name }) => {
          const now = hearing?.id === id ? hearing.is : null
          return (
            <li key={id}>
              <PickRow name="voice" checked={id === settings.voiceId} onPick={() => change({ voiceId: id })}>
                <span>
                  {name}
                  {wrong?.id === id && (
                    <small className="wrong" role="alert">
                      {wrong.message}
                    </small>
                  )}
                </span>
              </PickRow>
              <button type="button" className="btn" aria-label={`${now ? 'Stop' : 'Hear'} ${name}`} onClick={() => void hear(id)}>
                {now === 'getting' ? 'Getting it' : now === 'playing' ? 'Stop' : 'Hear it'}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// One at a time. Asking for the one that is on stops it.
function useSamples() {
  const [hearing, setHearing] = useState<{ id: string; is: 'getting' | 'playing' } | null>(null)
  const [wrong, setWrong] = useState<{ id: string; message: string } | null>(null)
  const kept = useRef(new Map<string, Uint8Array>())
  const player = useRef<ReturnType<typeof createPlayer>>(null)
  const latest = useRef<string | null>(null)

  function stop() {
    latest.current = null
    player.current?.stop()
    setHearing(null)
  }
  useEffect(() => stop, [])

  async function hear(id: string) {
    const again = latest.current === id
    stop()
    setWrong(null)
    if (again) return
    latest.current = id
    try {
      let sound = kept.current.get(id)
      if (!sound) {
        setHearing({ id, is: 'getting' })
        sound = await window.hotseat.sampleVoice(id)
        kept.current.set(id, sound)
      }
      if (latest.current !== id) return
      const mine = (player.current = createPlayer(() => latest.current === id && stop()))
      const silent = await mine.ready
      if (latest.current !== id) return
      if (silent) throw new Error(silent)
      setHearing({ id, is: 'playing' })
      mine.push(id, sound)
      mine.end(id)
    } catch (error) {
      if (latest.current !== id) return
      stop()
      setWrong({ id, message: messageOf(error) })
    }
  }

  return { hearing, wrong, hear }
}
