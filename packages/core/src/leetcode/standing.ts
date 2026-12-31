import type { Attempt, Problem, ProblemList } from './types.ts'

// What was done and how it went, counted the way Chops counts it: each topic has a strength on the
// scale of the problems' ratings and a day it is due again, and a failed problem comes back once.
const DAY = 86_400_000
const START = 1500
const STEP = { early: 48, later: 32, earlyAttempts: 5 }
// A problem's other topics move by a quarter, and a second go at a problem counts half.
const OTHER_TOPIC = 0.25
const SECOND_GO = 0.5
const GROWTH = 2.2
const LONGEST_DAYS = 60

// Minutes a problem should take.
export const TARGET_MINUTES: Record<Problem['difficulty'], number> = { Easy: 15, Medium: 30, Hard: 45 }

// The ones that interviews ask about.
export const CORE_TOPICS = [
  'array', 'string', 'hash-table', 'two-pointers', 'sliding-window', 'prefix-sum', 'binary-search', 'sorting', 'greedy',
  'stack', 'monotonic-stack', 'heap-priority-queue', 'simulation', 'matrix', 'dynamic-programming', 'breadth-first-search',
  'depth-first-search', 'graph', 'tree', 'union-find', 'backtracking', 'bit-manipulation', 'math', 'string-matching',
  'linked-list', 'trie',
]

export type Level = { strength: number; days: number; dueAt: number | null; attempts: number }

export type Standing = {
  level(topic: string): Level
  // Everything they were given here, by slug.
  had: Map<string, 'solved' | 'tried' | 'skipped'>
  // Failed the first time, and not had since.
  again: { slug: string; topic: string; dueAt: number }[]
}

export function standingFrom(attempts: Attempt[], list: Pick<ProblemList, 'problems' | 'contestRating'>): Standing {
  const had: Standing['had'] = new Map()
  const again = new Map<string, Standing['again'][number]>()
  const levels = new Map<string, Level>()
  const starts = startingLevels(list, new Set(attempts.map(({ problem }) => problem.slug)))
  const level = (topic: string): Level => levels.get(topic) ?? { strength: starts(topic), days: 1, dueAt: null, attempts: 0 }

  for (const { problem, topic, at, minutes, result, tooSlow } of attempts.toSorted((a, b) => a.at - b.at)) {
    const { slug, rating } = problem
    const before = had.get(slug)
    again.delete(slug)
    if (result === 'skipped') {
      had.set(slug, before ?? 'skipped')
      continue
    }
    const solved = result === 'solved'
    had.set(slug, solved || before === 'solved' ? 'solved' : 'tried')
    const second = before === 'solved' || before === 'tried'
    const good = solved && !tooSlow && minutes <= TARGET_MINUTES[problem.difficulty]
    const score = good ? 1 : solved ? 0.5 : 0

    for (const one of new Set([topic, ...problem.topics])) {
      const now = level(one)
      const main = one === topic
      const step = now.attempts < STEP.earlyAttempts ? STEP.early : STEP.later
      const share = main ? (second ? SECOND_GO : 1) : OTHER_TOPIC
      const strength = now.strength + step * share * (score - chance(now.strength, rating))
      if (!main) levels.set(one, { ...now, strength })
      else {
        const days = second ? now.days : good ? Math.min(now.days * GROWTH, LONGEST_DAYS) : 1
        levels.set(one, { strength, days, dueAt: second ? now.dueAt : at + days * DAY, attempts: now.attempts + 1 })
      }
    }
    if (!solved && !second) again.set(slug, { slug, topic, dueAt: at + daysUntilAgain(slug, at) * DAY })
  }
  return { level, had, again: [...again.values()] }
}

const chance = (strength: number, rating: number) => 1 / (1 + 10 ** ((rating - strength) / 400))

// Three to seven, and the same number every time it is counted.
const daysUntilAgain = (slug: string, at: number) => 3 + ([...slug].reduce((sum, letter) => sum * 31 + letter.charCodeAt(0), at) % 5)

// Where each topic starts: the strength that best explains what they solved and didn't solve on
// LeetCode before, starting from their contest rating. What they did here counts by itself.
function startingLevels({ problems, contestRating }: Pick<ProblemList, 'problems' | 'contestRating'>, here: Set<string>) {
  const [middle, spread] = contestRating === null ? [START, 400] : [contestRating, 250]
  const past = problems.filter((one) => one.status && !here.has(one.slug))
  const known = new Map<string, number>()
  return (topic: string): number => {
    let start = known.get(topic)
    if (start === undefined) {
      const results = past.filter((one) => one.topics.includes(topic))
      start = results.length ? strengthFrom(results, middle, spread) : START
      known.set(topic, start)
    }
    return start
  }
}

function strengthFrom(results: Problem[], middle: number, spread: number): number {
  const FURTHEST = 600
  // Only ever goes down as the strength goes up, so halving the range finds where it crosses zero.
  const pull = (strength: number) =>
    (middle - strength) / spread ** 2 +
    (Math.LN10 / 400) * results.reduce((sum, one) => sum + (one.status === 'solved' ? 1 : 0) - chance(strength, one.rating), 0)
  let [low, high] = [middle - FURTHEST, middle + FURTHEST]
  for (let i = 0; i < 40; i++) {
    const half = (low + high) / 2
    if (pull(half) > 0) low = half
    else high = half
  }
  return Math.min(3400, Math.max(900, low))
}
