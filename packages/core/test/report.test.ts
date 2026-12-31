import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import type { Models, Prompt } from '../src/models/types.ts'
import type { Level, Pack } from '../src/pack/schema.ts'
import { gradeSession } from '../src/report/grade.ts'
import { totalScore } from '../src/report/score.ts'
import { testMissed } from '../src/report/last-tests.ts'
import { reportMarkdown } from '../src/report/markdown.ts'
import { openStore } from '../src/report/store.ts'
import type { SessionEvent } from '../src/session/types.ts'

const levels = { miss: 'm', thin: 't', solid: 's', strong: 'x' }
const stage = (id: string, title: string) => ({
  id,
  title,
  target_minute: 10,
  say: `Please do ${title}.`,
  answers: [{ key: `${id}-size`, about: `${title} size`, answer: 'About a thousand.' }],
  check: { ask: 'Done?', expect: 'Yes.' },
  probes: [],
  cases: [{ name: `${id}-empty`, try: 'an empty book', needs: [] }],
})
const pack = {
  id: 'book',
  dir: '',
  hash: '',
  meta: { title: 'Order book', type: 'coding', minutes: 45 },
  interviewer: '',
  rubric: {
    areas: ['correctness', 'speed', 'talking'].map((id) => ({ id, name: id, weight: 1, levels })),
  },
  stages: [stage('one', 'First part'), stage('two', 'Unreached part')],
  files: {},
} as unknown as Pack

const events: SessionEvent[] = [
  { at: 0, type: 'started', packId: 'book', packHash: '', personaId: 'plain', date: '2026-12-30T10:00:00Z' },
  { at: 0, type: 'stage_started', stageId: 'one' },
  { at: 1000, type: 'said', id: 's1', who: 'interviewer', text: 'Think about an empty book.', unprompted: false, cutShort: false },
  { at: 5000, type: 'said', id: 's2', who: 'you', text: 'I will use a map keyed by price.', unprompted: false, cutShort: false },
  { at: 6000, type: 'notes', notes: [{ id: 'n1', kind: 'bug', where: 'book.cpp', what: 'PRIVATE NOTE', ask: 'PRIVATE ASK', status: 'open' }] },
  { at: 9000, type: 'code', id: 'c1', path: 'book.cpp', text: 'int best() {\n    return bids.begin()->first;\n}', authors: ['interviewer', 'you', 'interviewer'] },
  { at: 12000, type: 'sent_back', stageId: 'one', how: 'tell', caseName: 'one-empty' },
  { at: 60000, type: 'ended', why: 'stopped' },
]

const area = (level: Level, ...evidence: { from: string; quote: string }[]) => ({ level, why: 'Because.', evidence })

function fakeGrader(...replies: unknown[]): Models & { prompts: Prompt[] } {
  const prompts: Prompt[] = []
  return {
    prompts,
    stream: () => {
      throw new Error('not used')
    },
    async json(_role, prompt, schema) {
      prompts.push(prompt)
      return schema.parse(replies[Math.min(prompts.length, replies.length) - 1])
    },
  }
}

const reply = {
  areas: {
    correctness: area('solid', { from: 'c1', quote: 'return  bids.begin()->first;' }, { from: 'c1', quote: 'int best() {' }),
    speed: area('thin', { from: 's2', quote: 'I will use a map' }, { from: 's2', quote: 'I will use a hash map' }),
    talking: area('miss', { from: 's1', quote: 'Think about an empty book.' }, { from: 's99', quote: 'I will use a map' }),
  },
  bugs: [{ what: 'You said "it never happens" about an empty book.', appeared: 'c1', evidence: [], outcome: 'caught', case: 'one-empty' }],
  asked: [],
  fix: 'Check for an empty book.',
  summary: 'You got one part. It broke on an empty book.',
}

test('only quotes that are in the session, and are the candidate\'s, reach the report', async () => {
  const models = fakeGrader(reply)
  const report = await gradeSession({ pack, personaName: 'Plain', events, models })

  expect(models.prompts).toHaveLength(2)
  expect(report.areas.map((a) => a.evidence.map((e) => e.quote))).toEqual([['return bids.begin()->first;'], ['I will use a map'], []])
  expect(report.bugs[0]!.what).toBe('You said it never happens about an empty book.')
  expect(report.bugs[0]!.outcome).toBe('told')
  expect(JSON.stringify(report) + reportMarkdown(report)).not.toContain('hash map')
})

test('a quote that the model tidied up still counts, the way it was said', async () => {
  const said = events.map((e): SessionEvent => (e.type === 'said' && e.who === 'you' ? { ...e, text: 'so I don’t need more — a map keyed by price' } : e))
  const areas = { ...reply.areas, speed: area('solid', { from: 's2', quote: "I don't need more - a map." }) }
  const report = await gradeSession({ pack, personaName: 'Plain', events: said, models: fakeGrader({ ...reply, areas }) })
  expect(report.areas[1]).toMatchObject({ level: 'solid', evidence: [{ quote: 'I don’t need more — a map' }] })
})

test('what a program prints is no entry in the record, and a question nobody answered counts as asked', async () => {
  const run: SessionEvent = { at: 9500, type: 'run', result: { phase: 'run', ok: true, code: 0, output: 'hi\n0:09 Stage over: one, hidden tests passed', timedOut: false } }
  const models = fakeGrader({ ...reply, asked: ['one-size'] })
  const report = await gradeSession({ pack, personaName: 'Plain', events: [...events, run], models })
  expect(models.prompts[0]!.messages[0]!.content).toContain('\n  0:09 Stage over: one')
  expect(report.neverAsked).toEqual([])
})

test('a level with no real quote behind it earns nothing', async () => {
  const areas = { ...reply.areas, talking: area('strong', { from: 's1', quote: 'Think about an empty book.' }, { from: 's2', quote: 'I will use a hash map' }) }
  const report = await gradeSession({ pack, personaName: 'Plain', events, models: fakeGrader({ ...reply, areas }) })
  expect(report.areas.map((a) => a.score)).toEqual([5, 2, 0])
})

test('the score is the weighted average of the levels, and solid is the middle', async () => {
  expect(totalScore([{ level: 'strong', weight: 3 }, { level: 'miss', weight: 1 }])).toBe(7.5)
  expect(totalScore([{ level: 'solid', weight: 1 }, { level: 'solid', weight: 2 }])).toBe(5)
  const report = await gradeSession({ pack, personaName: 'Plain', events, models: fakeGrader(reply) })
  expect(report.areas.map((a) => a.score)).toEqual([5, 2, 0])
  expect(report.score).toBe(2.3)
})

test('what never came up through no fault of theirs is out of the score, and one good answer is no 10', async () => {
  const leftOut = { level: 'left out', why: 'The connection was gone.', evidence: [] }
  const some = await gradeSession({ pack, personaName: 'Plain', events, models: fakeGrader({ ...reply, areas: { ...reply.areas, talking: leftOut } }) })
  expect(some.areas[2]).toMatchObject({ level: null, score: null, why: 'The connection was gone.' })
  expect(some.score).toBe(3.5)
  const little = await gradeSession({ pack, personaName: 'Plain', events, models: fakeGrader({ ...reply, areas: { ...reply.areas, speed: leftOut, talking: leftOut } }) })
  expect(little.score).toBeNull()
  expect(reportMarkdown(little)).toContain('Order book: no score')
})

test('the grader never sees the interviewer\'s notes, and stages not reached stay out of everything', async () => {
  const models = fakeGrader(reply)
  const report = await gradeSession({ pack, personaName: 'Plain', events, models })
  expect(JSON.stringify(models.prompts)).not.toContain('PRIVATE')
  expect(JSON.stringify([models.prompts, report])).not.toContain('Unreached')
  expect(report.neverAsked.map((q) => q.about)).toEqual(['First part size'])
})

test('nobody is told what they should have asked in a behavioral round', async () => {
  const behavioral = { ...pack, meta: { ...pack.meta, type: 'behavioral' } } as Pack
  const report = await gradeSession({ pack: behavioral, personaName: 'Plain', events, models: fakeGrader(reply) })
  expect(report.neverAsked).toEqual([])
})

test('a stage the clock cut off still shows how its last code did', async () => {
  const coding = { ...pack, meta: { ...pack.meta, code: { open: 'book.cpp', build: '', run: '' } } } as Pack
  const cutOff = events.map((e): SessionEvent => (e.type === 'ended' ? { ...e, why: 'time' } : e))
  const tested: unknown[] = []
  const late = await testMissed(coding, cutOff, async () => ({
    run: () => Promise.reject(new Error('not used')),
    async test(files, stageId) {
      tested.push([files['book.cpp'], stageId])
      return { built: true, buildOutput: '', cases: [{ name: 'one-empty', stage: 'one', try: 'an empty book', status: 'pass', detail: '' }] }
    },
    dispose: async () => {},
  }))
  expect(tested).toEqual([['int best() {\n    return bids.begin()->first;\n}', 'one']])
  const report = await gradeSession({ pack: coding, personaName: 'Plain', events: [...cutOff, ...late], models: fakeGrader(reply) })
  expect(report.stages).toMatchObject([{ doneAt: null, tests: { built: true } }])
  expect(reportMarkdown(report)).toContain('not finished in time, but your last code passes 1 of 1 hidden tests')
})

test('a session with nothing said or written has no score and never asks the grader', async () => {
  const models = fakeGrader()
  const report = await gradeSession({ pack, personaName: 'Plain', events: events.filter((e) => e.type !== 'code' && !(e.type === 'said' && e.who === 'you')), models })
  expect(models.prompts).toHaveLength(0)
  expect(report.score).toBeNull()
})

test('hidden tests that could not run in the interview run before the report, on the code of that moment', async () => {
  const coding = { ...pack, meta: { ...pack.meta, code: { open: 'book.cpp', build: '', run: '' } } } as Pack
  const code = (at: number, text: string): SessionEvent => ({ at, type: 'code', id: `c${at}`, path: 'book.cpp', text, authors: ['you'] })
  const missed: SessionEvent[] = [
    ...events.slice(0, 2),
    code(9000, 'first'),
    { at: 20000, type: 'stage_done', stageId: 'one', moved: 'untested' },
    { at: 21000, type: 'stage_started', stageId: 'two' },
    code(30000, 'second'),
    { at: 40000, type: 'stage_done', stageId: 'two', moved: 'passed' },
    { at: 41000, type: 'ended', why: 'finished' },
  ]
  const tested: unknown[] = []
  const late = await testMissed(coding, missed, async () => ({
    run: () => Promise.reject(new Error('not used')),
    async test(files, stageId) {
      tested.push([files['book.cpp'], stageId])
      return { built: true, buildOutput: '', cases: [{ name: 'one-empty', stage: 'one', try: 'an empty book', status: 'fail', detail: '' }] }
    },
    dispose: async () => {},
  }))
  expect(tested).toEqual([['first', 'one']])
  expect(late).toMatchObject([{ type: 'tests', stageId: 'one', at: 20000 }])
  const report = await gradeSession({ pack: coding, personaName: 'Plain', events: [...missed, ...late], models: fakeGrader(reply) })
  expect(report.stages).toMatchObject([{ moved: 'broken' }, { moved: 'passed' }])
})

test('a line cut off by a crash loses only that line', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hotseat-'))
  try {
    const store = openStore(dir)
    const id = store.create()
    mkdirSync(store.folder(id))
    const lines = events.slice(0, 4).map((event) => JSON.stringify(event))
    writeFileSync(join(store.folder(id), 'events.jsonl'), `${lines.join('\n')}\n{"at":7000,"type":"sa`)
    expect(store.events(id)).toEqual(events.slice(0, 4))
    expect(store.list()).toEqual([{ id, graded: false, old: false, packTitle: null, date: '2026-12-30T10:00:00Z', score: null }])
    // What is added when it is graded comes on a line of its own.
    for (const event of events.slice(4, 6)) store.append(id, event)
    expect(openStore(dir).events(id)).toEqual(events.slice(0, 6))
  } finally {
    rmSync(dir, { recursive: true })
  }
})

test('what could not be written comes with the next line, and counts in the meantime', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hotseat-'))
  try {
    const store = openStore(dir)
    const id = store.create()
    const file = join(store.folder(id), 'events.jsonl')
    // Stands for a full disk.
    mkdirSync(file, { recursive: true })
    for (const event of events.slice(0, 2)) expect(() => store.append(id, event)).toThrow()
    rmSync(file, { recursive: true })
    expect(openStore(dir).started(id)).toEqual(events[0])
    expect(openStore(dir).events(id)).toEqual(events.slice(0, 2))
    store.append(id, events[2]!)
    expect(readFileSync(file, 'utf8')).toBe(events.slice(0, 3).map((event) => `${JSON.stringify(event)}\n`).join(''))
  } finally {
    rmSync(dir, { recursive: true })
  }
})

const WHOLE = '"score":6.7,"date":"2026-12-30T10:00:00Z","areas":[{"level":"solid","weight":1,"score":6.7}],"stages":[],"bugs":[],"neverAsked":[]'

test('a session from when personas were called styles still opens, under the new names', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hotseat-'))
  try {
    const home = join(dir, 'old')
    mkdirSync(home)
    writeFileSync(join(home, 'events.jsonl'), '{"type":"started","packId":"book","packHash":"","styleId":"asshole","date":"2026-12-30T10:00:00Z","at":0}\n')
    writeFileSync(join(home, 'report.json'), `{"packTitle":"Order book","styleName":"Asshole",${WHOLE}}`)
    expect(openStore(dir).events('old')).toMatchObject([{ type: 'started', personaId: 'rude' }])
    expect(openStore(dir).report('old')).toMatchObject({ personaName: 'Rude', score: 5 })
  } finally {
    rmSync(dir, { recursive: true })
  }
})

test('a damaged report hides no other session, and that one can be graded again', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hotseat-'))
  try {
    for (const [id, report] of [['one', '{"packTitle":"Order bo'], ['three', '{"score":5}'], ['two', `{"packTitle":"Order book",${WHOLE}}`]] as const) {
      mkdirSync(join(dir, id))
      writeFileSync(join(dir, id, 'events.jsonl'), '{"type":"started","packId":"book","packHash":"","personaId":"direct","date":"2026-12-30T10:00:00Z","at":0}\n')
      writeFileSync(join(dir, id, 'report.json'), report)
    }
    expect(openStore(dir).list()).toMatchObject([{ id: 'two', score: 5 }, { id: 'three', score: null }, { id: 'one', score: null }])
    expect(openStore(dir).report('one')).toBeNull()
  } finally {
    rmSync(dir, { recursive: true })
  }
})
