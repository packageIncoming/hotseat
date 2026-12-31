import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import type { Models } from '../src/models/types.ts'
import { progressFrom } from '../src/progress/count.ts'
import { readPatterns } from '../src/progress/read.ts'
import { weakPointAsRequest } from '../src/progress/request.ts'
import type { Pattern } from '../src/progress/types.ts'
import { openStore } from '../src/report/store.ts'
import type { Bug, Evidence, Report } from '../src/report/types.ts'

const words = (from: string, quote: string): Evidence => ({ from, at: 1000, kind: 'words', quote })
const bug = (what: string, outcome: Bug['outcome'], ...evidence: Evidence[]): Bug => ({ what, at: 1000, outcome, evidence })

const report: Report = {
  packTitle: 'Order book',
  personaName: 'Direct',
  date: '2027-01-02T10:00:00.000Z',
  minutes: 40,
  why: 'time',
  score: 3.3,
  summary: 'One. Two.',
  areas: [{ id: 'testing', name: 'Testing', weight: 1, level: 'thin', score: 3.3, why: 'One run.', evidence: [words('s1', 'that works, done')] }],
  stages: [],
  bugs: [bug('The total is an int.', 'told', words('s2', 'oh that gets big')), bug('Missed an empty book.', 'caught', words('s3', 'it is empty here'))],
  neverAsked: [{ stage: 'One', about: 'How large it gets', answer: 'Very.' }],
  fix: 'Try the largest input.',
}

const answer = (new_name: string | null, outcome: Pattern['outcome'], marks: string[], known: string | null = null) => ({
  what: `What happened with ${new_name ?? known}.`,
  marks,
  outcome,
  known,
  new_name,
  kind: 'habit',
})

function scripted(...patterns: unknown[]): Models & { calls: number } {
  return {
    calls: 0,
    stream: () => {
      throw new Error('not used')
    },
    async json(_role, _prompt, schema) {
      this.calls++
      return schema.parse({ patterns })
    },
  }
}

test('a pattern stands on what the report holds, or it is dropped', async () => {
  const models = scripted(
    answer('Trying edge cases', 'slipped', ['A1.1', 'F1']),
    answer('Asking about sizes', 'slipped', ['N1']),
    answer('Nothing behind it', 'slipped', []),
    answer('Praise for a bug they were told about', 'handled', ['B1', 'B1.1']),
  )
  const { patterns } = await readPatterns({ report, known: [], models })
  expect(patterns.map((p) => [p.name, p.evidence])).toEqual([
    ['Trying edge cases', report.areas[0]!.evidence],
    ['Asking about sizes', []],
  ])
  await expect(readPatterns({ report, known: [], models: scripted(answer('Made up', 'slipped', ['B9.1'])) })).rejects.toThrow()
})

test('one bug alone is one pattern, and a name counts once for a session', async () => {
  const models = scripted(
    answer('Integer overflow', 'slipped', ['B1.1']),
    answer('Picking a type', 'slipped', ['B1']),
    answer('Empty input', 'handled', ['B2.1']),
    answer('empty input', 'slipped', ['A1.1']),
  )
  const { patterns } = await readPatterns({ report, known: [], models })
  expect(patterns.map((p) => [p.name.toLowerCase(), p.outcome])).toEqual([
    ['integer overflow', 'slipped'],
    ['empty input', 'slipped'],
  ])
})

test('a known name is kept word for word', async () => {
  const known = [{ name: 'Integer overflow', kind: 'concept' as const, line: 'You used an int.' }]
  for (const again of [answer(null, 'slipped', ['B1.1'], 'Integer Overflow'), answer('integer overflow', 'slipped', ['B1.1'])]) {
    const { patterns } = await readPatterns({ report, known, models: scripted(again) })
    expect(patterns).toMatchObject([{ name: 'Integer overflow', kind: 'concept' }])
  }
})

test('a session where nothing was said or written shows nothing', async () => {
  const models = scripted(answer('Asking', 'slipped', ['N1']))
  const empty = { ...report, areas: report.areas.map((a) => ({ ...a, evidence: [] })), bugs: [] }
  expect(await readPatterns({ report: empty, known: [], models })).toEqual({ patterns: [] })
  expect(models.calls).toBe(0)
})

// One letter per topic: small when it slipped, capital when it was handled. Null when not read yet.
const session = (day: number, shown: string | null) => ({
  id: `s${day}`,
  type: null,
  report: { ...report, date: `2027-01-0${day}T10:00:00.000Z` },
  patterns: shown === null ? null : {
    patterns: [...shown].map((c): Pattern => {
      const handled = c !== c.toLowerCase()
      return { name: c.toLowerCase(), kind: 'habit', outcome: handled ? 'handled' : 'slipped', what: `${c} on day ${day}.`, evidence: [words('s1', 'a long quote')] }
    }),
  },
})
const names = (topics: { name: string }[]) => topics.map((t) => t.name)

test('what keeps happening comes first, and handled twice in a row after a slip is improving', () => {
  const page = progressFrom([session(4, 'cB'), session(1, 'abd'), session(3, 'aB'), session(2, 'aD'), session(5, null)])

  expect(page.sessions.map((s) => s.id)).toEqual(['s1', 's2', 's3', 's4', 's5'])
  expect(page.unread).toEqual(['s5'])
  // d was handled once and hasn't come up since, which doesn't count for it.
  expect(names(page.weak)).toEqual(['a', 'c', 'd'])
  expect(page.weak[0]).toMatchObject({ slipped: 3, handled: 0, improving: false })
  expect(page.weak[0]!.moments.map((m) => m.sessionId)).toEqual(['s3', 's2', 's1'])
  expect(page.strong).toMatchObject([{ name: 'b', slipped: 1, handled: 2, improving: true }])
})

test('a weak point turns into a request that says what went wrong, without the quotes', () => {
  const [topic] = progressFrom([session(1, 'a'), session(2, 'A'), session(3, 'a')]).weak
  const text = weakPointAsRequest(topic!)
  expect(text).toContain('a on day 3.')
  expect(text).toContain('a on day 1.')
  expect(text).not.toContain('A on day 2.')
  expect(text).not.toContain('a long quote')
})

test('patterns are saved next to the report and go when the folder goes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hotseat-progress-'))
  const store = openStore(dir)
  const id = store.create()
  store.append(id, { at: 0, type: 'started', packId: 'book', packHash: '', personaId: 'direct', date: report.date })
  store.saveReport(id, report)
  expect(store.patterns(id)).toBeNull()
  store.savePatterns(id, session(1, 'a').patterns!)
  expect(openStore(dir).patterns(id)).toEqual(session(1, 'a').patterns)
  rmSync(store.folder(id), { recursive: true })
  expect(store.patterns(id)).toBeNull()
  rmSync(dir, { recursive: true })
})
