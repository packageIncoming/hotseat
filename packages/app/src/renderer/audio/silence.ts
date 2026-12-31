import { plainName } from './devices.ts'
import { setTrouble } from './trouble.ts'

// In pieces of 0.1 s. A muted microphone stays open and gives nothing but zeros. So do some headsets
// whenever nobody talks, but those do it between words too.
const MUTED = 100
const QUIET = 1200
const BETWEEN_WORDS = [2, 20] as const
const OFTEN = 3
// While something plays, the echo canceller adds a noise of its own, this loud at most.
const FAINT = 50

// The headsets that do this, by name, so that it is only found out once.
const KNOWN = 'quiet-microphones'
const known = (): string[] => JSON.parse(localStorage.getItem(KNOWN) ?? '[]')

// Gets every piece that comes from a microphone, and says so when it seems to be muted.
export function watchSilence(track: MediaStreamTrack): (pcm: Uint8Array) => void {
  const name = plainName(track.label) || 'your microphone'
  const check = `Check if it's muted, on the headset itself and in your computer's sound settings.`
  let quiet = known().includes(track.label)
  let sounded = false
  let silent = 0
  let gaps = 0
  let warned = false

  return (pcm) => {
    if (track.readyState !== 'live') return
    const loudest = new Int16Array(pcm.buffer).reduce((most, sample) => Math.max(most, Math.abs(sample)), 0)
    if (loudest > FAINT) {
      if (sounded && silent >= BETWEEN_WORDS[0] && silent <= BETWEEN_WORDS[1] && ++gaps === OFTEN && !quiet) {
        quiet = true
        localStorage.setItem(KNOWN, JSON.stringify([...known(), track.label]))
      }
      if (warned) setTrouble('mic', null)
      warned = false
      sounded = true
      silent = 0
      return
    }
    if (loudest === 0) silent++
    const surely = !quiet || track.muted
    if (silent < (surely ? MUTED : QUIET)) return
    warned = true
    if (!surely) setTrouble('mic', { message: `Nothing has come from ${name} for two minutes. If you've been talking, it's muted.`, broken: false })
    else if (sounded || track.muted) setTrouble('mic', { message: `Nothing is coming from ${name}. ${check}`, broken: true })
    else setTrouble('mic', { message: `Nothing has come from ${name} yet. Say something. ${check}`, broken: true })
  }
}
