import { z } from 'zod'
import type { Models } from '../models/types.ts'
import { unquoteStrays } from '../report/quotes.ts'
import { NOT_THEIRS } from '../report/score.ts'
import type { Bug, Evidence, Report } from '../report/types.ts'
import { READER, reportPrompt } from './prompt.ts'
import type { Pattern, Progress, SessionPatterns } from './types.ts'

// A name already in use, with what happened the last time it came up.
export type Known = Pick<Pattern, 'name' | 'kind'> & { line: string }

// Something in the report that a pattern can stand on. Only quotes bring evidence with them.
export type Mark = { id: string; text: string; evidence: Evidence | null; bug: Bug | null; onlySlip: boolean }

export function knownFrom({ weak, strong }: Pick<Progress, 'weak' | 'strong'>): Known[] {
  return [...weak, ...strong].map(({ name, kind, moments }) => ({ name, kind, line: moments[0]!.what }))
}

export const patternShape = (marks: string[], known: string[]) =>
  z.object({
    patterns: z.array(
      z.object({
        what: z.string(),
        marks: z.array(z.enum(marks)),
        outcome: z.enum(['slipped', 'handled']),
        // The names themselves, since a wrong number in a list would go unnoticed. The model is held
        // to them, but not every model keeps the capitals, so they aren't checked as an enum here.
        known: known.length ? z.string().meta({ enum: known }).nullable() : z.null(),
        new_name: z.string().nullable(),
        kind: z.enum(['concept', 'habit']),
      }),
    ),
  })

export async function readPatterns({ report, known, models, signal }: {
  report: Report
  known: Known[]
  models: Models
  signal?: AbortSignal
}): Promise<SessionPatterns> {
  const marks = new Map(marksIn(report).map((mark) => [mark.id, mark]))
  // Without a single quote there was no session to speak of, and nothing to learn from it.
  if (![...marks.values()].some((mark) => mark.evidence)) return { patterns: [] }

  const schema = patternShape([...marks.keys()], known.map((k) => k.name))
  const prompt = reportPrompt(report, [...marks.values()], known)
  const reply = await models.json('grader', { system: READER, messages: [{ role: 'user', content: prompt }] }, schema, signal)

  const quotes = [...marks.values()].flatMap((mark) => mark.evidence?.quote ?? [])
  const patterns = new Map<string, Pattern>()
  const explained = new Set<Bug>()
  for (const { what, marks: ids, outcome, known: reused, new_name, kind } of reply.patterns) {
    const backing = [...new Set(ids)].map((m) => marks.get(m)!).filter((m) => outcome === 'slipped' || !m.onlySlip)
    const name = reused ?? new_name?.trim()
    if (!backing.length || !name) continue

    // One bug alone can't back two patterns.
    const bugs = new Set(backing.map((m) => m.bug))
    const onlyBug = bugs.size === 1 ? backing[0]!.bug : null
    if (onlyBug && explained.has(onlyBug)) continue
    if (onlyBug) explained.add(onlyBug)

    const same = known.find((k) => plain(k.name) === plain(name))
    const pattern: Pattern = {
      name: same?.name ?? name,
      kind: same?.kind ?? kind,
      outcome,
      what: unquoteStrays(what, quotes),
      evidence: different(backing.flatMap((m) => m.evidence ?? [])),
    }
    // A name counts once for a session, and a slip outweighs a time it went well.
    const earlier = patterns.get(plain(pattern.name))
    if (!earlier || (earlier.outcome === 'handled' && outcome === 'slipped')) patterns.set(plain(pattern.name), pattern)
  }
  return { patterns: [...patterns.values()] }
}

export function marksIn({ areas, bugs, neverAsked, fix }: Report): Mark[] {
  const quoted = (id: string, evidence: Evidence[], bug: Bug | null, onlySlip: boolean): Mark[] =>
    evidence.map((e, i) => ({ id: `${id}.${i + 1}`, text: e.quote, evidence: e, bug, onlySlip }))
  const said = (id: string, text: string, bug: Bug | null, onlySlip: boolean): Mark => ({ id, text, evidence: null, bug, onlySlip })

  return [
    ...areas.flatMap((a, i) => [said(`A${i + 1}`, `${a.name}, ${a.level ?? NOT_THEIRS}. ${a.why}`, null, false), ...quoted(`A${i + 1}`, a.evidence, null, false)]),
    ...bugs.flatMap((b, i) => {
      const slip = b.outcome !== 'caught'
      return [said(`B${i + 1}`, `${b.outcome}. ${b.what}`, b, slip), ...quoted(`B${i + 1}`, b.evidence, b, slip)]
    }),
    ...neverAsked.map((q, i) => said(`N${i + 1}`, `${q.about} (${q.stage}). The answer was: ${q.answer}`, null, true)),
    said('F1', fix, null, true),
  ]
}

const plain = (name: string) => name.toLowerCase()

const different = (evidence: Evidence[]) =>
  evidence.filter((e, i) => evidence.findIndex((other) => other.from === e.from && other.quote === e.quote) === i)
