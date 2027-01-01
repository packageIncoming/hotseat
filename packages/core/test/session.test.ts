import { expect, test } from 'vitest'
import type { Models, Prompt } from '../src/models/types.ts'
import type { Pack } from '../src/pack/schema.ts'
import type { Persona } from '../src/persona/persona.ts'
import type { Target } from '../src/rematch/types.ts'
import { findQuote } from '../src/report/quotes.ts'
import type { Runner, TestResult } from '../src/run/types.ts'
import { applyEdit, textOf, toFile } from '../src/session/code.ts'
import { mayInterject } from '../src/session/gate.ts'
import { createSession } from '../src/session/session.ts'
import type { Clock, Edit, SessionEvent, SessionUpdate } from '../src/session/types.ts'
import { type EarsEvents, VOICE_RATE } from '../src/speech/types.ts'

const MS_PER_LETTER = 50

function pack(meta: Partial<Pack['meta']> = {}): Pack {
  const stage = (id: string, target_minute: number) => ({
    id,
    title: id,
    target_minute,
    say: `Please build ${id}.`,
    statement: `# ${id}`,
    answers: [{ key: `${id}_size`, about: 'how big it gets', answer: 'Small.' }],
    check: { ask: `How fast is ${id}?`, expect: 'Constant time.' },
    probes: [],
    cases: [{ name: `${id}_empty`, try: `try ${id} with nothing in it`, needs: [] }],
  })
  return {
    id: 'book',
    hash: 'abc',
    meta: {
      title: 'Order book',
      type: 'coding',
      difficulty: 'easy',
      minutes: 30,
      statement: 'shown',
      pair: false,
      pace: 1,
      key_terms: ['order book'],
      opening: 'Hello there.',
      closing: 'Thanks, goodbye.',
      stages: ['adding', 'cancelling'],
      code: { open: 'book.hpp', build: 'true', run: 'true' },
      tests: { build: 'true', run: './t {case}', timeout_seconds: 1 },
      ...meta,
    },
    interviewer: 'Notes.',
    rubric: { areas: [] },
    stages: [stage('adding', 12), stage('cancelling', 25)],
    files: { 'book.hpp': 'struct Book {\n};\n' },
  }
}

function persona(changes: Partial<Persona> = {}): Persona {
  return {
    id: 'plain',
    name: 'Plain',
    blurb: 'Plain.',
    manner: 'Plain.',
    pause_seconds: 10,
    gap_seconds: 90,
    cuts_in: false,
    encourages: false,
    broken_done: 'tell',
    send_backs: 1,
    ...changes,
  }
}

function fakeClock(): Clock & { advance(ms: number): Promise<void> } {
  let now = Date.UTC(2026, 11, 30)
  let timers: { at: number; fn: () => void }[] = []
  const settle = async () => {
    for (let i = 0; i < 4; i++) await new Promise((resolve) => setImmediate(resolve))
  }
  return {
    now: () => now,
    after(ms, fn) {
      const timer = { at: now + ms, fn }
      timers.push(timer)
      return () => void (timers = timers.filter((t) => t !== timer))
    },
    async advance(ms) {
      const end = now + ms
      await settle()
      while (true) {
        const next = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0]
        if (!next) break
        timers = timers.filter((t) => t !== next)
        now = next.at
        next.fn()
        await settle()
      }
      now = end
    },
  }
}

// A session past its introduction, with the candidate looking at stage one.
async function begin(options: {
  pack?: Pack
  persona?: Persona
  broken?: boolean
  // What the speaker model says. Asked again on every call.
  speaker?: () => string | Error
  background?: (prompt: Prompt) => unknown
  targets?: Target[]
  startAfter?: number
}) {
  const clock = fakeClock()
  const events: SessionEvent[] = []
  const updates: (SessionUpdate & { at: number })[] = []
  const prompts: string[] = []
  const systems = { speaker: new Set<string>(), background: new Set<string>() }
  let ears!: EarsEvents
  // Used up one reply at a time, before falling back to options.speaker.
  let queue: string[] = []

  const models: Models = {
    async *stream(_role, prompt) {
      prompts.push(prompt.messages.at(-1)!.content)
      systems.speaker.add(prompt.system)
      const reply = queue.shift() ?? options.speaker?.() ?? 'silent'
      if (reply instanceof Error) throw reply
      for (const piece of reply.match(/.{1,3}/gs) ?? []) yield piece
    },
    json: async (_role, prompt, schema) => {
      systems.background.add(prompt.system)
      return schema.parse((await options.background?.(prompt)) ?? { notes: [] })
    },
  }
  const result: TestResult = {
    built: true,
    buildOutput: '',
    cases: [{ name: 'adding_empty', stage: 'adding', try: 'an empty book', status: options.broken ? 'fail' : 'pass', detail: 'got 1' }],
  }
  const runner: Runner = {
    run: async () => ({ phase: 'run', ok: true, code: 0, output: '', timedOut: false }),
    test: async () => result,
    dispose: async () => {},
  }
  const session = createSession({
    pack: options.pack ?? pack(),
    persona: options.persona ?? persona(),
    targets: options.targets,
    runner,
    models,
    clock,
    ears: { start: async (_terms, given) => void (ears = given), hear() {}, unheard: () => null, stop: async () => {} },
    mouth: {
      async *speak(text) {
        let all = ''
        for await (const piece of text) all += piece
        if (all) yield new Uint8Array(((all.length * MS_PER_LETTER) / 1000) * VOICE_RATE * 2)
      },
    },
    onEvent: (event) => events.push(event),
    onUpdate: (update) => updates.push({ ...update, at: clock.now() }),
    onUnheard() {},
  })
  await session.start()
  await clock.advance(options.startAfter ?? 10_000)

  return {
    session,
    clock,
    events,
    updates,
    prompts,
    systems,
    ears,
    async say(text: string, replies: string | string[] = [], wait = 8000) {
      queue = [replies].flat()
      ears.onPartial(text)
      ears.onFinal(text)
      await clock.advance(wait)
    },
    type(text: string) {
      session.edit({ path: 'book.hpp', who: 'you', startLine: 1, startColumn: 1, endLine: 1, endColumn: 1, text })
    },
    of: <T extends SessionEvent['type']>(type: T) => events.filter((e): e is Extract<SessionEvent, { type: T }> => e.type === type),
    spoken: () => events.flatMap((e) => (e.type === 'said' && e.who === 'interviewer' ? [e.text] : [])),
  }
}

const INTRO = ['Hello there.', 'Please build adding.']

test('thinking out loud gets no answer, a question does', async () => {
  const s = await begin({})
  expect(s.spoken()).toEqual(INTRO)
  await s.say('so I need a map from price to orders', 'silent')
  await s.say('hmm', 'I think they want something')
  await s.say('I could use a helper here', 'write\nI will add one.')
  expect(s.spoken()).toEqual(INTRO)
  await s.say('how big does it get?', 'say told=adding_size,made_up\nPretty small.')
  expect(s.spoken()).toEqual([...INTRO, 'Pretty small.'])
  expect(s.of('told').map((e) => e.key)).toEqual(['adding_size'])
})

test('words that arrive before the reply starts are answered together', async () => {
  const s = await begin({ speaker: () => 'say\nYes.' })
  s.ears.onFinal('can the book')
  s.ears.onFinal('ever be empty?')
  await s.clock.advance(5000)
  expect(s.spoken()).toEqual([...INTRO, 'Yes.'])
  expect(s.prompts.at(-1)).toContain('can the book')
  expect(s.prompts.at(-1)).toContain('ever be empty?')
})

test('a noise right after a question does not cost them the answer', async () => {
  const s = await begin({ speaker: () => 'say\nPretty small.' })
  s.ears.onFinal('how big does it get?')
  s.ears.onPartial('mm')
  await s.clock.advance(8000)
  expect(s.spoken()).toEqual([...INTRO, 'Pretty small.'])
  expect(s.of('said').at(-1)!.waitedMs).toBeLessThan(4000)
})

test('it finishes a sentence that only a noise cut off', async () => {
  const s = await begin({})
  await s.say('how big does it get?', 'say\nIt depends on the size. After that comes the question of who gets what.', 3000)
  s.ears.onPartial('uh the')
  await s.clock.advance(300)
  s.ears.onPartial('')
  await s.clock.advance(8000)
  expect(s.spoken().at(-2)).toMatch(/^It depends on the size\. After/)
  expect(s.spoken().at(-1)).toBe('After that comes the question of who gets what.')
})

test('a "yeah, okay" does not stop it, a "wait" does, and holds back the rest', async () => {
  const s = await begin({})
  const answer = 'It depends on the size. After that comes the question of who gets what.'
  await s.say('how big does it get?', `say\n${answer}`, 2000)
  // Somebody who listens isn't answering, so nothing comes back to it.
  const asked = s.prompts.length
  s.ears.onPartial('yeah, okay')
  s.ears.onFinal('yeah, okay')
  await s.clock.advance(6000)
  expect(s.spoken().at(-1)).toBe(answer)
  expect(s.prompts.length).toBe(asked)

  await s.say('how big does it get?', `say\n${answer}`, 3000)
  s.ears.onPartial('wait')
  await s.clock.advance(200)
  expect(s.spoken().at(-1)).toMatch(/^It depends on the size\. After/)
  await s.say('wait', 'silent')
  expect(s.prompts.at(-1)).toContain('never heard the end of this: "After that comes the question of who gets what."')
  await s.say('so I start with a map', 'silent')
  expect(s.prompts.at(-1)).not.toContain('never heard the end')
})

test('its own voice coming out of the speakers is not taken for theirs', async () => {
  const s = await begin({})
  await s.say('how big does it get?', 'say\nDo you want the small one or the big one?', 1500)
  s.ears.onPartial('do you want')
  s.ears.onFinal('Do you want')
  await s.clock.advance(8000)
  expect(s.spoken()).toEqual([...INTRO, 'Do you want the small one or the big one?'])
  await s.say('the big one', 'answered')
  expect(s.of('said').flatMap((e) => (e.who === 'you' ? [e.text] : []))).toEqual(['how big does it get?', 'the big one'])
})

test.each([
  ['tell', 'sent_back'],
  ['nudge', 'sent_back'],
  ['accept', 'moved'],
] as const)('a broken "done" with someone who would %s', async (broken_done, expected) => {
  const s = await begin({ broken: true, persona: persona({ broken_done }) })
  await s.say('okay I think that is it', 'done')
  expect(s.spoken().at(-1)).toBe('How fast is adding?')
  await s.say('constant time', ['answered', 'say\nWhat happens with an empty book?'], 14_000)

  if (expected === 'sent_back') {
    expect(s.of('sent_back')).toMatchObject([{ stageId: 'adding', how: broken_done, caseName: 'adding_empty' }])
    expect(s.of('stage_done')).toEqual([])
    expect(s.spoken().at(-1)).toBe('What happens with an empty book?')

    // Out of chances, it moves on.
    await s.say('done now', 'done', 14_000)
    expect(s.of('stage_done')).toMatchObject([{ moved: 'broken' }])
  } else {
    expect(s.of('sent_back')).toEqual([])
    expect(s.of('stage_done')).toMatchObject([{ moved: 'broken' }])
  }
  expect(s.spoken().at(-1)).toBe('Please build cancelling.')
  expect(s.updates.some((u) => JSON.stringify(u).includes('adding_empty'))).toBe(false)
})

test('someone who gives up on a stage is sent back once, not until the chances run out', async () => {
  const s = await begin({ broken: true, persona: persona({ send_backs: 3 }) })
  await s.say("I can't get this one, can we go on?", 'done')
  await s.say('no idea', ['answered', 'say\nWhat happens with an empty book?'])
  s.type('x')
  await s.say('okay, now', ['done', 'say\nIt still breaks with an empty book.'])
  expect(s.of('sent_back')).toHaveLength(2)
  await s.say('I give up on it', 'done')
  expect(s.of('sent_back')).toHaveLength(2)
  expect(s.of('stage_done')).toMatchObject([{ moved: 'broken' }])
})

test('asked once to skip a stage, it goes on, and the report knows', async () => {
  const s = await begin({ broken: true })
  await s.say('can we skip this one?', "skip\nSure, let's leave it.", 14_000)
  expect(s.of('sent_back')).toEqual([])
  expect(s.of('stage_done')).toMatchObject([{ stageId: 'adding', moved: 'skipped' }])
  expect(s.of('tests')).toHaveLength(1)
  expect(s.spoken().slice(-2)).toEqual(["Sure, let's leave it.", 'Please build cancelling.'])
})

test('typing instead of answering the last question goes back to work', async () => {
  const s = await begin({})
  await s.say('done', 'done')
  for (let i = 0; i < 40; i++) {
    s.type('x')
    await s.clock.advance(500)
  }
  await s.clock.advance(30_000)
  expect(s.of('stage_done')).toEqual([])
  await s.say('done for real', 'done')
  await s.say('constant', 'answered')
  expect(s.of('stage_done')).toMatchObject([{ stageId: 'adding', moved: 'passed' }])
})

test('a quote is timed by when its words were said, not by when the sentence ended', async () => {
  const s = await begin({})
  const words = 'Okay so first I sort them by price and then I walk down the list until the size runs out.'.split(' ')
  for (let i = 1; i <= words.length; i++) {
    s.ears.onPartial(words.slice(0, i).join(' ').toLowerCase().replace('.', ''))
    await s.clock.advance(1000)
  }
  s.ears.onFinal(words.join(' '))
  const line = s.of('said').at(-1)!
  const found = findQuote(new Map([[line.id, line]]), line.id, 'walk down the list')
  if (!('evidence' in found)) throw new Error(found.problem)
  // It began at 10 seconds and took a second a word: "walk" is the twelfth, "list" the fifteenth.
  expect(found.evidence.at).toBeGreaterThanOrEqual(19_000)
  expect(found.evidence.at).toBeLessThanOrEqual(21_000)
  expect(found.evidence.until).toBe(24_000)
})

test('it leaves a gap between the things it says unasked', async () => {
  const s = await begin({ speaker: () => 'say\nLooks like a map.' })
  for (let i = 0; i < 240; i++) {
    s.type('x')
    await s.clock.advance(500)
  }
  expect(s.spoken()).toEqual(INTRO)

  await s.clock.advance(300_000)
  const unprompted = s.of('said').filter((e) => e.unprompted)
  expect(unprompted.length).toBeGreaterThan(1)
  unprompted.slice(1).forEach((e, i) => expect(e.at - unprompted[i]!.at).toBeGreaterThanOrEqual(90_000))
})

test('a bug it noted gets raised in a pause that is too short to read the code again', async () => {
  let known = false
  const s = await begin({
    speaker: () => 'say note=n1\nWhat happens with an empty book?',
    background: () => {
      if (known) return new Promise(() => {})
      known = true
      return { notes: [{ id: 'new', kind: 'bug', where: 'add', what: 'It crashes on an empty book.', ask: 'And when empty?', status: 'open' }] }
    },
  })
  const typeFor = async (seconds: number) => {
    for (let i = 0; i < seconds * 2; i++) {
      s.type('x')
      await s.clock.advance(500)
    }
  }
  await typeFor(5)
  s.session.run()
  await typeFor(120)
  expect(s.spoken()).toEqual(INTRO)
  await s.clock.advance(15_000)
  expect(s.spoken()).toEqual([...INTRO, 'What happens with an empty book?'])
})

test('it holds back while they type, while they talk and while its own question is open', () => {
  const quiet = { now: 500_000, lastSpokeAt: 0, lastTypedAt: 0, questionOpen: false, candidateTalking: false, ending: false }
  const may = (changes: Partial<typeof quiet>, cuts_in = false) => mayInterject(persona({ cuts_in }), 1, { ...quiet, ...changes })
  expect(may({})).toBe(true)
  expect(may({ lastTypedAt: 499_000 })).toBe(false)
  expect(may({ lastTypedAt: 499_000 }, true)).toBe(true)
  for (const cuts_in of [false, true]) {
    expect(may({ questionOpen: true }, cuts_in)).toBe(false)
    expect(may({ candidateTalking: true }, cuts_in)).toBe(false)
    expect(may({ lastSpokeAt: 420_000 }, cuts_in)).toBe(false)
  }
})

test('someone who cuts in may talk while they type', async () => {
  const s = await begin({ persona: persona({ cuts_in: true, gap_seconds: 30 }), speaker: () => 'say\nWhy a map?' })
  for (let i = 0; i < 100; i++) {
    s.type('x')
    await s.clock.advance(500)
  }
  expect(s.spoken()).toContain('Why a map?')
})

test('it never starts typing while they type, and knows what got into the file', async () => {
  let asked = ''
  const s = await begin({
    pack: pack({ pair: true }),
    persona: persona({ cuts_in: true }),
    background: ({ messages }) => {
      asked = messages.map(({ content }) => content).join('\n')
      return { notes: [], path: 'book.hpp', first_line: 2, last_line: 1, replaces: '', text: '  void add(int id);' }
    },
  })
  const typing = () => s.updates.filter((u) => u.type === 'typing')
  await s.say('can you put the signature in?', 'write\nSure, a signature for add.', 0)
  for (let i = 0; i < 20; i++) {
    s.type('x')
    await s.clock.advance(500)
  }
  expect(typing()).toEqual([])
  const lastKey = s.clock.now() - 500
  await s.clock.advance(5000)
  expect(typing()).toMatchObject([{ typing: { path: 'book.hpp', startLine: 2, startColumn: 1, text: '  void add(int id);\n' } }])
  expect(typing()[0]!.at - lastKey).toBeGreaterThanOrEqual(2000)

  // They changed that place first, so it tries again.
  s.session.typed({ id: typing()[0]!.typing.id, got: 'nothing' })
  await s.clock.advance(3000)
  expect(asked).toContain('changed those lines before you got to type')
  expect(typing()).toHaveLength(2)
  s.session.typed({ id: typing()[1]!.typing.id, got: 'part' })
  await s.say('one more please', 'write\nOkay.', 3000)
  expect(asked).toContain('Not all of it is there')
  expect(asked).not.toContain('You typed this')
})

test('a story gets room, and is cut in on when it goes on for too long', async () => {
  const stories = pack({ type: 'behavioral', statement: 'spoken', pace: 1.5, code: undefined, tests: undefined })
  const s = await begin({ pack: stories })
  // The next sentence starts before the interviewer could have said anything.
  const goOn = async (reply: string) => {
    await s.say('and then we moved it to Friday', reply, 0)
    s.ears.onPartial('and after that we')
    await s.clock.advance(1900)
  }
  for (let i = 0; i < 60; i++) await goOn('answered\nHow did it end?')
  expect(s.spoken()).toEqual(INTRO)
  for (let i = 0; i < 80; i++) await goOn('silent')
  await goOn('answered\nLet me stop you there. How did it end?')
  await s.clock.advance(5000)
  expect(s.spoken()).toEqual([...INTRO, 'Let me stop you there. How did it end?'])

  // With nothing left to ask, the question that ends it comes next, and nobody waits.
  await s.say('it shipped on Friday', 'answered\nOkay.', 12_000)
  expect(s.spoken().slice(-2)).toEqual(['Okay.', 'How fast is adding?'])
})

test('someone who only stopped for breath gets to finish, and a small answer gets its reply at once', async () => {
  const s = await begin({ pack: pack({ type: 'behavioral', code: undefined, tests: undefined }) })
  await s.say('I was sixteen and my aunt had a bakery.', 'answered\nAnd then?', 2200)
  expect(s.spoken()).toEqual(INTRO)
  await s.say('So I wrote her a list of the orders.', 'answered\nWhat was on it?')
  expect(s.spoken()).toEqual([...INTRO, 'What was on it?'])
  await s.say('Only names.', 'answered now\nWhy only names?')
  expect(s.spoken().at(-1)).toBe('Why only names?')
  await s.say('She only needed names.', 'answered\nShow me what the list looked like.', 12_000)
  expect(s.spoken().at(-1)).toBe('Show me what the list looked like.')
  const [held, atOnce] = s.of('said').filter((e) => e.waitedMs !== undefined).map((e) => e.waitedMs!)
  expect(held).toBeGreaterThanOrEqual(2500)
  expect(atOnce).toBeLessThan(1000)
})

test('the question that ends a stage is asked again when they dodge it, and not at all when it was answered before', async () => {
  const s = await begin({})
  await s.say('done', 'done')
  await s.say('it just works', 'say\nBut how fast?')
  expect(s.of('stage_done')).toEqual([])
  await s.say('constant time', 'answered\nOkay.', 14_000)
  expect(s.spoken().slice(-4)).toEqual(['How fast is adding?', 'But how fast?', 'Okay.', 'Please build cancelling.'])
  await s.say('done, and it is as fast as I said', 'done asked', 14_000)
  expect(s.of('stage_done')).toHaveLength(2)
  expect(s.spoken().at(-1)).toBe("We're done a little early. Thanks, goodbye.")
})

test('a stage does not end on a sentence that hangs, and the time left goes to what is still open', async () => {
  const note = { id: 'x', kind: 'question', where: 'the list', what: 'They did it alone.', ask: 'Who else was there?', status: 'open' }
  const s = await begin({ pack: pack({ type: 'behavioral', code: undefined, tests: undefined }), background: () => ({ notes: [note] }) })
  await s.say('That is how it went.', 'done', 12_000)
  expect(s.spoken().at(-1)).toBe('How fast is adding?')
  await s.say('Quick, but then the list, hm.', 'answered\nOkay.', 3_000)
  await s.say('It got long.', ['answered\nOkay.', 'say note=n1\nWho else was there?'], 16_000)
  expect(s.of('stage_done')).toEqual([])
  expect(s.spoken().slice(-3)).toEqual(['How fast is adding?', 'Okay.', 'Who else was there?'])
  await s.say('Only me.', 'answered', 14_000)
  expect(s.of('stage_done')).toHaveLength(1)
})

test('an answer next to their code that was taken for thinking gets its reply without a "hello?"', async () => {
  const s = await begin({})
  await s.say('how is this?', 'say\nWhich cell would you open next?', 5000)
  await s.say('The one to the right of it.', ['silent', 'answered\nAnd after that one?'], 12_000)
  expect(s.spoken().at(-1)).toBe('And after that one?')
  // Without a question in the air they talk to themselves.
  await s.say('The next one, always from the left.', 'answered', 3000)
  const asked = s.prompts.length
  await s.say('so that goes into the loop', 'silent', 9000)
  expect(s.prompts.length).toBe(asked + 1)
})

test('someone who says nothing after a question is asked how it goes, and then the question is let go', async () => {
  const s = await begin({ pack: pack({ type: 'behavioral', code: undefined, tests: undefined }) })
  await s.say('That is how it went.', 'done', 12_000)
  await s.say('Quick, I think.', ['answered\nAnd how do you know?', 'say\nTake your time.', 'silent', 'answered\nFine, leave it.'], 20_000)
  expect(s.of('stage_done')).toEqual([])
  await s.clock.advance(120_000)
  expect(s.spoken().slice(-4)).toEqual(['And how do you know?', 'Take your time.', 'Fine, leave it.', 'Please build cancelling.'])
})

test('a noise over the question that ends a stage does not keep the stage from ending', async () => {
  const s = await begin({})
  await s.say('done', 'done', 300)
  s.ears.onPartial('mm mm')
  await s.clock.advance(12_000)
  expect(s.spoken().at(-1)).toBe('How fast is adding?')
  await s.say('constant time', 'answered')
  expect(s.of('stage_done')).toMatchObject([{ stageId: 'adding' }])
})

test('it stops talking when they talk', async () => {
  const s = await begin({})
  await s.say('what is this for?', 'say\nIt is for keeping every order that came in today.', 1000)
  s.ears.onPartial('oh wait')
  await s.clock.advance(0)
  expect(s.updates.some((u) => u.type === 'audio_stop')).toBe(true)
  const cut = s.of('said').at(-1)!
  expect(cut).toMatchObject({ who: 'interviewer', cutShort: true })
  expect('It is for keeping every order that came in today.'.startsWith(cut.text)).toBe(true)
  expect(cut.text.length).toBeLessThan(30)
})

test('a failing model costs an answer, not the session', async () => {
  const s = await begin({ speaker: () => new Error('Anthropic is overloaded') })
  await s.say('how big does it get?')
  expect(s.of('problem').at(-1)!.message).toContain('Anthropic is overloaded')
  await s.say('how big does it get?', 'say\nSmall.')
  expect(s.spoken().at(-1)).toBe('Small.')
  await s.clock.advance(30 * 60_000)
  expect(s.spoken().at(-1)).toContain("We're at time")
  expect(s.events.at(-1)).toMatchObject({ type: 'ended', why: 'time' })
})

test('every line keeps its author through edits', () => {
  const file = toFile('struct Book {\n};', 'interviewer')
  const edit = (who: Edit['who'], startLine: number, startColumn: number, endLine: number, endColumn: number, text: string) =>
    applyEdit(file, { path: 'a', who, startLine, startColumn, endLine, endColumn, text })

  edit('you', 1, 14, 1, 14, '\n  int a;\n  int b;')
  expect(file.authors).toEqual(['interviewer', 'you', 'you', 'interviewer'])
  edit('interviewer', 3, 1, 3, 1, '  void add();\n')
  expect(textOf(file)).toBe('struct Book {\n  int a;\n  void add();\n  int b;\n};')
  expect(file.authors).toEqual(['interviewer', 'you', 'interviewer', 'you', 'interviewer'])
  // Splitting and indenting a line doesn't make it yours, changing what it says does.
  edit('you', 3, 8, 3, 8, '\n    ')
  expect(file.authors).toEqual(['interviewer', 'you', 'interviewer', 'interviewer', 'you', 'interviewer'])
  edit('you', 3, 7, 4, 5, ' ')
  edit('you', 3, 12, 3, 12, 'int id')
  expect(textOf(file)).toBe('struct Book {\n  int a;\n  void add(int id);\n  int b;\n};')
  expect(file.authors).toEqual(['interviewer', 'you', 'you', 'you', 'interviewer'])
  edit('you', 2, 1, 4, 1, '')
  expect(file.authors).toEqual(['interviewer', 'you', 'interviewer'])
  edit('you', 1, 7, 1, 12, '')
  expect(textOf(file)).toBe('struct {\n  int b;\n};')
  expect(file.authors).toEqual(['you', 'you', 'interviewer'])
  // Neither does moving a line of theirs, or changing it and back.
  edit('interviewer', 2, 1, 2, 1, '  void clear();\n')
  edit('you', 2, 1, 3, 1, '')
  edit('you', 2, 9, 2, 9, '\n  void clear();')
  expect(file.authors).toEqual(['you', 'you', 'interviewer', 'interviewer'])
  edit('you', 3, 1, 3, 1, '//')
  expect(file.authors[2]).toBe('you')
  edit('you', 3, 1, 3, 3, '')
  expect(file.authors[2]).toBe('interviewer')
  // Joining a line of yours with one of theirs and splitting them again leaves both where they were.
  edit('you', 2, 9, 3, 1, '')
  edit('you', 2, 9, 2, 9, '\n')
  expect(file.authors).toEqual(['you', 'you', 'interviewer', 'interviewer'])
  // Nor does a line of yours become theirs because they write over it and leave it as it was.
  edit('interviewer', 2, 1, 2, 9, '')
  for (const [i, letter] of [...'  int b; // id'].entries()) {
    edit('interviewer', 2, i + 1, 2, i + 1, letter)
    if (i === 7) expect(file.authors[1]).toBe('you')
  }
  expect(file.authors[1]).toBe('interviewer')
})

test('nobody lets on what they are after, and a note kept for later stays with the half that reads', async () => {
  const target: Target = {
    name: 'Trying edge cases first',
    kind: 'habit',
    last: { date: '2027-01-02T10:00:00.000Z', outcome: 'slipped', what: 'You never tried an empty shelf.' },
    moment: 'An empty book.',
    setup: 'Leave it alone.',
    holding: 'They try one unasked.',
  }
  let status = 'later'
  const s = await begin({
    targets: [target],
    background: () => ({ notes: [{ id: 'x', kind: 'question', where: 'add', what: 'No empty case.', ask: 'What if it has nothing in it?', status }] }),
  })
  s.type('int a;')
  await s.clock.advance(30_000)
  await s.say('how big does it get?', 'say\nSmall.')
  expect(s.of('notes').at(-1)!.notes[0]!.status).toBe('later')
  expect(s.prompts.join()).not.toContain('What if it has nothing in it?')

  status = 'open'
  s.type('int b;')
  await s.clock.advance(120_000)
  expect(s.prompts.at(-1)).toContain('What if it has nothing in it?')

  expect(s.systems.speaker.size).toBe(1)
  expect(s.systems.background.size).toBe(1)
  expect([...s.systems.background][0]).toContain(target.name)
  expect([...s.systems.background][0]).not.toContain(target.last.what)
  const outside = JSON.stringify([...s.systems.speaker, s.prompts, s.updates])
  for (const secret of [target.name, target.setup, target.last.what]) expect(outside).not.toContain(secret)
})

test('what they draw while they talk is known by name, and drawing keeps the interviewer quiet', async () => {
  const design = pack({ type: 'design', statement: 'spoken', code: undefined, tests: undefined })
  const s = await begin({ pack: { ...design, files: {} }, persona: persona({ gap_seconds: 15 }), speaker: () => 'say\nWhat if it is full?' })
  const box = (id: string, text: string) => ({ id, is: 'service' as const, x: 0, y: 0, w: 140, h: 60, text })
  await s.say('so the cars come in here', 'answered', 0)
  s.session.draw({ board: [box('a', 'Gate')], picture: null })
  await s.say('and this one keeps the spots', 'silent', 0)
  const board = [box('a', 'Gate'), box('b', 'Spots'), { id: 'c', is: 'arrow' as const, from: 'a', to: 'b', both: false, bend: 0, text: '' }]
  for (let i = 0; i < 60; i++) {
    s.session.draw({ board, picture: null })
    await s.clock.advance(1000)
  }
  expect(s.spoken()).toEqual(INTRO)
  expect(s.of('said').filter((e) => e.who === 'you').map((e) => e.text)).toEqual(['so the cars come in here', 'and this one keeps the spots'])
  expect(s.events.filter((e) => e.type === 'board' || (e.type === 'said' && e.who === 'you')).map((e) => e.type)).toEqual(['said', 'board', 'said', 'board'])

  await s.clock.advance(20_000)
  expect(s.spoken().at(-1)).toBe('What if it is full?')
  expect(s.prompts.at(-1)).toContain('"Gate" -> "Spots"')

  // A box without a name is asked about once.
  s.session.draw({ board: [...board, box('d', ''), { id: 'e', is: 'arrow' as const, from: 'b', to: 'd', both: false, bend: 0, text: '' }], picture: null })
  await s.say('and it goes in there, does that make sense?', 'say\nWhich box is that, the one after the spots?')
  expect(s.prompts.at(-1)).toContain('at a box without a name')
  await s.say('Oh, the billing.', 'silent')
  expect(s.prompts.at(-1)).not.toContain('at a box without a name')
})

test('saying "done" again skips nothing they have not heard yet', async () => {
  const s = await begin({ broken: true, speaker: () => 'done' })
  s.ears.onFinal('okay I think that is it')
  await s.clock.advance(20)
  s.ears.onFinal('yeah I am done')
  await s.clock.advance(8000)
  expect(s.spoken().at(-1)).toBe('How fast is adding?')

  // The first word of what is wrong is on its way, and they say it once more.
  await s.say('constant time and that is it', ['done', 'say\nIt breaks with an empty book.'], 0)
  await s.say('so I am done', ['done', 'say\nIt breaks with an empty book.'])
  expect(s.spoken().at(-1)).toBe('It breaks with an empty book.')
  expect(s.of('stage_done')).toEqual([])
  await s.say('now it works', 'done')
  expect(s.of('stage_done')).toHaveLength(1)
  expect(s.spoken().filter((line) => line === 'How fast is adding?')).toHaveLength(1)
})

test('whoever starts to answer over the last words of a question is not asked again', async () => {
  const stories = pack({ type: 'behavioral', statement: 'spoken', code: undefined, tests: undefined })
  stories.stages[0]!.say = 'Tell me about a day when nothing at all went the way you had planned it.'
  // Hello, the moment after it, and all but the last words of the question.
  const over = ('Hello there.'.length + 'Tell me about a day when nothing at all went the way you'.length) * MS_PER_LETTER + 3000
  const s = await begin({ pack: stories, startAfter: over })
  s.ears.onPartial('okay so')
  await s.say('okay so last spring we moved house')
  await s.say('and the truck never came')
  const asked = s.spoken().filter((line) => line.startsWith('Tell me about'))
  expect(asked).toHaveLength(1)
  expect(asked[0]!.length).toBeLessThan(stories.stages[0]!.say.length)
})

test.each([true, false])('half a line of the interviewer is not in the code that gets graded, with the window gone: %s', async (gone) => {
  const s = await begin({
    pack: pack({ pair: true }),
    background: () => ({ notes: [], path: 'book.hpp', first_line: 2, last_line: 1, replaces: '', text: '  void add(int id);' }),
  })
  s.type('// mine\n')
  await s.say('can you put the signature in?', 'write\nSure, a signature for add.')
  const typing = s.updates.find((u) => u.type === 'typing')!.typing
  const theirs = (startColumn: number, text: string) =>
    s.session.edit({ path: 'book.hpp', who: 'interviewer', startLine: 2, startColumn, endLine: 2, endColumn: startColumn, text })
  theirs(1, '  void a')
  if (gone) s.session.leave()
  else {
    s.session.end()
    theirs(9, 'dd(int id);\n')
    s.session.typed({ id: typing.id, got: 'all' })
  }
  await s.clock.advance(1500)
  expect(s.of('code').at(-1)!.text).toBe(`// mine\n${gone ? '' : '  void add(int id);\n'}struct Book {\n};\n`)
  expect(s.of('ended')).toHaveLength(1)
})

test('of a log they paste in, only the parts that matter go along with what they say', async () => {
  const s = await begin({})
  const paste = (line: number, lines: string[]) =>
    s.session.edit({ path: 'book.hpp', who: 'you', startLine: line, startColumn: 1, endLine: line, endColumn: 1, text: `${lines.join('\n')}\n` })
  paste(1, Array.from({ length: 250 }, (_, i) => `int mine${i};`))
  paste(251, Array.from({ length: 9000 }, (_, i) => (i === 7000 ? 'at parse_header, 12 bytes' : `order ${i} accepted`)))
  paste(4000, ['int typed;'])
  await s.say('it stops somewhere in parse header')
  const sent = s.prompts.at(-1)!
  expect(sent.length).toBeLessThan(15_000)
  for (const line of ['250 | int mine249;', '4000 | int typed;', '7252 | at parse_header, 12 bytes', '[lines 7263 to']) expect(sent).toContain(line)
})
