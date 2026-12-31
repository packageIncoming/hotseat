import { surpriseOrder } from '../session/surprise.ts'
import type { Onsite } from './types.ts'

export const MOST_ROUNDS = 5
export const LEAST_ROUNDS = 2

type Pack = { id: string; kind: string; minutes: number }
// Null is a surprise.
type Wanted = { kind: string; packId: string | null }

// Days to start from.
export function readyMade(packs: { kind: string }[]): { name: string; kinds: string[] }[] {
  const has = (kind: string) => packs.some((pack) => pack.kind === kind)
  return [
    { name: 'Two rounds', kinds: ['coding', 'behavioral'] },
    { name: 'Final round', kinds: ['coding', 'technical', 'behavioral'] },
    { name: 'Half day', kinds: ['coding', 'coding', ['repo', 'design'].find(has) ?? 'repo', 'behavioral'] },
  ]
}

// The kinds there are too few of, since nobody gets the same one twice in a day.
export function shortOf(rounds: { kind: string }[], packs: { kind: string }[]): { kind: string; need: number; have: number }[] {
  const count = (list: { kind: string }[], kind: string) => list.filter((one) => one.kind === kind).length
  return [...new Set(rounds.map(({ kind }) => kind))]
    .map((kind) => ({ kind, need: count(rounds, kind), have: count(packs, kind) }))
    .filter(({ need, have }) => need > have)
}

// The least and the most minutes it can take, breaks included.
export function lengthOfDay(rounds: Wanted[], packs: Pack[], breakMinutes: number): { least: number; most: number } {
  const chosen = packs.filter(({ id }) => rounds.some(({ packId }) => packId === id))
  const sum = (list: { minutes: number }[]) => list.reduce((all, { minutes }) => all + minutes, 0)
  const sure = sum(chosen) + breakMinutes * (rounds.length - 1)
  const day = { least: sure, most: sure }
  for (const kind of new Set(rounds.map((round) => round.kind))) {
    const draws = rounds.filter((round) => round.kind === kind && round.packId === null).length
    const left = packs.filter((pack) => pack.kind === kind && !chosen.includes(pack)).sort((a, b) => a.minutes - b.minutes)
    day.least += sum(left.slice(0, draws))
    day.most += sum(left.slice(Math.max(0, left.length - draws)))
  }
  return day
}

// By planned minutes and not by those it lasted, or walking out of a round that goes badly would make
// it count for less.
export function scoreOfDay(rounds: { score: number | null; minutes: number }[]): number | null {
  const scored = rounds.filter(({ score }) => score !== null)
  const minutes = scored.reduce((sum, round) => sum + round.minutes, 0)
  return minutes ? Math.round((10 * scored.reduce((sum, round) => sum + round.score! * round.minutes, 0)) / minutes) / 10 : null
}

export const nextRound = (onsite: Onsite) => onsite.rounds.find(({ sessionId }) => sessionId === null) ?? null

const LATE_MS = 12 * 3_600_000

// Whether there is another round to come. It can be picked up until the day is over, and one that
// started in the evening goes on past midnight.
export function isOpen(onsite: Onsite, now = Date.now()): boolean {
  if (onsite.stopped || !nextRound(onsite)) return false
  const began = new Date(onsite.date)
  return began.toDateString() === new Date(now).toDateString() || now - began.getTime() < LATE_MS
}

// Who sits in each round. Null is for a draw: someone who has no other round while there is one, and
// not the person from the round before. `had` starts with who they had last time.
export function seatInterviewers(wanted: (string | null)[], ids: string[], had: string[]): string[] {
  const seated = [...wanted]
  wanted.forEach((picked, i) => {
    if (picked !== null) return
    const rounds = (id: string) => seated.filter((one) => one === id).length
    const beside = (id: string) => (id === seated[i - 1] || id === seated[i + 1] ? seated.length : 0)
    seated[i] = surpriseOrder(ids, had).toSorted((a, b) => rounds(a) + beside(a) - rounds(b) - beside(b))[0]!
  })
  return seated as string[]
}
