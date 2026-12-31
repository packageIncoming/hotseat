import type { Draw, Filter, Problem, Setup } from '@hotseat/core'
import type { Api } from './api.ts'

export type LeetcodeAccount =
  | { session: 'none' }
  | { session: 'expired'; username: string }
  | { session: 'on'; username: string; premium: boolean }
  // LeetCode couldn't say if it still works, and `problem` is why.
  | { session: 'unchecked'; username: string; problem: string }

export type LeetcodeList = {
  total: number
  // The ones interviews ask about most first, then by name. `count` is how many problems have it.
  topics: { slug: string; name: string; count: number }[]
  fetchedAt: string
}

// `window.hotseat.leetcode`. The session goes in and never comes back out.
export type LeetcodeApi = {
  account(): Promise<LeetcodeAccount>
  // Saved only if LeetCode says that it is signed in.
  connect(session: string, csrftoken: string): Promise<LeetcodeAccount>
  // Forgets the session. What was done stays.
  disconnect(): Promise<void>
  // LeetCode wouldn't run or check their code, because the session has run out.
  onSignedOut(listener: () => void): () => void
  // Fetching it takes about a minute, once a week. `again` does it now.
  list(again: boolean): Promise<LeetcodeList>
  onListing(listener: (so: { got: number; total: number }) => void): () => void
  // How many problems fit.
  count(filter: Filter): Promise<number>
  // By number, name or link, best match first. `status` counts what was done here too.
  find(query: string): Promise<Problem[]>
  // Takes a minute or so, most of it working out what to ask. A drawn problem stays a secret: the
  // card has no title. A null persona is a surprise too.
  open(which: { slug: string } | { filter: Filter; draw: Draw }, setup: Setup, personaId: string | null, rematch: boolean): ReturnType<Api['open']>
  // The problem of a graded session, for the report. Null if it wasn't one of LeetCode's.
  problemOf(sessionId: string): Promise<Problem | null>
  // In the person's browser.
  showProblem(slug: string): Promise<void>
}
