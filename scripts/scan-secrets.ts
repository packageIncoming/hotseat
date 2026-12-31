import { execFileSync } from 'node:child_process'

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 })

const SECRETS: [string, RegExp][] = [
  ['an Anthropic key', /sk-ant-[\w-]{20,}/],
  ['an ElevenLabs key', /\bsk_[0-9a-f]{40,}\b/],
  ['a GitHub token', /\b(gh[pousr]_\w{30,}|github_pat_\w{30,})\b/],
  ['a LeetCode session', /\beyJ[\w-]{20,}\.eyJ[\w-]{20,}\.[\w-]{20,}/],
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
]

// Real packs stay private. These are the ones that come with the app, the same list as in .gitignore.
const PRIVATE_FILES =
  /(^|\/)(\.env[^/]*|keys\.json|events\.jsonl|transcript\.md|report\.(md|json)|patterns\.json|leetcode(-problems)?\.json)$|^packs\/(?!(warm-up|first-questions|it-went-wrong|nobody-asked|one-project|the-whole-round|two-ways)\/)/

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
