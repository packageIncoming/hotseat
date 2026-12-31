import type { PackMeta, Pack } from '../pack/schema.ts'

// One problem as it stands in LeetCode's list. The text of a problem is only fetched for an interview.
export type Problem = {
  slug: string
  // The number people know it by. `questionId` is the one LeetCode's own requests want.
  number: string
  questionId: string
  title: string
  difficulty: 'Easy' | 'Medium' | 'Hard'
  // Out of 100.
  acceptance: number
  // LeetCode's own names, like "hash-table".
  topics: string[]
  premium: boolean
  // The person's own standing on LeetCode.
  status: 'solved' | 'tried' | null
  // How hard it is, on the scale of LeetCode's contest ratings. Measured in a contest, or guessed
  // from the difficulty and the acceptance rate.
  rating: number
  measured: boolean
}

export type ProblemList = {
  problems: Problem[]
  // How LeetCode writes each topic, by its short name.
  topicNames: Record<string, string>
  // From the person's LeetCode profile. Null without a contest.
  contestRating: number | null
  // ISO date.
  fetchedAt: string
}

export type Filter = {
  // By their short names. Any one of them will do, and none means all topics.
  topics: string[]
  // Empty means all three.
  difficulties: Problem['difficulty'][]
  // Out of 100, both ends included.
  acceptance: { from: number; to: number }
  // Null leaves that end open.
  rating: { from: number | null; to: number | null }
  // `new`: not solved on LeetCode, and never had here. `tried`: tried in either place, solved in neither.
  status: 'new' | 'tried' | 'solved' | 'any'
}

// `any`: each one that fits is as likely. `need`: what Chops does. A problem they failed comes back
// after a few days, otherwise it is the topic they need most, and a problem near their level in it.
export type Draw = 'any' | 'need'

// Named after LeetCode's own names for them.
export type LeetcodeLanguage = 'cpp' | 'python3' | 'java' | 'golang' | 'rust' | 'javascript'

export type Setup = {
  language: LeetcodeLanguage
  // Null goes by the difficulty.
  minutes: number | null
  statement: PackMeta['statement'] | null
}

// All that is kept of a LeetCode interview besides its events, as leetcode.json in the session's folder.
export type LeetcodeRecord = {
  problem: Problem
  // The topic it counts for.
  topic: string
  language: LeetcodeLanguage
  // What the code is called with, one name for each line of an input. Empty if nobody knows.
  inputNames: string[]
  pack: Pack
}

// How one interview went, the way Chops counts it.
export type Attempt = {
  problem: Problem
  topic: string
  at: number
  minutes: number
  // Skipped: nothing was ever run or handed in.
  result: 'solved' | 'failed' | 'skipped'
  tooSlow: boolean
}
