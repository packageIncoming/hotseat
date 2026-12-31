import type { Report } from '../report/types.ts'
import { clock } from '../report/time.ts'
import type { Known, Mark } from './read.ts'

export const READER = `You get the report of one mock interview. Name what it shows about how this person works, so that a program can count the same things across many interviews. The person reads the count to decide what to practise next.

What counts
- A concept is something they have to know: integer overflow, what a hash map does when keys collide. A habit is something they do or leave out: trying edge cases before calling it done.
- It has to be specific enough to sit down and practise, and general enough to happen again in an unrelated problem. "Off-by-one at the ends of a range" is right. "Tip jar add function" is too narrow. "Problem solving" and "Correctness" are too wide.
- Usually three to six, fewer for a short session. Leave out typing mistakes, a missing include, and anything else that says nothing about next time.
- Mix concepts and habits as the report does. Don't force either.

Bugs
- For each bug, name the kind of mistake it is, the way it would look in any program: integer overflow, off-by-one at the ends of a range. That is its entry, even when a question or a test would also have stopped it. Several bugs of one kind are one entry.
- Not asking or not testing is what let the bug through. That is an entry of its own only when the report shows the habit apart from that bug, and then the marks point there.
- A bug that is no kind of mistake, only a rule they guessed wrong, goes under the habit.
- So a bug never makes more than one entry by itself.

Outcome
- slipped: it went wrong, or it went right only after the interviewer pointed at it.
- handled: it came up, it could have gone wrong, and they got it right with no help. A bug they caught themselves can be handled. Not being faulted for something is not handling it.
- What the app, the network or the interviewer got wrong, and what never came up because of it, is neither. Leave it out.
- If it went both ways, the sentence says both. It is a slip if the miss let a bug through, cost time or had to be pointed out, and handled if it did no harm.
- The list of questions never asked is made by a program and holds every one, also the ones that did no harm. They are all one habit, never one entry each. Enter it when a missing answer cost something or the report faults it.

Names
- The list of known names comes from earlier interviews. First decide from the report alone what it shows. Then compare each one with the list.
- It is the same thing if practising the known one until it is gone would have prevented this too. Then copy that name into "known" and leave "new_name" null. A different problem or different words don't make it a different thing, and neither does a known name worded a little narrower or wider than you would have put it.
- It is not the same thing just because it is in the same area. Two bugs with integers can have two causes.
- Put a name in "new_name" only when nothing on the list is the same thing. "known" is then null.
- A new name will be used for every later interview, so name the rule or the move, the way a coach would, and not this case of it. "The missing index on orders" fits once. "Queries that scan the whole table" fits every time.
- Name a concept by the thing itself and as short as it goes: "Integer overflow", not "Knowing when integers overflow" and not "Integer overflow in sums". Name a habit by what there is to do.
- A name has to fit both a slip and a time it went well: "Trying edge cases before calling it done", not "Forgets edge cases". At most eight plain words, with nothing from this problem in them.
- Last, go down the list once more. If this report shows a known one coming up and going well, enter it as handled. If the report doesn't show it either way, leave it out. Not coming up is not handling it.

For each entry
- what: one sentence of at most 30 words to the person as "you", past tense, on what happened this time, with enough detail to remember it by. No quotation marks. No advice.
- marks: the ids of the one to three things in the report that show it. Pick the ones with a quote (like A1.1 or B2.1) where they show it, and the plain ones (like A1 or N2) where no quote does.
- Say nothing the report doesn't say. Be blunt and plain. No em dashes.`

export function reportPrompt(report: Report, marks: Mark[], known: Known[]): string {
  const from = (letter: string) => marks.filter((m) => m.id.startsWith(letter)).map(line).join('\n')
  const list = known.map((k) => `- ${k.name} (${k.kind}). Last time: ${k.line}`).join('\n')
  return [
    `# Known names\n${list || 'None yet. This is the first interview.'}`,
    `# The report\n${report.packTitle}. ${report.summary}`,
    `## Areas\n${from('A')}`,
    `## Bugs, with what became of each\n${from('B') || 'None.'}`,
    `## Questions they never asked\n${from('N') || 'None.'}`,
    `## The one fix the report gives\n${from('F')}`,
  ].join('\n\n')
}

export function line({ id, text, evidence }: Mark): string {
  if (!evidence) return `${id} ${text}`
  const from = evidence.assistant && { asked: 'they typed to an AI assistant', taken: 'code of an AI assistant that they took' }[evidence.assistant]
  const quote = `${from ?? { words: 'they said', code: 'their code', board: 'on their whiteboard' }[evidence.kind]}: ${text}`
  return `  ${id} at ${clock(evidence.at)}, ${quote.replaceAll('\n', '\n    ')}`
}
