import { line } from '../progress/prompt.ts'
import type { Mark } from '../progress/read.ts'
import type { Report } from '../report/types.ts'
import { kindName } from '../schedule/kinds.ts'

export const DAY_READER = `You get the finished reports of one person's mock onsite: several interviews on one day, one after another, each with an interviewer who knew nothing about the others. Every round is graded already, and that stands. Say only what shows when the whole day is read together.

repeated
- What happened in two or more rounds for the same reason, worst first. Mostly things that went wrong. Something that kept going well counts if it is just as clear.
- The rounds are of different kinds, so one habit can look different in each: writing code before asking what the input can be, and answering a question before knowing what it asks.
- It has to be something to practise. "Correctness" or "communication" is too wide.
- Usually one to three. An empty list is right when nothing repeated. What happened in one round only is in that round's report already, so leave it out.
- "what" is one or two sentences on what they did, naming how it showed in each round.
- "marks" are the ids that show it, one or two from each of those rounds, so from at least two rounds. Pick ones with a quote (like 1.A1.1 or 2.B2.1) where they show it, and plain ones (like 1.A1 or 3.N2) where no quote does.

later
- How the later rounds went next to the earlier ones: shorter answers, less testing, fewer questions, giving up sooner, or the other way round.
- Each kind of round has its own rubric, so a lower score later on is not by itself a sign of getting tired. Compare what they had the chance to do in both.
- If nothing changed in the order of the day, or these rounds can't show it, say exactly that.
- "what" is one to three sentences. "marks" are the ids that show the difference, from both ends of the day, and empty if there is none.

fix
- The one change that would have helped the whole day the most. One or two sentences, concrete enough to act on. It can be about one round if that round is what cost the day.

Always
- Say nothing the reports don't say. If a round ended early, don't hold what never came up against them.
- No quotation marks. The quotes come from the marks.
- Don't repeat the scores. No guess at whether they would get an offer, and no comparison with other people or with any company.
- Write to them as "you", past tense, blunt and plain. No praise as padding, no closing lesson, no em dashes.`

const ENDED: Record<Report['why'], string> = {
  finished: 'they finished every part',
  time: 'time ran out',
  stopped: 'it was ended before the end',
  lost: 'the app closed before the end, which is not their doing',
}

export type Round = { round: number; kind: string; minutes: number; report: Report }

export function dayPrompt(rounds: (Round & { marks: Mark[] })[], missing: number[], planned: number, breakMinutes: number): string {
  const breaks = breakMinutes ? `with ${breakMinutes} minutes between them` : 'with no breaks between them'
  return [
    `${rounds.length + missing.length} of ${planned} planned rounds took place, ${breaks}.`,
    ...missing.map((round) => `Round ${round} took place but couldn't be graded, so there is no report of it. Say nothing about it.`),
    ...rounds.map(({ round, kind, minutes, report, marks }) => {
      const from = (letter: string) => marks.filter((m) => m.id.startsWith(`${round}.${letter}`)).map(line).join('\n')
      return [
        `# Round ${round}: ${report.packTitle}. Kind: ${kindName(kind)}`,
        `${Math.round(report.minutes)} of ${minutes} minutes, ${ENDED[report.why]}. ${report.score === null ? 'No score, because too little of it could be judged' : `${report.score.toFixed(1)} out of 10`}. ${report.summary}`,
        `## Areas\n${from('A')}`,
        `## Bugs, with what became of each\n${from('B') || 'None.'}`,
        `## Questions they never asked\n${from('N') || 'None.'}`,
        `## The one fix this report gives\n${from('F')}`,
      ].join('\n\n')
    }),
  ].join('\n\n')
}
