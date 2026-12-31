import type { Draw, Filter, LeetcodeLanguage, Problem, Setup } from '@hotseat/core'

export const LANGUAGES: Record<LeetcodeLanguage, string> = {
  cpp: 'C++',
  python3: 'Python',
  java: 'Java',
  golang: 'Go',
  rust: 'Rust',
  javascript: 'JavaScript',
}

export const LENGTHS = [20, 30, 45, 60]

// What an interview gets when no length is picked.
export const USUAL: Record<Problem['difficulty'], number> = { Easy: 25, Medium: 40, Hard: 55 }

export type By = 'find' | 'draw'

// What stays from one visit to the next.
export type Kept = { by: By; filter: Filter; draw: Draw; setup: Setup }

const FIRST: Kept = {
  by: 'find',
  filter: { topics: [], difficulties: [], acceptance: { from: 0, to: 100 }, rating: { from: null, to: null }, status: 'new' },
  draw: 'any',
  setup: { language: 'cpp', minutes: null, statement: null },
}

export const lastKept = (): Kept => ({ ...FIRST, ...JSON.parse(localStorage.getItem('leetcode-choices') ?? '{}') })

export const keep = (kept: Kept) => localStorage.setItem('leetcode-choices', JSON.stringify(kept))

export const count = (n: number) => n.toLocaleString('en-US')

export const topicName = (slug: string) => {
  const words = slug.replaceAll('-', ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}
