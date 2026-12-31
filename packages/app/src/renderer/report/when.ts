import type { Report } from '@hotseat/core'

const ENDED = { finished: 'and you finished every part', time: 'and time ran out', stopped: 'and you ended it there', lost: 'and then the app closed' }

// Today, Yesterday, or the date, and who it was with.
export function dayOf(date: string, personaName?: string) {
  const day = new Date(date)
  const ago = (days: number) => {
    const then = new Date()
    then.setDate(then.getDate() - days)
    return then.toDateString() === day.toDateString()
  }
  const near = ago(0) ? 'Today' : ago(1) ? 'Yesterday' : null
  const said = near ?? day.toLocaleDateString(undefined, { dateStyle: 'long' })
  if (!personaName) return said
  return `${said}${near ? '' : ','} with ${personaName}`
}

export const lengthOf = ({ minutes, why }: Report) =>
  `${minutes < 1 ? 'Under a minute' : `${Math.round(minutes)} ${Math.round(minutes) === 1 ? 'minute' : 'minutes'}`}, ${ENDED[why]}.`
