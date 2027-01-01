import { createHash } from 'node:crypto'
import { z } from 'zod'
import type { Models } from '../models/types.ts'
import { PackFile, RubricFile, StageFile, type Pack } from '../pack/schema.ts'
import { Unusable, type LeetcodeClient } from './client.ts'
import { INPUTS } from './judge.ts'
import { TARGET_MINUTES } from './standing.ts'
import { PICTURE, toMarkdown } from './statement.ts'
import type { LeetcodeLanguage, LeetcodeRecord, Problem, Setup } from './types.ts'

const LANGUAGES: Record<LeetcodeLanguage, { name: string; file: string }> = {
  cpp: { name: 'C++', file: 'solution.cpp' },
  python3: { name: 'Python', file: 'solution.py' },
  java: { name: 'Java', file: 'Solution.java' },
  golang: { name: 'Go', file: 'solution.go' },
  rust: { name: 'Rust', file: 'solution.rs' },
  javascript: { name: 'JavaScript', file: 'solution.js' },
}

// Room for a follow-up after the problem itself.
const FOLLOW_UP_MINUTES = 10

// What the person gets to work with, as LeetCode has it.
export type Fetched = { statement: string; starter: string; inputs: string; inputNames: string[] }

// Null when LeetCode has no starter code for it in that language, as with its database problems.
export async function fetchProblem(client: LeetcodeClient, slug: string, language: LeetcodeLanguage): Promise<Fetched | null> {
  const question = await client.question(slug)
  if (!question.content) throw new Unusable('LeetCode only shows the text of that problem with Premium.')
  const statement = toMarkdown(question.content)
  if (!statement.replaceAll(PICTURE, '').trim()) throw new Unusable("That problem is only a picture on LeetCode, so it can't be used here.")
  const starter = question.codeSnippets?.find(({ langSlug }) => langSlug === language)?.code
  if (!starter) return null
  const inputs = (question.exampleTestcases || question.sampleTestCase || '').trim()
  const names = namesIn(question.metaData)
  // A problem with a judge of its own can take its input in another way than its arguments.
  return { statement, starter, inputs, inputNames: names.length && inputs.split('\n').length % names.length ? [] : names }
}

function namesIn(metaData: string | null | undefined): string[] {
  try {
    const { params } = JSON.parse(metaData ?? '') as { params?: { name?: unknown }[] }
    return (params ?? []).map(({ name }) => String(name))
  } catch {
    // A problem that is a whole class has no single list of arguments.
    return []
  }
}

const said = z.string().min(1)
const Answers = z.array(z.object({ answer: said, about: said }))
const Check = z.object({ ask: said, expect: said })
export const Notes = z.object({
  notes: said,
  best: said,
  edges: said,
  say: said,
  answers: Answers,
  probes: z.array(said),
  check: Check,
  follow_up: z.object({ say: said, answers: Answers, probes: z.array(said), check: Check }),
  key_terms: z.array(said),
})

type Options = {
  problem: Problem
  topic: string
  setup: Setup
  fetched: Fetched
  models: Models
  signal?: AbortSignal
}

// One question to the model, for what the interviewer has to know. The rest of the pack is the same
// for every problem, so that one takes a minute and not twenty.
export async function prepareInterview({ problem, topic, setup, fetched, models, signal }: Options): Promise<LeetcodeRecord> {
  const { language } = setup
  const { file, name } = LANGUAGES[language]
  const target = TARGET_MINUTES[problem.difficulty]
  const minutes = setup.minutes ?? target + FOLLOW_UP_MINUTES
  const statement = setup.statement ?? 'shown'
  const shown = statement === 'shown'
  const solveBy = minutes >= 2 * FOLLOW_UP_MINUTES ? minutes - FOLLOW_UP_MINUTES : Math.ceil(minutes / 2)

  const content = [
    `The problem, "${problem.title}", rated ${problem.difficulty.toLowerCase()}. They write ${name}.`,
    `<statement>\n${fetched.statement}\n</statement>`,
    `The code they start from:\n<starter>\n${fetched.starter}\n</starter>`,
    shown
      ? 'They can read the statement on their screen the whole time.'
      : 'They never see the statement. They have the starter code, the example inputs without the answers, and what they hear.',
    `The problem should take them about ${solveBy} minutes, and the follow-up the ${minutes - solveBy} after that.`,
  ].join('\n\n')
  const notes = await models.json('background', { system: shown ? SHOWN : SPOKEN, messages: [{ role: 'user', content }] }, Notes, signal)

  const keys = keysFor()
  const stage = (id: string, title: string, target_minute: number, part: Pick<z.infer<typeof Notes>, 'say' | 'answers' | 'probes' | 'check'>, text: string, cases: object[]) => ({
    ...StageFile.parse({
      title,
      target_minute,
      say: part.say,
      ...(shown && { statement: text }),
      answers: part.answers.map((one) => ({ key: keys(one.about), ...one })),
      check: part.check,
      probes: part.probes,
      cases,
    }),
    id,
  })
  const body = {
    meta: PackFile.parse({
      title: `${problem.number}. ${problem.title}`,
      type: 'coding',
      difficulty: problem.difficulty.toLowerCase(),
      minutes,
      statement,
      pair: false,
      key_terms: notes.key_terms.slice(0, 100),
      opening: `Hi, good to meet you. We have about ${minutes} minutes for one problem, and a follow-up if there's time. ${
        shown ? "It'll be on your screen in a moment." : "I'll tell you the problem, and nothing about it is written down, so ask me whatever you need."
      } The code goes in the first file. The second one has the inputs that get tried when you run it, and you can add your own. Think out loud, and tell me when you're done.`,
      closing: "Okay, that's all I have. Thanks for your time. Your report will be ready in a minute.",
      stages: ['problem', 'follow-up'],
      // Never run here. LeetCode does both.
      code: { open: file, build: 'on LeetCode', run: 'on LeetCode' },
    }),
    interviewer: `# The problem\n\n${fetched.statement}\n\n${AROUND_IT}\n\n${notes.notes}`,
    rubric: RubricFile.parse(rubric(notes)),
    stages: [
      stage('problem', 'The problem', solveBy, notes, fetched.statement, [{ name: 'leetcode', try: "all of LeetCode's own tests", until: 'problem' }]),
      stage('follow-up', 'Follow-up', minutes, notes.follow_up, notes.follow_up.say, []),
    ],
    files: { [file]: fetched.starter, [INPUTS]: `${fetched.inputs.trim()}\n` },
  }
  const hash = createHash('sha256').update(JSON.stringify(body)).digest('hex')
  return { problem, topic, language, inputNames: fetched.inputNames, pack: { id: 'leetcode', hash, ...body } }
}

// The model says what each answer is about, and that is enough to name it.
function keysFor() {
  const used = new Set<string>()
  return (about: string): string => {
    const base = about.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 30).replace(/^_|_$/g, '') || 'answer'
    let key = base
    for (let n = 2; used.has(key); n++) key = `${base}_${n}`
    used.add(key)
    return key
  }
}

const AROUND_IT = `# How it is set up

They write a solution in the first file. ${INPUTS} holds what the Run button tries, one argument on each line, and a run shows the right answer next to theirs.
They don't know which problem this is. Never say its name, its number or where it comes from, even if they guess, and never name its topic or a technique they haven't named.`

const system = (shown: boolean) => `You prepare an interviewer for a coding interview about one known problem. The interview is spoken: the interviewer talks, the candidate talks and writes code, and hidden tests check the code. The interviewer knows only what you write here, and someone else grades the interview from it later. The candidate reads none of it before the report.

Solve the problem yourself first. Every fact has to be right: work the costs and the examples through by hand.

What to send, all of it short:

notes: Markdown for the interviewer, at most 450 words. The approaches a candidate is likely to take, from the slow one to the best one, each with its time and memory and whether it is fast enough for the limits given. Three to five mistakes people make on this problem in their language, each with how it looks in the code, a small input that shows it, and what goes wrong. What looks odd but is fine. Don't repeat the statement, and don't write how to behave.

best: the best approach that can be expected in this time and its cost, as part of a sentence: "one pass with a map from value to index, linear time and linear memory".

edges: three or four inputs worth trying by hand on this problem, as part of a sentence: "an empty list, one element, all values equal". Only inputs that the statement allows.

say: spoken when the problem starts.
${
  shown
    ? "They have the statement on their screen, so don't read it out. In one or two sentences, say in plain words what they have to work out, and tell them to take a moment to read it."
    : "It is all they get, and they hear it once. Under 110 words: what comes in, what goes out, the rules that decide the answer, and one small example said in words. Leave out the sizes and limits, because asking for them is part of the interview."
}

answers: what the interviewer says when asked. Each has "about", a few words on what the question is, and "answer", one or two complete sentences. The report lists every one they never asked for as something they should have asked.
${
  shown
    ? "Only what the statement really leaves open and a careful person would want to know. Often that is one or two, and it can be none."
    : 'Five to ten: how large the input gets, which values are possible, empty input, duplicates, ties, what to return when there is no answer, whether the input may be changed, and anything else that "say" left out.'
}

probes: two to five questions for a certain moment, each starting with when: "If they sort first, ask what that costs." None of them may give the approach away.

check: asked when they say they're done, before anyone says if the code works.
- ask: one question, in under thirty words, about one concrete situation in their own solution that someone who had only memorized it would get wrong. They only hear it, so it has to be clear the first time: the situation, then the question, and no second one after an "and". It fits every sensible approach, and doesn't hint that something is right or wrong.
- expect: the facts that a right answer has, for each approach it depends on, so that a stranger can mark it.

follow_up: what comes after, the way a real interviewer goes on: more input than fits in memory, input that keeps coming, a rule that changes, a cost that must come down. If the statement ends with a follow-up, that can be it. It has its own say, answers, probes and check. In "say", tell them to talk it through, and to change the code only if they want to. Nothing tests that code. "expect" names an approach that works and its cost.

key_terms: up to fifteen words from this problem that speech recognition would get wrong, spelled the way they are written. No symbols.

"say", "ask" and every "answer" are read out by a voice. Write them the way a person talks: no code, no symbols, no brackets, no lists. "Minus one", not "-1". "The list of numbers", not the name of the argument, unless the name is a normal word.

Nothing that is said may name the problem, its number, its topic, the technique or the website it comes from.`

const SHOWN = system(true)
const SPOKEN = system(false)

// The same for every problem, so that one interview can be held against the next.
const rubric = ({ best, edges }: { best: string; edges: string }) => ({
  areas: [
    {
      id: 'correctness',
      name: 'Correctness',
      weight: 3,
      levels: {
        miss: "There is no finished solution, it doesn't compile, or it is wrong on an input that came with the problem.",
        thin: 'The last code is right on every input that came with the problem, and the hidden tests fail on it.',
        solid: 'The hidden tests pass on the last code, but they failed on an earlier version that was said to be done. Or no hidden test ever ran, and the last run was right on every input.',
        strong: 'The hidden tests passed the first time they ran.',
      },
    },
    {
      id: 'clarifying',
      name: 'Asking about gaps',
      weight: 1,
      levels: {
        miss: 'Started on the code without saying in their own words what the problem asks, and without asking anything about it.',
        thin: 'Before the first line of code, either said in their own words what the problem asks, or asked one thing about it.',
        solid: 'Before the first line of code, said in their own words what the problem asks, and asked or said out loud one thing about the input that the code has to deal with.',
        strong: `Did what solid asks, and before the first line of code also named a special input and what should come out for it. For this problem that is one like ${edges}.`,
      },
    },
    {
      id: 'design',
      name: 'Design and cost',
      weight: 3,
      levels: {
        miss: "Never said what the approach was, or it doesn't solve the problem.",
        thin: 'Said an approach that solves the problem, but never said what its time grows with, or got that wrong.',
        solid: `Said an approach that solves the problem and its right time cost. It is slower or takes more memory than the best one that can be expected, or the idea for that one came from the interviewer. The best one is ${best}.`,
        strong: `Came up with ${best}, or something at least as cheap, without being given the idea, and said both its time and its memory right.`,
      },
    },
    {
      id: 'testing',
      name: 'Checking their own work',
      weight: 2,
      levels: {
        miss: 'Said they were done, or ran out of time, without running the code or walking through it with an input.',
        thin: 'Ran it or walked through it only with inputs that came with the problem.',
        solid: 'Before saying they were done, ran it or walked through it with one input of their own.',
        strong: `Before saying they were done, ran it or walked through it with two or more inputs of their own, at least one of them a special one, like ${edges}.`,
      },
    },
    {
      id: 'explaining',
      name: 'Explaining',
      weight: 1,
      levels: {
        miss: 'Never answered the question that closes the problem, or everything in the answer was wrong.',
        thin: 'Answered it with some of what is expected, and left something out or got something wrong.',
        solid: 'Everything that is expected was in the answer, and nothing in it was wrong.',
        strong: 'Did what solid asks, and while writing the code said what at least two parts of it were for.',
      },
    },
    {
      id: 'change',
      name: 'Handling the change',
      weight: 2,
      levels: {
        miss: 'Never got to the follow-up, or had no idea for it that works.',
        thin: 'Had an idea that works for some of it, or one that works without saying what it costs.',
        solid: 'Had an idea that works for all of it, and said what its time or memory cost is.',
        strong: 'Did what solid asks, and said which part of the code they already had stays and which has to change.',
      },
    },
  ],
})
