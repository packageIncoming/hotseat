import { z } from 'zod'
import type { Models } from '../models/types.ts'
import { marksIn } from '../progress/read.ts'
import { unquoteStrays } from '../report/quotes.ts'
import { kindName } from '../schedule/kinds.ts'
import { DAY_READER, dayPrompt, type Round } from './prompt.ts'
import type { Finding, Onsite, Scorecard } from './types.ts'

export type GradedRound = Round & { sessionId: string }

// `rounds` are the ones that were graded, in order, each with its finished report.
export async function readDay({ onsite, rounds, missing = [], models }: {
  onsite: Onsite
  rounds: GradedRound[]
  missing?: NonNullable<Scorecard['missing']>
  models: Models
}): Promise<Scorecard> {
  const listed = rounds.map(({ round, sessionId, kind, minutes, report }) => ({
    round,
    sessionId,
    kind: kindName(kind),
    minutes,
    packTitle: report.packTitle,
    personaName: report.personaName,
    score: report.score,
    line: /^.*?[.!?](?=\s|$)/s.exec(report.summary)?.[0] ?? report.summary,
  }))
  const whole = rounds.length > 1 ? await readTogether(onsite, rounds, missing.map(({ round }) => round), models) : { repeated: [], later: null, fix: rounds[0]!.report.fix }
  return { date: onsite.date, score: average(listed), rounds: listed, ...(missing.length > 0 && { missing }), ...whole }
}

// By planned minutes and not by those it lasted, or walking out of a round that goes badly would make
// it count for less.
function average(rounds: { score: number | null; minutes: number }[]): number | null {
  const scored = rounds.filter(({ score }) => score !== null)
  const minutes = scored.reduce((sum, round) => sum + round.minutes, 0)
  return minutes ? Math.round((10 * scored.reduce((sum, round) => sum + round.score! * round.minutes, 0)) / minutes) / 10 : null
}

async function readTogether(onsite: Onsite, graded: GradedRound[], missing: number[], models: Models): Promise<Pick<Scorecard, 'repeated' | 'later' | 'fix'>> {
  const rounds = graded.map((one) => ({ ...one, marks: marksIn(one.report).map((mark) => ({ ...mark, id: `${one.round}.${mark.id}` })) }))
  const marks = new Map(rounds.flatMap(({ round, marks }) => marks.map((mark) => [mark.id, { round, evidence: mark.evidence }])))

  const Found = z.object({ what: z.string(), marks: z.array(z.enum([...marks.keys()])) })
  const reply = await models.json(
    'grader',
    { system: DAY_READER, messages: [{ role: 'user', content: dayPrompt(rounds, missing, onsite.rounds.length, onsite.breakMinutes) }] },
    z.object({ repeated: z.array(Found), later: Found, fix: z.string() }),
  )

  // Quotes are taken from the reports by their ids, so there is never one that isn't in them.
  const quotes = [...marks.values()].flatMap(({ evidence }) => evidence?.quote ?? [])
  const finding = (found: z.infer<typeof Found>): Finding => {
    const shown = [...new Set(found.marks)].map((id) => marks.get(id)!).sort((a, b) => a.round - b.round)
    return {
      what: unquoteStrays(found.what, quotes),
      rounds: [...new Set(shown.map(({ round }) => round))],
      evidence: shown.flatMap(({ round, evidence }) => (evidence ? [{ ...evidence, round }] : [])),
    }
  }
  return {
    repeated: reply.repeated.map(finding).filter(({ rounds }) => rounds.length > 1),
    later: finding(reply.later),
    fix: unquoteStrays(reply.fix, quotes),
  }
}
