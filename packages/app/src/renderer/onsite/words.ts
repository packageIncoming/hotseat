import type { OnsiteCard } from '../../shared/onsite.ts'

export function lasting(minutes: number) {
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60]
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

export const nameOfDay = ({ rounds }: OnsiteCard) => `Full onsite, ${rounds.length} rounds`

// 0 is the first one.
export const comingUp = ({ rounds }: OnsiteCard) => rounds.findIndex(({ done }) => !done)

export const whereItIs = (card: OnsiteCard) => `Round ${comingUp(card) + 1} of ${card.rounds.length} is next`
