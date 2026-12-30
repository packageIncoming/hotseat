import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { stringify } from 'yaml'
import { checkReferences, createRunner, createShell, loadPack } from '../src/index.ts'

let root: string
beforeAll(async () => void (root = await mkdtemp(join(tmpdir(), 'hotseat-packs-'))))
afterAll(() => rm(root, { recursive: true, force: true }))

type Folder = Record<string, any>

// A pack whose "program" is a shell script, so these tests don't wait for a compiler.
const good = (): Folder => ({
  'pack.yaml': {
    title: 'Echo',
    type: 'coding',
    difficulty: 'easy',
    minutes: 20,
    statement: 'spoken',
    pair: false,
    key_terms: [],
    opening: 'Hi.',
    closing: 'Bye.',
    stages: ['first', 'second'],
    code: { open: 'answer.sh', build: 'true', run: 'bash answer.sh hello' },
    tests: { build: 'true', run: 'bash tests/run.sh {case}', timeout_seconds: 1 },
  },
  'interviewer.md': 'Echo what you are given.',
  'rubric.yaml': {
    areas: ['a', 'b', 'c'].map((id) => ({ id, name: id, weight: 1, levels: { miss: '0', thin: '1', solid: '2', strong: '3' } })),
  },
  'stages/first.yaml': {
    title: 'First',
    target_minute: 8,
    say: 'Echo it.',
    answers: [{ key: 'spaces', about: 'Spaces', answer: 'Keep them.' }],
    check: { ask: 'Why?', expect: 'Because.' },
    probes: [],
    cases: [
      { name: 'word', try: 'a word' },
      { name: 'spaces', try: 'two words', needs: ['spaces'] },
      { name: 'old_rule', try: 'nothing', until: 'first' },
    ],
  },
  'stages/second.yaml': {
    title: 'Second',
    target_minute: 16,
    say: 'Now again.',
    answers: [{ key: 'later', about: 'Later', answer: 'Yes.' }],
    check: { ask: 'Why?', expect: 'Because.' },
    probes: [],
    cases: [{ name: 'again', try: 'it twice' }],
  },
  'files/answer.sh': 'echo\n',
  'reference/first/answer.sh': 'echo "$1"\n',
  'reference/second/answer.sh': 'echo "$1"\n',
  'tests/run.sh': 'got=$(bash answer.sh "$1"); [ "$got" = "$1" ] || { echo "expected $1, got $got"; exit 1; }\n',
})

async function write(folder: Folder): Promise<string> {
  const dir = await mkdtemp(join(root, 'pack-'))
  for (const [path, content] of Object.entries(folder)) {
    await mkdir(dirname(join(dir, path)), { recursive: true })
    await writeFile(join(dir, path), typeof content === 'string' || Buffer.isBuffer(content) ? content : stringify(content))
  }
  return dir
}

async function loaded(folder: Folder) {
  const result = await loadPack(await write(folder))
  if (!result.ok) throw new Error(result.problems.join('\n'))
  return result.pack
}

test('the warm-up pack loads and its own solutions pass every hidden case', { timeout: 60_000 }, async () => {
  const result = await loadPack(join(import.meta.dirname, '../../../packs/warm-up'))
  if (!result.ok) throw new Error(result.problems.join('\n'))
  expect(await checkReferences(result.pack, createShell())).toEqual([])
})

const broken: [reason: string, change: (pack: Folder) => void][] = [
  ['stages/first.yaml: check.ask is missing.', (p) => delete p['stages/first.yaml'].check.ask],
  ['stages/second.yaml is missing, but pack.yaml lists the stage "second".', (p) => delete p['stages/second.yaml']],
  ['stages/third.yaml is not listed under stages in pack.yaml.', (p) => (p['stages/third.yaml'] = p['stages/second.yaml'])],
  ['stages/first.yaml: case "spaces" needs the answer "later", which belongs to a later stage (second).', (p) => (p['stages/first.yaml'].cases[1].needs = ['later'])],
  ['stages/second.yaml: case "again" has until: first, a stage before its own.', (p) => (p['stages/second.yaml'].cases[0].until = 'first')],
  ['stages/second.yaml: target_minute is 30, past the end of the interview (20 minutes).', (p) => (p['stages/second.yaml'].target_minute = 30)],
  ['stages/first.yaml: statement is missing, and pack.yaml says the statement is shown.', (p) => (p['pack.yaml'].statement = 'shown')],
  ['A technical pack has no test cases. Remove cases from its stages.', (p) => (p['pack.yaml'].type = 'technical')],
  ['pack.yaml: code.open is main.cpp, which is not in files/.', (p) => (p['pack.yaml'].code.open = 'main.cpp')],
  ['files/logo is not a text file. Only UTF-8 text is allowed there.', (p) => (p['files/logo'] = Buffer.from([1, 0, 2]))],
  ['notes.txt does not belong at the top of a pack.', (p) => (p['notes.txt'] = 'x')],
  ['reference/second/ is missing. It must solve everything up to the stage "second".', (p) => delete p['reference/second/answer.sh']],
]

test.for(broken)('refuses a pack: %s', async ([reason, change]) => {
  const folder = good()
  change(folder)
  const result = await loadPack(await write(folder))
  expect(result.ok ? [] : result.problems).toContain(reason)
})

test('refuses a pack whose own solution fails a hidden case', async () => {
  const pack = await loaded({ ...good(), 'reference/second/answer.sh': 'echo wrong\n' })
  const problems = await checkReferences(pack, createShell())
  expect(problems).toContain('reference/second does not pass the case "again": exit code 1\nexpected again, got wrong')
})

test('a crash or a hang fails its own case and no other', async () => {
  const runner = await createRunner(await loaded(good()), createShell())
  const answer = 'case $1 in word) kill -SEGV $PPID ;; old_rule) sleep 60 ;; esac\necho "$1"\n'
  const { built, cases } = await runner.test({ 'answer.sh': answer }, 'first', new Set(['spaces']))
  await runner.dispose()
  expect(built).toBe(true)
  expect(Object.fromEntries(cases.map((c) => [c.name, c.status]))).toEqual({ word: 'fail', spaces: 'pass', old_rule: 'fail' })
  expect(cases.find((c) => c.name === 'word')?.detail).toContain('segmentation fault')
  expect(cases.find((c) => c.name === 'old_rule')?.detail).toContain('timed out')
})

test('a case that depends on an answer nobody gave is skipped, and an outdated case is gone', async () => {
  const runner = await createRunner(await loaded(good()), createShell())
  const { cases } = await runner.test({ 'answer.sh': 'echo "$1"\n' }, 'second', new Set())
  await runner.dispose()
  expect(Object.fromEntries(cases.map((c) => [c.name, c.status]))).toEqual({ word: 'pass', spaces: 'skipped', again: 'pass' })
})

test('the candidate cannot replace the hidden tests', async () => {
  const runner = await createRunner(await loaded(good()), createShell())
  const { cases } = await runner.test({ 'tests/run.sh': 'exit 0\n', './tests/run.sh': 'exit 0\n' }, 'first', new Set())
  await runner.dispose()
  expect(cases.find((c) => c.name === 'word')?.status).toBe('fail')
})
