import { fits } from './list.ts'
import { CORE_TOPICS, type Standing } from './standing.ts'
import type { Draw, Filter, Problem } from './types.ts'

const DAY = 86_400_000
const GOAL = 1900
// Slightly above their level.
const STRETCH = 50
// The nearest ones by rating, and wider when nothing is that near.
const NEAR = [100, 200, 400, Infinity]
const FROM_NEAREST = 5

type Pile = { problems: Problem[]; standing: Standing; filter: Filter; premium: boolean }

// These are never in a language that an interview is in.
const NO_CODE = ['database', 'shell']

export function matching({ problems, standing: { had }, filter, premium }: Pile): Problem[] {
  return problems.filter((one) => {
    if ((one.premium && !premium) || one.topics.some((topic) => NO_CODE.includes(topic)) || !fits(one, filter)) return false
    const status = statusOf(one, had)
    if (filter.status === 'new') return one.status !== 'solved' && !had.has(one.slug)
    return filter.status === 'any' || status === filter.status
  })
}

// On LeetCode and here together.
export function statusOf({ slug, status }: Problem, had: Standing['had']): Problem['status'] {
  const here = had.get(slug)
  if (status === 'solved' || here === 'solved') return 'solved'
  return status === 'tried' || here === 'tried' ? 'tried' : null
}

export function drawFrom(pile: Pile, how: Draw, now = Date.now(), random = Math.random): { problem: Problem; topic: string } | null {
  const open = matching(pile)
  const anyOf = <T>(list: T[]): T | undefined => list[Math.floor(random() * list.length)]
  if (how === 'any') {
    const problem = anyOf(open)
    return problem ? { problem, topic: topicOf(problem, pile.filter.topics) } : null
  }

  const { problems, standing, filter, premium } = pile
  for (const { slug, topic } of standing.again.filter(({ dueAt }) => dueAt <= now).sort((a, b) => a.dueAt - b.dueAt)) {
    const problem = problems.find((one) => one.slug === slug)
    if (problem && fits(problem, filter) && (premium || !problem.premium)) return { problem, topic }
  }

  // The most overdue and weakest topic first. One that is empty makes room for the next.
  const topics = (filter.topics.length ? filter.topics : CORE_TOPICS).map((topic) => ({ topic, ...standing.level(topic) }))
  const need = ({ strength, days, dueAt }: (typeof topics)[number]) =>
    (dueAt === null ? 1 : (now - dueAt) / (days * DAY)) + (GOAL - strength) / 800 + random() * 0.05
  const isDue = ({ dueAt }: (typeof topics)[number]) => dueAt === null || dueAt <= now
  const due = topics.some(isDue)
  const order = topics.map((one) => ({ ...one, first: due && isDue(one), need: need(one) }))
  order.sort((a, b) => Number(b.first) - Number(a.first) || b.need - a.need)

  for (const { topic, strength } of order) {
    const away = (one: Problem) => Math.abs(one.rating - strength - STRETCH)
    const inTopic = open.filter((one) => one.topics.includes(topic)).sort((a, b) => away(a) - away(b))
    for (const width of NEAR) {
      const problem = anyOf(inTopic.filter((one) => away(one) <= width).slice(0, FROM_NEAREST))
      if (problem) return { problem, topic }
    }
  }
  return null
}

// The topic that a problem counts for: one they asked for, else the first one that interviews ask about.
export const topicOf = ({ topics }: Problem, wanted: string[] = []): string =>
  topics.find((one) => wanted.includes(one)) ?? topics.find((one) => CORE_TOPICS.includes(one)) ?? topics[0] ?? 'none'
