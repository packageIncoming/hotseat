import type { LeetcodeClient, ListPage } from './client.ts'
import { guessRating, measuredRatings } from './ratings.ts'
import type { Filter, Problem, ProblemList } from './types.ts'

const PAGE = 100

// Everything LeetCode has, a page at a time. About forty requests, a second apart.
export async function fetchList(
  client: LeetcodeClient,
  username: string,
  before: ProblemList | null,
  onPage: (so: { got: number; total: number }) => void,
  fetch = globalThis.fetch,
): Promise<ProblemList> {
  // Neither is worth going without the list for.
  const [measured, contestRating] = await Promise.all([measuredRatings(fetch), client.contestRating(username).catch(() => null)])
  // Without the table this time, last time's ratings still hold.
  if (!measured.size) for (const one of before?.problems ?? []) if (one.measured) measured.set(one.slug, one.rating)

  const problems = new Map<string, Problem>()
  const topicNames: Record<string, string> = {}
  for (let got = 0, total = 1; got < total; ) {
    const page = await client.page(got, PAGE)
    if (!page.asked) break
    const before = problems.size
    for (const one of toProblems(page, measured)) problems.set(one.slug, one)
    for (const { slug, name } of page.rows.flatMap((one) => one.topicTags ?? [])) topicNames[slug] = name
    got += page.asked
    total = page.total ?? (problems.size > before ? got + 1 : got)
    onPage({ got, total })
  }
  return { problems: [...problems.values()], topicNames, contestRating, fetchedAt: new Date().toISOString() }
}

function toProblems({ rows }: ListPage, measured: Map<string, number>): Problem[] {
  return rows.map((one) => {
    const contest = measured.get(one.titleSlug)
    return {
      slug: one.titleSlug,
      number: one.questionFrontendId,
      questionId: one.questionId,
      title: one.title,
      difficulty: one.difficulty,
      acceptance: Math.round(one.acRate * 10) / 10,
      topics: (one.topicTags ?? []).map(({ slug }) => slug),
      premium: one.isPaidOnly,
      status: one.status === 'ac' ? 'solved' : one.status === 'notac' ? 'tried' : null,
      rating: Math.round(contest ?? guessRating(one.difficulty, one.acRate)),
      measured: contest !== undefined,
    }
  })
}

const MOST_FOUND = 10

// By number, name, words of the name or link, best match first.
export function findIn(problems: Problem[], query: string): Problem[] {
  const text = (/leetcode\.com\/problems\/([\w-]+)/i.exec(query)?.[1] ?? query).trim().toLowerCase()
  const slug = text.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  if (!slug) return []

  const place = ({ number, slug: its, title }: Problem) => {
    if (number === text) return 0
    if (its === slug || title.toLowerCase() === text) return 1
    if (title.toLowerCase().startsWith(text)) return 2
    return title.toLowerCase().includes(text) || its.includes(slug) ? 3 : 4
  }
  const placed = problems.map((one) => ({ one, at: place(one) })).filter(({ at }) => at < 4)
  placed.sort((a, b) => a.at - b.at || (Number(a.one.number) || Infinity) - (Number(b.one.number) || Infinity) || 0)
  return placed.slice(0, MOST_FOUND).map(({ one }) => one)
}

// For one that is newer than the list.
export async function askFor(client: LeetcodeClient, query: string): Promise<Problem[]> {
  const words = (/leetcode\.com\/problems\/([\w-]+)/i.exec(query)?.[1] ?? query).trim().replaceAll('-', ' ')
  return toProblems(await client.page(0, 25, words), new Map())
}

export const fits = (one: Problem, filter: Omit<Filter, 'status'>): boolean =>
  (!filter.topics.length || filter.topics.some((topic) => one.topics.includes(topic))) &&
  (!filter.difficulties.length || filter.difficulties.includes(one.difficulty)) &&
  one.acceptance >= filter.acceptance.from &&
  one.acceptance <= filter.acceptance.to &&
  one.rating >= (filter.rating.from ?? -Infinity) &&
  one.rating <= (filter.rating.to ?? Infinity)
