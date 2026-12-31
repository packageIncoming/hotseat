import { expect, test } from 'vitest'
import type { Models, Prompt, Role } from '../src/models/types.ts'
import type { Pack } from '../src/pack/schema.ts'
import { gradeSession } from '../src/report/grade.ts'
import { readAnswer } from '../src/session/assistant.ts'
import { changesIn, placeFor } from '../src/session/changes.ts'
import { applyEdit, textOf, toFile } from '../src/session/code.ts'
import { createSession } from '../src/session/session.ts'
import type { Change, SessionEvent, SessionUpdate } from '../src/session/types.ts'

const START = 'struct Book {\n    int size();\n};\n'

const edit = (path: string, old: string, text: string) => `<edit path="${path}">\n<old>\n${old}\n</old>\n<new>\n${text}\n</new>\n</edit>\n`

async function partsOf(answer: string, size: number) {
  const parts: (string | Awaited<ReturnType<typeof changesIn>>[number])[] = []
  async function* source() {
    for (let at = 0; at < answer.length; at += size) yield answer.slice(at, at + size)
  }
  for await (const part of readAnswer(source())) parts.push(...(typeof part === 'string' ? [part] : changesIn(part, START.split('\n'))))
  return parts
}

test('an answer comes apart into words and changes, however it is cut up on the way', async () => {
  const answer = `Here, with <new> in it:\n#include <new>\n${edit('book.hpp', '    int size();', '    int size() const;')}Done.`
  for (const size of [1, 7, 1000]) {
    const parts = await partsOf(answer, size)
    expect(parts.filter((part) => typeof part === 'string').join('')).toBe('Here, with <new> in it:\n#include <new>\nDone.')
    expect(parts.filter((part) => typeof part !== 'string')).toEqual([
      { path: 'book.hpp', line: 2, was: ['    int size();'], now: ['    int size() const;'], fits: true },
    ])
  }
  await expect(partsOf('Here:\n<edit path="book.hpp">\n<old>\n', 5)).rejects.toThrow()
})

test('changes land in the right place, and lines that were theirs stay theirs', () => {
  const file = toFile('a one\nb two\nc three\nd four\ne five\nf six', 'you')
  const rewrite = { path: 'x', old: ['a one', 'b two', 'c three', 'd four', 'e five', 'f six'], text: ['zero', 'a one', 'if {', '  b two', '}', 'c three', 'd four', 'e five', 'seven'] }
  const changes = changesIn(rewrite, [...file.lines])
  expect(changes).toHaveLength(2)
  for (const change of changes.toReversed()) applyEdit(file, { path: 'x', who: 'assistant', ...placeFor(change, file.lines) })
  expect(textOf(file)).toBe(rewrite.text.join('\n'))
  expect(file.lines.filter((_, i) => file.authors[i] === 'you').map((line) => line.trim())).toEqual(['a one', 'b two', 'c three', 'd four', 'e five'])

  expect(changesIn({ path: 'x', old: ['not there'], text: [] }, file.lines)).toMatchObject([{ fits: false }])
  expect(changesIn({ path: '../x', old: [], text: ['new'] }, undefined)).toMatchObject([{ fits: false }])
  const empty = toFile('', 'you')
  applyEdit(empty, { path: 'x', who: 'assistant', ...placeFor(changesIn({ path: 'x', old: [], text: ['one', 'two'] }, [''])[0]!, ['']) })
  expect(textOf(empty)).toBe('one\ntwo\n')
})

const levels = { miss: 'm', thin: 't', solid: 's', strong: 'x' }
const pack = {
  id: 'book',
  dir: '',
  hash: '',
  meta: {
    title: 'SECRET TITLE',
    type: 'coding',
    difficulty: 'easy',
    minutes: 30,
    statement: 'shown',
    pair: false,
    assistant: true,
    pace: 1,
    key_terms: [],
    opening: 'Hello.',
    closing: 'Bye.',
    stages: ['one'],
    code: { open: 'book.hpp', build: 'true', run: 'true' },
  },
  interviewer: 'SECRET NOTES',
  rubric: { areas: ['prompting', 'reviewing', 'owning'].map((id) => ({ id, name: id, weight: 1, levels })) },
  stages: [{ id: 'one', title: 'One', target_minute: 20, say: 'SECRET RULE.', statement: 'SECRET STATEMENT', answers: [], check: { ask: 'Why?', expect: 'x' }, probes: [], cases: [] }],
  files: { 'book.hpp': START },
} as unknown as Pack

test('the assistant only knows the files and the last run, and what they take from it is on record', async () => {
  const prompts: { role: Role; prompt: Prompt }[] = []
  const events: SessionEvent[] = []
  const updates: SessionUpdate[] = []
  const models: Models = {
    async *stream(role, prompt) {
      prompts.push({ role, prompt: structuredClone(prompt) })
      yield role === 'assistant' ? `Try this.\n\`\`\`cpp\nint spare = 2;\n\`\`\`\n${edit('book.hpp', '    int size();', '    int size() const;\n    void add(int id);')}` : 'silent'
    },
    async json(role, prompt, schema) {
      prompts.push({ role, prompt: structuredClone(prompt) })
      return schema.parse({ notes: [] })
    },
  }
  const session = createSession({
    pack,
    persona: { id: 'plain', name: 'Plain', blurb: '', manner: 'Plain.', pause_seconds: 10, gap_seconds: 90, cuts_in: false, encourages: false, broken_done: 'tell', send_backs: 1 },
    runner: { run: async () => ({ phase: 'run', ok: true, code: 0, output: 'PRINTED THIS', timedOut: false }), test: async () => ({ built: true, buildOutput: '', cases: [] }), dispose: async () => {} },
    models,
    ears: { start: async () => {}, hear() {}, unheard: () => null, stop: async () => {} },
    mouth: { async *speak() {} },
    onEvent: (event) => events.push(event),
    onUpdate: (update) => updates.push(update),
    onUnheard() {},
  })
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20))
  await session.start()
  session.run()
  await settle()
  session.ask('make size const and add an order by id')
  await settle()

  const asked = prompts.find(({ role }) => role === 'assistant')!
  expect(JSON.stringify(asked)).toContain('PRINTED THIS')
  expect(JSON.stringify(asked)).toContain('int size();')
  expect(JSON.stringify(asked)).not.toContain('SECRET')

  const change = updates.flatMap((u) => (u.type === 'assistant' && typeof u.part !== 'string' ? [u.part] : []))[0] as Change
  session.edit({ path: change.path, who: 'assistant', ...placeFor(change, START.split('\n')) })
  session.decide({ id: change.id, how: 'accepted', text: change.now.join('\n') })
  // The second line is pasted from the answer, so it isn't theirs.
  session.edit({ path: 'book.hpp', who: 'you', startLine: 1, startColumn: 1, endLine: 1, endColumn: 1, text: 'int mine = 1;\nint spare = 2;\n' })
  await settle()
  session.leave()

  const code = events.findLast((e) => e.type === 'code')!
  expect(code.text.split('\n').map((line, i) => `${code.authors[i]} ${line.trim()}`).slice(0, 6)).toEqual([
    'you int mine = 1;',
    'assistant int spare = 2;',
    'interviewer struct Book {',
    'assistant int size() const;',
    'assistant void add(int id);',
    'interviewer };',
  ])
  const read = JSON.stringify(prompts.filter(({ role }) => role === 'background').at(-1))
  expect(read).toContain('add an order by id')
  expect(read).toContain('void add(int id);')

  const area = (...evidence: { from: string; quote: string }[]) => ({ level: 'solid', why: 'Because.', evidence })
  const report = await gradeSession({
    pack,
    personaName: 'Plain',
    events,
    models: {
      ...models,
      json: async (_role, _prompt, schema) =>
        schema.parse({
          areas: {
            prompting: area({ from: 'q1', quote: 'add an order by id' }),
            reviewing: area({ from: change.id, quote: 'void add(int id);' }),
            owning: area({ from: code.id, quote: 'void add(int id);' }),
          },
          bugs: [],
          asked: [],
          fix: '',
          summary: '',
        }),
    },
  })
  expect(report.areas.map(({ evidence }) => evidence.map((e) => e.assistant))).toEqual([['asked'], ['taken'], []])
  expect(report.areas.map(({ level }) => level)).toEqual(['solid', 'solid', 'miss'])
  expect(report.written).toContain('1 line by you and 3 by the assistant')
})
