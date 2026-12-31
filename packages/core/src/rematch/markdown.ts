import { blocks, quote } from '../report/markdown.ts'
import type { Found } from './types.ts'

const COUNT = ['nothing', 'one thing', 'two things', 'three things']
const OUTCOME = { handled: 'You held up.', slipped: 'You slipped.', 'never came up': 'It never came up.' }

export function rematchMarkdown(found: Found[]): string {
  return blocks([
    `## They were after ${COUNT[found.length]}`,
    found.length === 0 && 'They had read your scorecards, but none of your weak points could show in this interview.',
    ...found.flatMap((f) => [`**${f.name}** ${OUTCOME[f.outcome]} ${f.what}`, ...f.evidence.map(quote), f.compared]),
    found.length === 1 && 'The rest of your weak points could not show in this interview.',
  ])
}
