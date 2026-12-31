import { expect, test } from 'vitest'
import type { Models, Prompt } from '../src/models/types.ts'
import type { Pack } from '../src/pack/schema.ts'
import { gradeSession } from '../src/report/grade.ts'
import { type Board, boardsIn, changeOf, changesIn, describeBoard, type Item } from '../src/session/board.ts'
import type { SessionEvent } from '../src/session/types.ts'

const box = (id: string, is: 'client' | 'service' | 'store' | 'queue', text: string, x = 0, y = 0, w = 140, h = 60): Item => ({ id, is, text, x, y, w, h })
const arrow = (id: string, from: string, to: string, text = '', both = false): Item => ({ id, is: 'arrow', from, to, text, both, bend: 0 })

const first: Board = [box('a', 'client', 'Gate'), box('b', 'store', 'Spots', 300), arrow('c', 'a', 'b', 'take a spot')]

test('the whiteboard is told in lines, with what is inside, alike or without a name', () => {
  const board: Board = [
    ...first,
    box('r', 'service', 'Garage 1', 280, -40, 400, 300),
    box('d', 'queue', '', 300, 100),
    box('e', 'store', 'Spots', 900),
    { id: 'w', is: 'words', text: '500 spots\neach', x: 460, y: 20, w: 80, h: 42 },
    { id: 's', is: 'stroke', points: [310, 10, 330, 30] },
  ]
  expect(describeBoard(board).split('\n')).toEqual([
    '"Gate" (client)',
    '"Spots" [1] (store), inside "Garage 1"',
    '"Garage 1" (service)',
    'unnamed queue, inside "Garage 1"',
    '"Spots" [2] (store)',
    '"Gate" -> "Spots" [1]: "take a spot"',
    'written: "500 spots / each", inside "Garage 1"',
    'drawn by hand: 1 stroke, at "Spots" [1], "Garage 1"',
  ])
})

test('changes are told once, and moving something is none', () => {
  const later: Board = [box('a', 'client', 'Gate', 50, 50), box('b', 'store', 'Spots DB', 300), box('q', 'queue', 'Bills'), arrow('c', 'a', 'q', 'take a spot')]
  expect(changesIn(first, later)).toEqual([
    '~ "Spots DB" (store), before that "Spots" (store)',
    '+ "Bills" (queue)',
    '~ "Gate" -> "Bills": "take a spot", before that "Gate" -> "Spots": "take a spot"',
  ])
  expect(changesIn(first, first.map((item) => ('x' in item ? { ...item, x: item.x + 500 } : item)))).toEqual([])
  expect(changesIn(first, first.slice(0, 2))).toEqual(['- "Gate" -> "Spots": "take a spot"'])
})

test('a quote from the whiteboard brings what was on it at that moment', async () => {
  const second: Board = [...first, box('d', 'queue', 'Bills', 300, 200)]
  const said = (at: number, id: string, text: string): SessionEvent => ({ at, type: 'said', id, who: 'you', text, unprompted: false, cutShort: false })
  const events: SessionEvent[] = [
    { at: 0, type: 'started', packId: 'p', packHash: '', personaId: 'plain', date: '2026-12-30T10:00:00Z' },
    { at: 0, type: 'stage_started', stageId: 'one' },
    { at: 5000, type: 'board', id: 'b1', ...changeOf([], first) },
    said(6000, 's1', 'the gate takes a spot'),
    { at: 9000, type: 'board', id: 'b2', ...changeOf(first, second) },
    { at: 9500, type: 'board', id: 'b3', ...changeOf(second, second.slice(0, 2)) },
    { at: 10_000, type: 'ended', why: 'stopped' },
  ]
  expect(boardsIn(events).map(({ board }) => board)).toEqual([first, second, second.slice(0, 2)])

  const levels = { miss: 'm', thin: 't', solid: 's', strong: 'x' }
  const pack = {
    meta: { title: 'Garages', type: 'design', minutes: 45 },
    rubric: { areas: ['drawn', 'said', 'made_up'].map((id) => ({ id, name: id, weight: 1, levels })) },
    stages: [{ id: 'one', title: 'One', say: 'Go.', answers: [], check: { ask: 'Done?', expect: 'Yes.' }, probes: [], cases: [] }],
  } as unknown as Pack
  const area = (from: string, quote: string) => ({ level: 'solid', why: 'Because.', evidence: [{ from, quote }] })
  const prompts: Prompt[] = []
  const models: Models = {
    stream: () => Promise.reject(new Error('not used')) as never,
    async json(_role, prompt, schema) {
      prompts.push(prompt)
      const areas = { drawn: area('b2', '-> "Spots"'), said: area('s1', 'takes a spot'), made_up: area('b1', '"Bills" (queue)') }
      return schema.parse({ areas, bugs: [], asked: [], fix: 'Name the queue.', summary: 'You drew three things. One was gone at the end.' })
    },
  }
  const report = await gradeSession({ pack, personaName: 'Plain', events, models })
  const [drawn, words, madeUp] = report.areas
  expect(drawn!.evidence).toEqual([{ from: 'b2', at: 9000, kind: 'board', quote: '"Gate" -> "Spots": "take a spot"', marked: ['c'], board: 'b2' }])
  expect(words!.evidence).toMatchObject([{ kind: 'words', board: 'b1' }])
  expect(madeUp).toMatchObject({ level: 'miss', evidence: [] })
  expect(report.boards!.map(({ id }) => id)).toEqual(['b1', 'b2', 'b3'])
  expect(prompts[0]!.messages[0]!.content).toContain('[b2] On the whiteboard\n  + "Bills" (queue)')
})
