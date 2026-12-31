import type { Problem } from './types.ts'

// How hard each contest problem was for the people in the contest, on the scale of LeetCode's contest
// ratings. A public table by zerotrac, and the one Chops goes by.
const TABLE = 'https://raw.githubusercontent.com/zerotrac/leetcode_problem_rating/main/ratings.txt'

// Rating by slug. Empty if the table can't be had, since every problem has a guess too.
export async function measuredRatings(fetch = globalThis.fetch): Promise<Map<string, number>> {
  const reply = await fetch(TABLE, { signal: AbortSignal.timeout(20_000) }).catch(() => null)
  const table = reply?.ok ? await reply.text().catch(() => '') : ''
  const rows = table.split('\n').slice(1).map((line) => line.trimEnd().split('\t'))
  return new Map(rows.flatMap(([rating, , , , slug]) => (slug && Number(rating) ? [[slug, Number(rating)]] : [])))
}

// Where the measured ones of each difficulty lie in the middle, and how far the acceptance rate
// moves one from there. For problems that were never in a contest. Off by about 200 on average.
const MIDDLE: Record<Problem['difficulty'], number> = { Easy: 1251, Medium: 1648, Hard: 2260 }

export function guessRating(difficulty: Problem['difficulty'], acceptance: number): number {
  const p = Math.min(0.995, Math.max(0.005, acceptance / 100))
  const shift = -50 * Math.log(p / (1 - p))
  return Math.round(MIDDLE[difficulty] + Math.min(400, Math.max(-300, shift)))
}
