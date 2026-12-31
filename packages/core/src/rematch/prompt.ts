import type { Pack, Stage } from '../pack/schema.ts'
import type { Topic } from '../progress/types.ts'
import { NOT_THEIRS } from '../report/score.ts'
import type { Report } from '../report/types.ts'
import { clock } from '../report/time.ts'
import type { Target } from './types.ts'

// ---- Before the interview

export const PICKER = `You prepare an interviewer for one mock interview. They have read this person's earlier reports and will go after a few of their weak points, without ever letting on. You get the interview as it is written and the list of weak points, the ones that slip most often and most recently first. Pick the ones that this interview can really test, and plan how.

Which ones
- Two or three. Start at the top of the list. Pass one over only if it doesn't fit, or if one further down fits far better.
- One fits if this interview, run as it is written, has a moment where someone with that weak point would slip and someone without it wouldn't, and you can point at that moment. Most people have to get there: the last stage is often not reached.
- It doesn't fit if you would need a new rule, an input that the problem rules out, or another problem. It doesn't fit just because the subject is near, or because it might come up.
- Two that would show in the same moment, in the same way, are one. Take the higher one.
- Fewer than two is a fine answer, and so is none. A forced one spoils the interview.

For each one
- name: copied from the list.
- moment: the stage, and what in it could go wrong for this person.
- setup: what the interviewer does there, or leaves alone, so that it shows by itself. Usually one of these:
  - Leave it alone. They don't mention the case that is missing, and let the person call it done too early.
  - Say something true about the problem as loosely as people do, leave out the part that the answer table has, and wait to see if they ask.
  - Ask an open question that a person with the weak point answers too quickly.
  It has to be something that any interviewer would do here, true, and inside the rules of the problem. It never names the case, the mistake or the weak point. That would do the work for them.
- holding: what they say or do, unasked, if they hold up, and what would be a slip. Something that a stranger could check in the transcript or the code.

One or two plain sentences each. No em dashes.`

const MOMENTS_SHOWN = 3

export function pickPrompt(pack: Pack, weak: Topic[]): string {
  const list = weak.map(({ name, kind, slipped, moments }) => {
    const slips = moments.filter((m) => m.outcome === 'slipped').slice(0, MOMENTS_SHOWN)
    return `- ${name} (${kind}, slipped ${slipped} of ${moments.length})\n${slips.map((m) => `  - ${m.what}`).join('\n')}`
  })
  return `# The interview\n${interviewText(pack)}\n\n# Their weak points\n${list.join('\n')}`
}

function interviewText({ meta, interviewer, stages, files }: Pack): string {
  return [
    `${KIND[meta.type]} ${meta.minutes} minutes. ${meta.statement === 'shown' ? 'Statements are on their screen.' : 'Nothing is written down for them.'}`,
    `What the interviewer knows:\n${interviewer}`,
    Object.keys(files).length > 0 && `Files they are given: ${Object.keys(files).join(', ')}`,
    ...stages.map((stage, i) => stageText(stage, i, meta.statement === 'shown')),
  ]
    .filter(Boolean)
    .join('\n\n')
}

const KIND = {
  coding: 'They write code in an editor.',
  technical: 'A technical conversation, with no code.',
  repo: 'They work in code that is already there.',
  behavioral: 'Questions about things they have really done. No code, and no right answer.',
  design: 'They design a system out loud and draw it on a whiteboard. No code, and no single right design.',
}

function stageText({ title, target_minute, say, statement, answers, check, probes, cases }: Stage, index: number, shown: boolean): string {
  return [
    `## Stage ${index + 1}: ${title}, to be finished by minute ${target_minute}`,
    `Said: ${say}`,
    shown && statement && `On screen:\n${statement}`,
    answers.length > 0 && `Answer table, only given if they ask:\n${answers.map((a) => `- ${a.about}: ${a.answer}`).join('\n')}`,
    `Asked at the end: ${check.ask}\nExpected: ${check.expect}`,
    probes.length > 0 && `May be asked about:\n${probes.map((p) => `- ${p}`).join('\n')}`,
    cases.length > 0 && `Tried behind the scenes when they say they're done:\n${cases.map((c) => `- ${c.try}`).join('\n')}`,
  ]
    .filter(Boolean)
    .join('\n')
}

// ---- During it

// For the half that reads and thinks. The half that talks knows nothing of this, so it can't let it slip.
export const AFTER_THEM = (targets: Target[]) => `

# What you are also after today
Find out how they do on ${targets.length === 1 ? 'this' : 'these'}. The plan was made before the interview, so what happens comes first.

${targets.map((t, i) => `${i + 1}. ${t.name}\n   Where it can show: ${t.moment}\n   What to do there: ${t.setup}\n   How to tell: ${t.holding}`).join('\n\n')}

First they get the chance to do it by themselves. Until they have had it, no open note may do it for them: no question that names the case, no bug that points right at it. For a note like that there is one more status:
- later: only you see it. The other half doesn't get it.
Make it open once they have had their chance: they said they were done, they finished the answer it belongs in, or they went on and built on top of it. A bug that has nothing to do with these is open right away, as always.

Setting it up
- When the interview gets to such a moment, and not before, you can write one question note that sets it up. It has to be one that a good interviewer would ask at that point anyway. If keeping quiet is the whole plan, write none.
- "ask" holds the open question or the loosely put rule, never what is missing from it. Everything in it is true. No rule, input or task that the problem doesn't have.
- One of these at a time, and two at the most for each in the whole interview.
- Once it has shown, whichever way it went, treat it like everything else they do and don't come back to it. If the moment never comes, let it go. Don't steer the interview there.
- Most of your notes are still about the rest of what they do.

Nobody may notice
- The other half doesn't know about any of this, and says out loud what you write. No note says or hints that you are after something, that it is a habit, or that it has happened before. Not in "what" either, where you only write what anybody could see. No "again", "this time", "as usual", "make sure", "don't forget", "careful".
- Someone who read all your notes couldn't tell which ones came from here.`

export const LEAVE_IT_TO_THEM =
  "- What they could notice by themselves stays theirs: a case they haven't handled, something they haven't tried, a rule they haven't asked about. Bring it up only when a note does, and then no further than the note goes."

// ---- After it

export const JUDGE = `A mock interview is over and has been graded. The interviewer was also after a few weak points that this person has shown in earlier interviews, and never said so. For each one, find out from the record whether it came up, and whether they held up or slipped. The grader didn't know about any of this. You decide nothing about the score.

You get the plan from before the interview, what happened last time, the report, and the interview with a timed record of it: what was said, the code as it changed, runs, and hidden test results. In code, lines marked C are the candidate's and lines marked N are not. Lines marked A came from an AI assistant that they were allowed to use, so those aren't theirs either.

Outcome
- handled: the moment came, it could have gone wrong, and they got it right by themselves.
- slipped: the moment came and they missed it, or they only got there after the interviewer pointed at it.
- never came up: the moment never came. The interview ended first, they never got that far, or the interviewer brought it up before they had the chance. Not slipping is not the same as holding up, so if you can't name the moment, it never came up.
- If it went both ways, it is a slip if the miss let a bug through, cost time or had to be pointed out. Otherwise it is handled.
- The plan is what was expected. If it showed at some other moment, that counts just as much. An interviewer who went about it badly is not the candidate's fault.
- What happened last time says nothing about this time.
- What the report says about a bug, and whether they caught it, stands. Don't contradict it.

For each one
- evidence: one to three quotes that show it. For a slip where they left something out, quote what they said or wrote instead, like the words they called it done with. Empty only when it never came up.
- what: one sentence of at most 35 words on what happened this time, with enough detail to remember it by. If it never came up, why not.
- compared: one sentence of at most 30 words that puts this time next to last time. About last time you know only the line you were given. Null when it never came up.

Quotes
- Copy each one exactly from one event and put that event's id in "from". Only what the candidate said or typed to the assistant, code from C lines, or lines of their whiteboard. Leave out the marks and line numbers. Keep them short.
- A program looks up every quote and throws out any it can't find.
- No quotation marks in your own sentences.

Write to the candidate as "you", in the past tense. Be blunt and plain. No advice, no praise as padding, no guess at why. Don't mention the plan, the grader or the record. No em dashes.`

export const JUDGE_STORIES = `

This was a behavioral round. They told things from their own life, and nobody can check them. Never call something untrue. The first telling is everything they said before the interviewer asked something else: what only came out after a question was not by themselves.`

export function judgePrompt(targets: Target[], report: Report, session: string): string {
  const points = targets.map(
    (t, i) => `## p${i + 1}: ${t.name} (${t.kind})
Last time, ${t.last.outcome}: ${t.last.what}
Where it was expected: ${t.moment}
What the interviewer meant to do: ${t.setup}
How to tell: ${t.holding}`,
  )
  const bugs = report.bugs.map((b) => `- ${clock(b.at)}, ${b.outcome}: ${b.what}`)
  return [
    `# The weak points\n\n${points.join('\n\n')}`,
    `# The report\n${report.summary}\n\n${report.areas.map((a) => `- ${a.name}, ${a.level ?? NOT_THEIRS}: ${a.why}`).join('\n')}\n\nBugs:\n${bugs.join('\n') || '- none'}`,
    session,
  ].join('\n\n')
}
