import type { PersonaDraft } from '../../shared/api.ts'
import type { Option } from '../look/index.ts'

export const WHEN_BROKEN: Option<PersonaDraft['broken_done']>[] = [
  { value: 'tell', label: "Tell you what's wrong" },
  { value: 'nudge', label: 'Hand you an input that breaks' },
  { value: 'accept', label: 'Take it and move on' },
]

export const WHILE_TYPING: Option<boolean>[] = [
  { value: false, label: 'Wait' },
  { value: true, label: 'Cut in' },
]

// A file can have any number, and it stays on offer after another one is picked.
export const silences = (inFile: number): Option<number>[] =>
  [...new Set([4, 10, 20, inFile])].sort((a, b) => a - b).map((value) => ({ value, label: `${value} seconds` }))

const DONE = { tell: "Tells you what's wrong", nudge: 'Hands you an input that breaks', accept: 'Takes it and moves on' }

export const factsOf = ({ broken_done, cuts_in, pause_seconds }: PersonaDraft) => [
  ["You say you're done and it's broken", DONE[broken_done]],
  ['While you type', cuts_in ? 'May cut in' : 'Waits for a pause'],
  ['Lets a silence run', `${pause_seconds} seconds`],
]

export const NEW: PersonaDraft = {
  name: '',
  blurb: '',
  manner: '',
  broken_done: 'tell',
  cuts_in: false,
  pause_seconds: 10,
  gap_seconds: 90,
  encourages: true,
  send_backs: 2,
}

export const EXAMPLE = `For example:

You are a staff engineer who gets woken up at 3 am when code like this breaks. Polite, tired, hard to fool.

- Short sentences. One question, then wait.
- Ask how it fails before you ask how it works. "And when that call times out?"
- If an answer is vague, ask for a number.
- When something is wrong, say which input breaks it and stop there.
- Never say "great question". A good answer gets an "okay", and only sometimes.`
