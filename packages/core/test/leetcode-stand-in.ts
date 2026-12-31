// Answers like leetcode.com does, in the form that Chops' client and its tests expect. It has never
// been held against the real site. The problems are made up, and it runs JavaScript only.

export const SESSION = { session: 'made-up-session', csrftoken: 'made-up-token' }

type Made = { title: string; difficulty: string; acRate: number; topics: string[]; paid?: boolean; status?: 'ac' | 'notac' }

const PROBLEMS: Made[] = [
  { title: 'Heavy Jars', difficulty: 'Easy', acRate: 71.25, topics: ['Array', 'Prefix Sum'] },
  { title: 'Lantern Rows', difficulty: 'Easy', acRate: 55, topics: ['Array'], status: 'ac' },
  { title: 'Ferry Queue', difficulty: 'Medium', acRate: 44, topics: ['Array', 'Greedy'], status: 'notac' },
  { title: 'Quiet Bridges', difficulty: 'Medium', acRate: 38, topics: ['Graph'] },
  { title: 'Paper Orchard', difficulty: 'Medium', acRate: 61, topics: ['Tree', 'Graph'], paid: true },
  { title: 'Salt Maze', difficulty: 'Hard', acRate: 22, topics: ['Graph', 'Greedy'] },
]

const slugOf = (name: string) => name.toLowerCase().replaceAll(' ', '-')

const ROWS = PROBLEMS.map((one, i) => ({
  questionId: String(9001 + i),
  questionFrontendId: String(101 + i),
  title: one.title,
  titleSlug: slugOf(one.title),
  difficulty: one.difficulty,
  acRate: one.acRate,
  isPaidOnly: one.paid ?? false,
  status: one.status ?? null,
  topicTags: one.topics.map((name) => ({ name, slug: slugOf(name) })),
}))

const DETAIL = {
  content: `<p>You get a list <code>jars</code> of weights and a limit <code>k</code>. Return <em>how many</em> are heavier than <code>k</code>.</p>
<p>&nbsp;</p>
<p><strong class="example">Example 1:</strong></p>
<pre><strong>Input:</strong> jars = [4,9,2], k = 3
<strong>Output:</strong> 2
</pre>
<p><strong>Constraints:</strong></p>
<ul>
	<li><code>1 &lt;= jars.length &lt;= 10<sup>5</sup></code></li>
</ul>`,
  codeSnippets: [
    { langSlug: 'cpp', code: 'class Solution {\npublic:\n    int solve(vector<int>& jars, int k) {\n        \n    }\n};' },
    { langSlug: 'javascript', code: 'var solve = function(jars, k) {\n    \n};' },
  ],
  exampleTestcases: '[4,9,2]\n3\n[1]\n5',
  sampleTestCase: '[4,9,2]\n3',
  metaData: '{"name":"solve","params":[{"name":"jars","type":"integer[]"},{"name":"k","type":"integer"}],"return":{"type":"integer"}}',
}

const HIDDEN = '[4,9,2]\n3\n[1]\n5\n[3,3]\n3\n[]\n0'
const right = (jars: number[], k: number) => jars.filter((jar) => jar > k).length

function judge(code: string, input: string, all: boolean) {
  const base = { state: 'SUCCESS', status_runtime: '3 ms', status_memory: '8.1 MB', lang: 'javascript' }
  let solve: (jars: number[], k: number) => number
  try {
    solve = new Function(`${code}; return solve`)()
  } catch (error) {
    return { ...base, status_code: 20, compile_error: 'Line 1', full_compile_error: `Line 1: ${(error as Error).message}` }
  }
  const lines = input.split('\n')
  const cases = Array.from({ length: lines.length / 2 }, (_, i) => lines.slice(i * 2, i * 2 + 2))
  const got = cases.map(([jars, k]) => String(solve(JSON.parse(jars!), JSON.parse(k!))))
  const wanted = cases.map(([jars, k]) => String(right(JSON.parse(jars!), JSON.parse(k!))))
  const wrong = got.findIndex((one, i) => one !== wanted[i])
  if (!all)
    return {
      ...base,
      status_code: 10,
      correct_answer: wrong < 0,
      code_answer: [...got, ''],
      expected_code_answer: [...wanted, ''],
      std_output_list: [...got.map(() => ''), ''],
      compare_result: got.map((one, i) => (one === wanted[i] ? '1' : '0')).join(''),
    }
  const counts = { total_correct: wrong < 0 ? cases.length : wrong, total_testcases: cases.length }
  if (wrong < 0) return { ...base, ...counts, status_code: 10 }
  return { ...base, ...counts, status_code: 11, last_testcase: cases[wrong]!.join('\n'), expected_output: wanted[wrong], code_output: got[wrong] }
}

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })

export function standIn() {
  const asked: { url: string; init: RequestInit }[] = []
  const submitted: string[] = []
  const jobs = new Map<string, { polls: number; verdict: object }>()

  const fetch = async (url: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    const { host, pathname } = new URL(String(url))
    asked.push({ url: String(url), init })
    if (host === 'raw.githubusercontent.com') return new Response('Rating\tID\tTitle\tTitle ZH\tTitle Slug\tContest\tIndex\n1320.4\t104\tQuiet Bridges\t\tquiet-bridges\tmade-up\tQ1\n')

    const headers = new Headers(init.headers)
    const signedIn = headers.get('cookie')?.includes(`LEETCODE_SESSION=${SESSION.session};`) && headers.get('x-csrftoken') === SESSION.csrftoken
    const body = init.body ? JSON.parse(String(init.body)) : {}

    if (pathname === '/graphql/') {
      const { query, variables } = body
      if (query.includes('userStatus')) return json({ data: { userStatus: { isSignedIn: signedIn, username: signedIn ? 'someone' : '', isPremium: signedIn ? false : null } } })
      if (query.includes('userContestRanking')) return json({ data: { userContestRanking: null } })
      if (query.includes('questionList')) {
        const words = (variables.filters.searchKeywords ?? '').toLowerCase()
        const rows = ROWS.filter((one) => one.title.toLowerCase().includes(words)).map((one) => ({ ...one, status: signedIn ? one.status : null }))
        return json({ data: { questionList: { totalNum: rows.length, data: rows.slice(variables.skip, variables.skip + variables.limit) } } })
      }
      const row = ROWS.find((one) => one.titleSlug === variables.slug)
      return json({ data: { question: row ? { ...row, ...DETAIL } : null } })
    }

    if (!signedIn) return json({ detail: 'CSRF verification failed' }, 403)
    const poll = /^\/submissions\/detail\/(.+)\/check\/$/.exec(pathname)
    if (poll) {
      const job = jobs.get(poll[1]!)!
      return json(job.polls++ === 0 ? { state: 'PENDING' } : job.verdict)
    }
    const all = pathname.endsWith('/submit/')
    const id = `${jobs.size + 1}`
    if (all) submitted.push(body.typed_code)
    jobs.set(all ? id : `runcode_${id}`, { polls: 0, verdict: judge(body.typed_code, all ? HIDDEN : body.data_input, all) })
    return json(all ? { submission_id: Number(id) } : { interpret_id: `runcode_${id}`, test_case: body.data_input })
  }
  return { fetch: fetch as typeof globalThis.fetch, asked, submitted }
}
