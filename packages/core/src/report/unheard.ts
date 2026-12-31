import { PassingError } from '../models/types.ts'
import type { SessionEvent } from '../session/types.ts'
import { messageOf } from '../session/utterance.ts'
import type { Line } from '../speech/whole.ts'
import type { Store } from './store.ts'

// Turns what nobody could hear anymore when the interview ended into words, before it is graded.
// `without` is for an account that can't pay for that or a key that is gone: then the report is made all the same.
export async function hearRest(sessions: Store, id: string, hear: (pcm: Uint8Array) => Promise<Line[]>, without: boolean): Promise<void> {
  const sound = sessions.unheard(id)
  if (!sound) return
  let lines: Line[]
  try {
    lines = await hear(sound.pcm)
  } catch (error) {
    if (!sound.lost || (without && !(error instanceof PassingError))) return
    const later = error instanceof PassingError ? '' : " If you try again and it still can't be heard, the report is made without it."
    throw new Error(`Some of what you said when the connection was gone hasn't been heard yet, and it should count. ${messageOf(error)}${later}`, { cause: error })
  }
  let last = sessions.events(id).reduce((most, e) => (e.type === 'said' ? Math.max(most, Number(e.id.slice(1))) : most), 0)
  sessions.saveHeard(
    id,
    lines.map(({ text, until, spoken }, i): SessionEvent => ({
      at: sound.from + until,
      type: 'said',
      // The first one takes the place of the part of it that was heard.
      id: (i === 0 && sound.said) || `s${++last}`,
      who: 'you',
      text,
      unprompted: false,
      cutShort: false,
      spoken: spoken.map(([at, letters]) => [sound.from + at, letters]),
    })),
  )
}
