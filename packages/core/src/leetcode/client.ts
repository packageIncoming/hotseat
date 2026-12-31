import { setTimeout as wait } from 'node:timers/promises'
import { z } from 'zod'
import type { LeetcodeLanguage } from './types.ts'

// LeetCode has no official API. These are the requests its own pages make, sent slowly and one at a time.
const HOME = 'https://leetcode.com'
const DAILY_LIMIT = 1000
const TRIES = 5
const JUDGE_LIMIT_MS = 60_000
// Between two requests of the same kind.
const GAPS = { read: 1000, judge: 5000, poll: 500 }
const POLLS = [1000, 1000, 2000, 2000, 3000]

const RAN_OUT = 'Your LeetCode session has run out. Paste a new one.'
export const CHANGED = 'LeetCode has probably changed how its site works. Look for a newer version of Hotseat.'

export type LeetcodeSession = { session: string; csrftoken: string }

// The session ran out, or LeetCode signed the person out.
export class SignedOut extends Error {}
export class Unreachable extends Error {}
// There can't be an interview on this problem, and there can be on another one.
export class Unusable extends Error {}

const User = z.object({
  userStatus: z.object({ isSignedIn: z.boolean().nullish(), username: z.string().nullish(), isPremium: z.boolean().nullish() }).nullable(),
})
const Contests = z.object({
  userContestRanking: z.object({ rating: z.number().nullish(), attendedContestsCount: z.number().nullish() }).nullish(),
})
// None of this is written down anywhere, and it changes. What an interview can do without is left out when
// it isn't what it was, so that only a change to the rest is one that somebody notices.
const Row = z.object({
  questionId: z.string(),
  questionFrontendId: z.string(),
  title: z.string(),
  titleSlug: z.string(),
  difficulty: z.enum(['Easy', 'Medium', 'Hard']),
  acRate: z.number().catch(50),
  isPaidOnly: z.boolean().catch(false),
  status: z.string().nullish().catch(null),
  topicTags: z.array(z.object({ name: z.string(), slug: z.string() })).nullish().catch(null),
})
const Page = z.object({
  questionList: z.object({
    // Null goes on until a page is empty.
    totalNum: z.number().nullable().catch(null),
    // One problem of a new kind must not take the others with it.
    data: z.array(Row.nullable().catch(null)).refine((rows) => rows.length === 0 || rows.some(Boolean)),
  }),
})
const optional = z.string().nullish().catch(null)
const Detail = z.object({
  question: z
    .object({
      questionId: z.string(),
      titleSlug: z.string(),
      content: z.string().nullish(),
      codeSnippets: z.array(z.object({ langSlug: z.string(), code: z.string() })).nullish(),
      exampleTestcases: optional,
      sampleTestCase: optional,
      metaData: optional,
    })
    .nullable(),
})
const id = z.union([z.string(), z.number()])
const Started = z.union([z.object({ interpret_id: id }), z.object({ submission_id: id })])
// It has changed between a text and a list before.
const text = z.union([z.string(), z.array(z.string()).transform((lines) => lines.join('\n'))]).nullish().catch(null)
const texts = z.union([z.array(z.string()), z.string().transform((one) => [one])]).nullish().catch(null)
const count = z.number().nullish().catch(null)
const Verdict = z.object({
  status_code: z.number(),
  compile_error: text,
  full_compile_error: text,
  runtime_error: text,
  full_runtime_error: text,
  total_correct: count,
  total_testcases: count,
  last_testcase: text,
  expected_output: text,
  code_output: text,
  // Only for a run. A code that ran is accepted, right or not.
  correct_answer: z.boolean().nullish().catch(null),
  compare_result: text,
  code_answer: texts,
  expected_code_answer: texts,
  std_output_list: texts,
})
const Judged = z.union([Verdict.extend({ state: z.literal('SUCCESS') }), z.object({ state: z.string().refine((state) => state !== 'SUCCESS') })])

export type ListPage = { total: number | null; asked: number; rows: z.infer<typeof Row>[] }
export type Question = NonNullable<z.infer<typeof Detail>['question']>
export type Judged = z.infer<typeof Verdict>
export type Handed = { slug: string; questionId: string; language: LeetcodeLanguage; code: string }

export type LeetcodeClient = {
  // Null when LeetCode says that nobody is signed in.
  whoAmI(): Promise<{ username: string; premium: boolean } | null>
  // Null for someone who was never in a contest.
  contestRating(username: string): Promise<number | null>
  page(skip: number, limit: number, search?: string): Promise<ListPage>
  question(slug: string): Promise<Question>
  // On the inputs given, one argument on each line. Leaves nothing in their account.
  run(handed: Handed, input: string, signal?: AbortSignal): Promise<Judged>
  // On all of LeetCode's tests. It is a submission like any other in their account.
  submit(handed: Handed): Promise<Judged>
}

type Kind = keyof typeof GAPS

type Options = {
  session: LeetcodeSession
  userAgent: string
  fetch?: typeof globalThis.fetch
  // Multiplies every wait.
  pace?: number
}

export function createLeetcode({ session: { session, csrftoken }, userAgent, fetch = globalThis.fetch, pace = 1 }: Options): LeetcodeClient {
  let queue: Promise<unknown> = Promise.resolve()
  const last = { read: -Infinity, judge: -Infinity, poll: -Infinity }
  let day = ''
  let asked = 0

  const rest = (ms: number, signal?: AbortSignal) => wait(Math.max(0, ms * pace), undefined, { signal })

  async function send(kind: Kind, path: string, referer: string, body: unknown, signal?: AbortSignal): Promise<Response> {
    const today = new Date().toDateString()
    if (day !== today) [day, asked] = [today, 0]
    if (++asked > DAILY_LIMIT) throw new Error(`Hotseat stops after ${DAILY_LIMIT} requests to LeetCode in a day, and today's are used up. It starts over at midnight.`)
    await rest(last[kind] + GAPS[kind] - Date.now(), signal)
    last[kind] = Date.now()
    try {
      return await fetch(HOME + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          'User-Agent': userAgent,
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Origin: HOME,
          Referer: HOME + referer,
          Cookie: `LEETCODE_SESSION=${session}; csrftoken=${csrftoken}`,
          'x-csrftoken': csrftoken,
        },
        body: body ? JSON.stringify(body) : undefined,
        // Following one would hand the session to wherever it leads.
        redirect: 'manual',
        signal: AbortSignal.any([AbortSignal.timeout(30_000), ...(signal ? [signal] : [])]),
      })
    } catch {
      // What fetch says is left out, since it can repeat what was sent.
      signal?.throwIfAborted()
      throw new Unreachable("Couldn't reach leetcode.com. Check your internet connection.")
    }
  }

  function ask<T>(kind: Kind, path: string, referer: string, schema: z.ZodType<T>, body?: unknown, signal?: AbortSignal): Promise<T> {
    const mine = queue.then(async () => {
      for (let attempt = 1; ; attempt++) {
        const reply = await send(kind, path, referer, body, signal)
        if (reply.status !== 429 && reply.status < 500) return read(reply, schema)
        await reply.body?.cancel()
        if (attempt === TRIES)
          throw new Error(`LeetCode is down, or is limiting how often Hotseat may ask (HTTP ${reply.status}). Wait a minute, then try again.`)
        const told = Number(reply.headers.get('retry-after'))
        await rest(told > 0 ? Math.min(told, 60) * 1000 : 2 ** attempt * 1000, signal)
      }
    })
    queue = mine.catch(() => {})
    return mine
  }

  async function read<T>(reply: Response, schema: z.ZodType<T>): Promise<T> {
    if (reply.status >= 300 && reply.status < 400) throw new SignedOut(RAN_OUT)
    const text = await reply.text().catch(() => '')
    const refused = reply.status === 401 || reply.status === 403
    const wantsProof = reply.headers.has('cf-mitigated') || /just a moment|cf-chl/i.test(text)
    // Being signed out can come back as a page too, but then the status says so.
    if (wantsProof || (!refused && /^\s*</.test(text)))
      throw new Error(
        'LeetCode answered with a web page instead of data, which is most likely its check for bots. Open leetcode.com in your browser, then try again. If it keeps happening, LeetCode is blocking Hotseat.',
      )
    if (refused) throw new SignedOut(RAN_OUT)
    let data: unknown
    try {
      data = JSON.parse(text)
    } catch {
      // Left undefined, which fits nothing below.
    }
    const found = reply.ok && schema.safeParse(data)
    if (found && found.success) return found.data
    const said = refusal(data)
    if (/cannot query field|unknown (type|argument)/i.test(said)) throw new Error(CHANGED)
    throw new Error(said ? `LeetCode refused that. It said: ${said}` : `LeetCode's answer (HTTP ${reply.status}) isn't one that Hotseat knows. ${CHANGED}`)
  }

  function refusal(data: unknown): string {
    const { error, errors } = (data ?? {}) as { error?: unknown; errors?: { message?: unknown }[] }
    const said = [error, ...(Array.isArray(errors) ? errors.map((one) => one?.message) : [])].filter((one) => typeof one === 'string')
    return said.join(' ').replaceAll(session, '').replaceAll(csrftoken, '').slice(0, 300)
  }

  const query = async <T>(text: string, variables: Record<string, unknown>, referer: string, schema: z.ZodType<T>): Promise<T> =>
    (await ask('read', '/graphql/', referer, z.object({ data: schema }), { query: text, variables })).data

  // Somebody sits there waiting, so however often it asks for patience or says nothing, there is one limit for all of it.
  async function judge(what: 'interpret_solution' | 'submit', handed: Handed, input?: string, signal?: AbortSignal): Promise<Judged> {
    const late = AbortSignal.timeout(JUDGE_LIMIT_MS)
    try {
      return await handIn(what, handed, input, signal ? AbortSignal.any([signal, late]) : late)
    } catch (error) {
      if (!late.aborted || signal?.aborted) throw error
      throw new Error('LeetCode is taking too long to judge the code. Try again.')
    }
  }

  async function handIn(what: 'interpret_solution' | 'submit', { slug, questionId, language, code }: Handed, input: string | undefined, signal: AbortSignal): Promise<Judged> {
    const referer = `/problems/${slug}/`
    const body = { lang: language, question_id: questionId, typed_code: code, data_input: input }
    const started = await ask('judge', `/problems/${slug}/${what}/`, referer, Started, body, signal)
    const id = 'interpret_id' in started ? started.interpret_id : started.submission_id

    for (let n = 0; ; n++) {
      try {
        const judged = await ask('poll', `/submissions/detail/${id}/check/`, referer, Judged, undefined, signal)
        if ('status_code' in judged) return judged
        if (/^(FAIL|REVOKED)/i.test(judged.state)) throw new Error("LeetCode's judge had a problem of its own. Try again.")
      } catch (error) {
        // It is already with LeetCode, so a dropped connection must not hand it in again.
        if (!(error instanceof Unreachable)) throw error
      }
      await rest(POLLS[n] ?? POLLS.at(-1)!, signal)
    }
  }

  return {
    async whoAmI() {
      const { userStatus: user } = await query('query { userStatus { isSignedIn username isPremium } }', {}, '/', User)
      return user?.isSignedIn ? { username: user.username ?? '', premium: user.isPremium ?? false } : null
    },
    async contestRating(username) {
      const text = 'query ($username: String!) { userContestRanking(username: $username) { rating attendedContestsCount } }'
      const { userContestRanking: contests } = await query(text, { username }, `/u/${username}/`, Contests)
      return contests?.attendedContestsCount ? (contests.rating ?? null) : null
    },
    async page(skip, limit, search) {
      const text = `query ($skip: Int, $limit: Int, $filters: QuestionListFilterInput) {
        questionList(categorySlug: "", limit: $limit, skip: $skip, filters: $filters) {
          totalNum
          data { questionId questionFrontendId title titleSlug difficulty acRate isPaidOnly status topicTags { name slug } }
        }
      }`
      const filters = search ? { searchKeywords: search } : {}
      const { totalNum, data } = (await query(text, { skip, limit, filters }, '/problemset/', Page)).questionList
      return { total: totalNum, asked: data.length, rows: data.filter((row) => row !== null) }
    },
    async question(slug) {
      const text = `query ($slug: String!) {
        question(titleSlug: $slug) {
          questionId titleSlug content codeSnippets { langSlug code } exampleTestcases sampleTestCase metaData
        }
      }`
      const { question } = await query(text, { slug }, `/problems/${slug}/`, Detail)
      if (!question) throw new Unusable('LeetCode no longer has that problem.')
      return question
    },
    run: (handed, input, signal) => judge('interpret_solution', handed, input, signal),
    submit: (handed) => judge('submit', handed),
  }
}
