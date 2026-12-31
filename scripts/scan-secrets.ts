import { execFileSync } from 'node:child_process'
import { SECRETS } from '../packages/core/src/repo/secrets.ts'

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 })

// Real packs stay private. These are the ones that come with the app, the same list as in .gitignore.
const PRIVATE_FILES =
  /(^|\/)(\.env[^/]*|keys[^/]*\.json|(interview|leetcode)\.bin|events\.jsonl|transcript\.md|report\.(md|json)|(patterns|rematch|onsite|scorecard|plan|paid|unheard)\.json|recording\.ogg|unheard\.pcm|leetcode(-problems)?\.json)$|^packs\/(?!(warm-up|first-questions|front-of-house|it-went-wrong|nobody-asked|one-project|the-whole-round|two-ways|small-numbers|the-busy-hour|the-other-end)\/)/

const problems: string[] = []
for (const path of git('diff', '--cached', '--name-only', '--diff-filter=d', '-z').split('\0').filter(Boolean)) {
  if (PRIVATE_FILES.test(path)) problems.push(`${path}: this file should never be in the repo`)
  // PowerShell's > writes UTF-16, which puts a zero byte after every letter.
  const text = git('show', `:${path}`).replaceAll('\0', '')
  for (const [what, pattern] of SECRETS) if (pattern.test(text)) problems.push(`${path}: contains what looks like ${what}`)
}

if (problems.length) {
  console.error(`Commit stopped.\n${problems.join('\n')}`)
  process.exit(1)
}
