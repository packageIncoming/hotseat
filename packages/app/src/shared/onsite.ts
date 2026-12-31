import type { Scorecard } from '@hotseat/core'
import type { Api } from './api.ts'

// Null is a surprise.
export type OnsitePlan = { rounds: { kind: string; packId: string | null; personaId: string | null }[]; breakMinutes: number }

// All that the page may know. What the rounds are called and how they went comes with the scorecard.
export type OnsiteCard = {
  id: string
  date: string
  // Whether there is another round to come. After the last one, or once they end it, there is a scorecard.
  open: boolean
  // When the next round starts, in milliseconds since 1970. Null when it waits for the person.
  nextAt: number | null
  // `kind` is its name. The id of the session comes once there is no other round to come.
  rounds: { kind: string; minutes: number; done: boolean; sessionId: string | null }[]
}

// `window.hotseat.onsite`: several interviews on one day, one after the other.
export type OnsiteApi = {
  // What a round can be, whether or not there is an interview for it yet.
  kinds(): Promise<{ id: string; name: string }[]>
  // Checks every interview of the day, then opens the first round.
  start(plan: OnsitePlan): ReturnType<Api['open']>
  // Opens the next round.
  next(onsiteId: string): ReturnType<Api['open']>
  card(onsiteId: string): Promise<OnsiteCard>
  // Puts off the next round by five minutes.
  longer(onsiteId: string): Promise<OnsiteCard>
  // No more rounds. The ones they did get a scorecard.
  stop(onsiteId: string): Promise<OnsiteCard>
  // Resolves when every round that can be is graded and the day is read as a whole. Fails while there is
  // a round to come. `again` tries the ones that couldn't be graded once more.
  scorecard(onsiteId: string, again?: boolean): Promise<Scorecard>
}
