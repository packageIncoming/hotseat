import type { Language, MakingStep, PackRequest } from '@hotseat/core'
import type { Option } from '../look/index.ts'

// What one interview takes to make. The only place these numbers are written down.
export const TAKES = { minutes: '15 to 30 minutes', dollars: '$2 to $5' }

export type Kind = PackRequest['type']

export const TYPES: (Option<Kind> & { label: string })[] = [
  { value: 'coding', label: 'Coding', note: 'From scratch' },
  { value: 'technical', label: 'Technical', note: 'Questions, no code' },
  { value: 'repo', label: 'In a repo', note: "Someone else's code" },
  { value: 'behavioral', label: 'Behavioral', note: "Things you've done" },
]

// The rest are only talking, so there is no file to choose anything about.
export const hasCode = (type: Kind) => type === 'coding' || type === 'repo'

export const FORMATS: Option<PackRequest['statement']>[] = [
  { value: 'shown', label: 'On screen' },
  { value: 'spoken', label: 'Spoken only' },
]

export const PAIRING: Option<boolean>[] = [
  { value: false, label: 'Only you' },
  { value: true, label: 'They can too' },
]

export const LANGUAGES: Record<Language, string> = {
  cpp: 'C++',
  python: 'Python',
  java: 'Java',
  go: 'Go',
  rust: 'Rust',
  javascript: 'JavaScript',
}

export const LENGTHS = [15, 30, 45, 60, 90]

export const LEVELS: (Option<PackRequest['difficulty']> & { label: string; means: string })[] = [
  { value: 'easy', label: 'Easy', means: 'If you came prepared, you finish with time left.' },
  { value: 'medium', label: 'Medium', means: 'If you came prepared, you finish just in time.' },
  { value: 'hard', label: 'Hard', means: "Most strong people don't finish the last part." },
]

export const HINTS: Record<Kind, string> = {
  coding: 'A topic, a problem, or something you keep getting wrong. One line is enough, like “I freeze when a requirement changes halfway, so make me rework something I already wrote.”',
  technical: 'A topic, or something you keep getting wrong. One line is enough, like “Memory: who owns what, and what one thread can see of another.”',
  repo: 'A topic, or something you keep getting wrong. One line is enough, like “I start typing before I have read enough. Hide the cause two files away from where it shows.”',
  behavioral: "What you've worked on, the job you want, or the questions that go badly. One line is enough, like “I ramble when I'm asked about a conflict, so keep asking what I did myself.”",
}

const typeOf = (type: Kind) => TYPES.find(({ value }) => value === type)!.label
export const kindIn = (type: Kind, language: Language | null) =>
  language ? `${typeOf(type)}${type === 'repo' ? ',' : ''} in ${LANGUAGES[language]}` : typeOf(type)
export const levelOf = (difficulty: PackRequest['difficulty']) => LEVELS.find(({ value }) => value === difficulty)!

export type Step = { covers: MakingStep[]; doing: string; done: string; about: string }

const PLAN: Step = {
  covers: ['planning'],
  doing: 'Planning what to ask',
  done: 'Planned what to ask',
  about: 'What comes up, in what order, and what a good answer is.',
}
const READ: Step = {
  covers: ['reading'],
  doing: 'Reading it through',
  done: 'Read it through',
  about: 'From the start, like someone who has never seen it, looking for anything unclear.',
}

// The steps can go round: what a check finds is fixed, and then checked again.
export const stepsFor = (type: Kind): Step[] =>
  hasCode(type)
    ? [
        PLAN,
        { covers: ['solving'], doing: 'Solving it first', done: 'Solved it first', about: 'The code you start with, right answers, and wrong ones that look right.' },
        { covers: ['writing'], doing: 'Writing it up', done: 'Wrote it up', about: "What you're told, what they ask, and the hidden tests." },
        {
          covers: ['testing', 'fixing'],
          doing: 'Testing it',
          done: 'Tested it',
          about: 'Its code runs on this computer. Right answers have to pass and wrong ones have to fail.',
        },
        READ,
      ]
    : [
        PLAN,
        { covers: ['solving', 'writing'], doing: 'Writing it up', done: 'Wrote it up', about: 'What they ask, and how each answer is graded.' },
        { covers: ['testing', 'fixing'], doing: 'Checking it', done: 'Checked it', about: 'Everything has to be there and fit together.' },
        READ,
      ]

// All but the description, which is about one interview only.
export type Choices = Omit<PackRequest, 'about'>

const FIRST: Choices = { type: 'coding', statement: 'shown', pair: false, language: null, minutes: 45, difficulty: 'medium' }

export const lastChoices = (): Choices => ({ ...FIRST, ...JSON.parse(localStorage.getItem('make-choices') ?? '{}') })

export const rememberChoices = (choices: Choices) => localStorage.setItem('make-choices', JSON.stringify(choices))
