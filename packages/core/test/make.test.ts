import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { stringify } from 'yaml'
import { createShell, DEFAULT_MODELS, keepPaid, loadPack, makePack, type Models, type PackRequest, type Paid } from '../src/index.ts'

let root: string
let packsDir: string
beforeAll(async () => void (root = await mkdtemp(join(tmpdir(), 'hotseat-make-'))))
beforeEach(async () => void (packsDir = join(await mkdtemp(join(root, 'home-')), 'packs')))
afterAll(() => rm(root, { recursive: true, force: true }))

const request: PackRequest = {
  type: 'coding',
  statement: 'spoken',
  pair: false,
  language: null,
  minutes: 20,
  difficulty: 'easy',
  about: 'repeating things',
}

const stage = {
  title: 'Repeat it',
  target_minute: 15,
  say: 'Give back the word you get.',
  answers: [{ key: 'spaces', about: 'Spaces', answer: 'Keep them.' }],
  check: { ask: 'What about an empty one?', expect: 'An empty line.' },
  probes: [],
  cases: [{ name: 'word', try: 'one word' }, { name: 'gap', try: 'two spaces in a row', needs: ['spaces'] }],
}

// The program is a shell script, so that nothing waits for a compiler.
const good: Record<string, string> = {
  'interviewer.md': 'Repeat what you are given.',
  'files/answer.sh': 'echo\n',
  'reference/only/answer.sh': 'echo "$1"\n',
  'wrong/only/squeezes/answer.sh': 'echo $1\n',
  'wrong/only/first-word/answer.sh': 'echo "${1%% *}"\n',
  'pack.yaml': stringify({
    title: 'Parrot',
    type: 'coding',
    difficulty: 'easy',
    minutes: 20,
    statement: 'spoken',
    pair: false,
    key_terms: [],
    opening: 'Hi.',
    closing: 'Bye.',
    stages: ['only'],
    code: { open: 'answer.sh', build: 'true', run: 'bash answer.sh hello' },
    tests: { build: 'true', run: 'bash tests/run.sh {case}', timeout_seconds: 2 },
  }),
  'stages/only.yaml': stringify(stage),
  'rubric.yaml': stringify({
    areas: ['a', 'b', 'c'].map((id) => ({ id, name: id, weight: 1, levels: { miss: '0', thin: '1', solid: '2', strong: '3' } })),
  }),
  'tests/run.sh': '[ $1 = word ] && in=hello || in="a  b"\ngot=$(bash answer.sh "$in"); [ "$got" = "$in" ] || { echo "expected $in, got $got"; exit 1; }\n',
}

type Sent = { path: string; content: string | null; next: string | null }[]
const send = (files: Record<string, string | null>, next: string | null = null): Sent =>
  Object.entries(files).map(([path, content], i, all) => ({ path, content, next: all[i + 1]?.[0] ?? next }))

// Answers like the model would: one reply for each entry, and nothing to add when it reads the pack cold.
function scripted(replies: (Sent | (() => Sent))[]) {
  const heard: string[] = []
  const models = {
    json: async (_role: string, prompt: { messages: { content: string }[] }) => {
      heard.push(prompt.messages.at(-1)!.content)
      if (prompt.messages[0]!.content.includes('The pack:')) return { findings: [] }
      const reply = replies.length > 1 ? replies.shift()! : replies[0]!
      return { files: typeof reply === 'function' ? reply() : reply }
    },
  } as unknown as Models
  return { models, heard }
}

const make = (models: Models, signal = new AbortController().signal) =>
  makePack({ request, models, shell: createShell(), packsDir, onStep: () => {}, signal })

test('makes a pack that loads, under a name nobody has, and clears what a crash left', async () => {
  await mkdir(join(packsDir, 'Parrot'), { recursive: true })
  await mkdir(join(packsDir, '.making-crashed'))
  const { models } = scripted([send(good), send({}), send({})])
  const made = await make(models)
  expect(made).toEqual({ ok: true, id: 'parrot-2', dir: join(packsDir, 'parrot-2') })
  expect((await loadPack(join(packsDir, 'parrot-2'))).ok).toBe(true)
  expect((await readdir(packsDir)).sort()).toEqual(['Parrot', 'parrot-2'])
})

const mistakes: [what: string, path: string, bad: string, told: string][] = [
  ['a missing field', 'stages/only.yaml', stringify({ ...stage, check: { ask: 'Why?' } }), 'check.expect is missing'],
  ['the wrong length', 'pack.yaml', good['pack.yaml']!.replace('minutes: 20', 'minutes: 60'), 'minutes is 60, but 20 was asked for'],
  ['a solution that fails its own tests', 'reference/only/answer.sh', 'echo no\n', 'reference/only does not pass the case "word"'],
  ['a wrong solution that no test catches', 'wrong/only/squeezes/answer.sh', 'echo "$1"\n', 'wrong/only/squeezes/ passes every case'],
]

test.for(mistakes)('sends back %s, and takes the corrected file', async ([, path, bad, told]) => {
  const { models, heard } = scripted([send({ ...good, [path]: bad }), send({}), send({}), send({ [path]: good[path]! })])
  expect((await make(models)).ok).toBe(true)
  expect(heard[3]).toContain(told)
})

test('goes on where a long reply stopped, and never writes outside its own folder', async () => {
  const { 'rubric.yaml': rubric, ...rest } = good
  const { models, heard } = scripted([
    send(rest, 'rubric.yaml'),
    send({ 'rubric.yaml': rubric!, '../escaped.txt': 'x', 'files/../../../escaped.txt': 'x', '/tmp/escaped.txt': 'x' }),
    send({}),
    send({}),
    send({}),
  ])
  expect((await make(models)).ok).toBe(true)
  expect(heard[1]).toContain('rubric.yaml')
  expect(await readdir(packsDir)).toEqual(['parrot'])
  expect(await readdir(join(packsDir, '..'))).toEqual(['packs'])
})

test('gives up on a pack that stays broken, says nothing about it, and leaves nothing behind', { timeout: 240_000 }, async () => {
  const { models } = scripted([send({ ...good, 'reference/only/answer.sh': 'echo no\n' }), send({})])
  const made = await make(models)
  expect(made.ok).toBe(false)
  expect(made.ok || made.reason).not.toMatch(/only|word|answer\.sh|expected/)
  expect(await readdir(packsDir)).toEqual([])
})

test('keeps an interview that passes everything when the last reading comes to nothing', async () => {
  const { models } = scripted([send(good), send({}), send({})])
  const json = models.json as (role: string, prompt: { messages: { content: string }[] }) => Promise<unknown>
  const failing = { json: (role: string, prompt: Parameters<typeof json>[1]) => (prompt.messages[0]!.content.includes('The pack:') ? Promise.reject(new Error('No credit.')) : json(role, prompt)) }
  expect(await make(failing as unknown as Models)).toMatchObject({ ok: true, id: 'parrot', rough: true })
  expect((await loadPack(join(packsDir, 'parrot'))).ok).toBe(true)
})

test('leaves nothing behind when it is stopped in the middle', async () => {
  const stop = new AbortController()
  const { models } = scripted([send(good), () => (stop.abort(), send({}))])
  expect(await make(models, stop.signal)).toEqual({ ok: false, reason: 'Stopped. Nothing was added.' })
  expect(await readdir(packsDir)).toEqual([])
})

test('goes on from what was paid for when the credit runs out in the middle', async () => {
  // Writes a new object each time, as if it had been read from a file.
  let saved = '{}'
  const once = async (replies: Parameters<typeof scripted>[0]) => {
    const { models, heard } = scripted(replies)
    const kept = keepPaid(models, DEFAULT_MODELS, JSON.parse(saved) as Paid, (paid) => (saved = JSON.stringify(paid)))
    return { made: await make(kept.models), brokeOff: kept.brokeOff(), asked: heard.length }
  }
  const empty = () => {
    throw new Error('Out of credit.')
  }
  const bad = { ...good, 'reference/only/answer.sh': 'echo no\n' }
  expect(await once([send(bad), send({}), send({}), empty])).toMatchObject({ made: { ok: false, reason: 'Out of credit.' }, brokeOff: true, asked: 4 })
  // The correction that it broke off at, and the reading at the end.
  expect(await once([send({ 'reference/only/answer.sh': good['reference/only/answer.sh']! })])).toMatchObject({ made: { ok: true }, asked: 2 })
})
