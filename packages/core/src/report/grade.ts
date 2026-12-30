import { z } from 'zod'
import type { Models, Prompt } from '../models/types.ts'
import { LEVELS } from '../pack/schema.ts'
import type { Level, Pack, Stage, Style } from '../pack/schema.ts'
import type { SessionEvent } from '../session/types.ts'
import { GRADER, sessionPrompt } from './prompt.ts'
import { findQuote, strayQuotes, unquoteStrays } from './quotes.ts'
import type { Quotable } from './quotes.ts'
import { inOrder } from './record.ts'
import type { AreaGrade, Bug, Evidence, Report } from './types.ts'

const Quotes = z.array(z.object({ from: z.string(), quote: z.string() }))
// The quotes and the reason come before the level so that the level follows from them.
const AreaReply = z.object({ evidence: Quotes, why: z.string(), level: z.enum(LEVELS) })
const BugReply = z.object({
  what: z.string(),
  appeared: z.string(),
  evidence: Quotes,
  outcome: z.enum(['caught', 'told', 'never knew']),
  case: z.string().nullable(),
})

type Reply = {
  areas: Record<string, z.infer<typeof AreaReply>>
  bugs: z.infer<typeof BugReply>[]
  fix: string
  summary: string
}

type Judged = Pick<Report, 'areas' | 'bugs' | 'fix' | 'summary'>

export async function gradeSession({ pack, style, events: saved, models }: {
  pack: Pack
  style: Style
  events: SessionEvent[]
  models: Models
}): Promise<Report> {
  const events = inOrder(saved)
  const reached = events
    .filter((e) => e.type === 'stage_started')
    .flatMap((e) => pack.stages.filter((s) => s.id === e.stageId))
  const judged = tookPart(events) ? await judge(pack, reached, events, models) : nothingToJudge(pack)

  const ended = events.findLast((e) => e.type === 'ended')
  const told = new Set(events.filter((e) => e.type === 'told').map((e) => e.key))
  return {
    packTitle: pack.meta.title,
    styleName: style.name,
    date: events.find((e) => e.type === 'started')?.date ?? '',
    minutes: oneDecimal((ended ?? events.at(-1))!.at / 60_000),
    why: ended?.why ?? 'stopped',
    score: totalScore(judged.areas),
    ...judged,
    stages: reached.map((stage) => stageResult(stage, reached, events)),
    neverAsked: reached.flatMap((stage) =>
      stage.answers.filter((a) => !told.has(a.key)).map(({ about, answer }) => ({ stage: stage.title, about, answer })),
    ),
  }
}

const oneDecimal = (n: number) => Math.round(n * 10) / 10
// Rounded here, so that the total adds up from the scores the report shows.
const levelScore = (level: Level) => oneDecimal((LEVELS.indexOf(level) / 3) * 10)

export function totalScore(areas: Pick<AreaGrade, 'level' | 'weight'>[]): number {
  const weight = areas.reduce((sum, a) => sum + a.weight, 0)
  return oneDecimal(areas.reduce((sum, a) => sum + levelScore(a.level) * a.weight, 0) / weight)
}

function tookPart(events: SessionEvent[]): boolean {
  return events.some(
    (e) =>
      (e.type === 'said' && e.who === 'you') ||
      (e.type === 'code' && e.text.split('\n').some((line, i) => line.trim() && e.authors[i] === 'you')),
  )
}

function nothingToJudge(pack: Pack): Judged {
  return {
    areas: pack.rubric.areas.map((area) => areaGrade(area, 'miss', 'You said nothing and wrote nothing, so there was nothing to judge.', [])),
    bugs: [],
    fix: 'Take part. Start by saying out loud what you think the problem is asking.',
    summary: 'The session ended before you said or wrote anything. The score is zero because there is nothing to grade.',
  }
}

async function judge(pack: Pack, reached: Stage[], events: SessionEvent[], models: Models): Promise<Judged> {
  const schema = z.object({
    areas: z.object(Object.fromEntries(pack.rubric.areas.map((a) => [a.id, AreaReply]))),
    bugs: z.array(BugReply),
    fix: z.string(),
    summary: z.string(),
  })
  const prompt: Prompt = {
    system: GRADER,
    messages: [{ role: 'user', content: sessionPrompt(pack, reached, events) }],
  }
  const first: Reply = await models.json('grader', prompt, schema)
  const checked = check(pack, reached, events, first)
  if (!checked.problems.length) return checked.judged

  const second: Reply = await models.json(
    'grader',
    {
      system: GRADER,
      messages: [
        ...prompt.messages,
        { role: 'assistant', content: JSON.stringify(first) },
        {
          role: 'user',
          content: `These did not check out:\n${checked.problems.map((p) => `- ${p}`).join('\n')}\n\nSend the whole report again with each one corrected or taken out. If a level leaned on a quote that isn't there, change the level.`,
        },
      ],
    },
    schema,
  )
  return check(pack, reached, events, second).judged
}

// Keeps what the session backs up and lists what it doesn't.
function check(pack: Pack, reached: Stage[], events: SessionEvent[], reply: Reply): { judged: Judged; problems: string[] } {
  const problems: string[] = []
  const quotable = new Map<string, Quotable>()
  for (const e of events) if (e.type === 'said' || e.type === 'code') quotable.set(e.id, e)
  const session = [...[...quotable.values()].map((e) => e.text), ...reached.flatMap((s) => [s.say, s.statement ?? '', s.check.ask])]

  const evidence = (where: string, quotes: z.infer<typeof Quotes>): Evidence[] =>
    quotes.flatMap(({ from, quote }) => {
      const found = findQuote(quotable, from, quote)
      if ('evidence' in found) return [found.evidence]
      problems.push(`${where}, quote from ${from}: ${found.problem}. The quote was: ${quote}`)
      return []
    })
  const prose = (where: string, text: string): string => {
    for (const quote of strayQuotes(text, session)) problems.push(`${where} puts words in quotation marks that nobody said or wrote: ${quote}`)
    return unquoteStrays(text, session)
  }

  const areas = pack.rubric.areas.map((area) => {
    const { level, why, evidence: quotes } = reply.areas[area.id]!
    const backing = evidence(area.name, quotes)
    if (level === 'miss' || backing.length) return areaGrade(area, level, prose(area.name, why), backing)
    problems.push(`${area.name} is ${level}, but no real quote of the candidate backs it up. Only a miss may have none`)
    const unbacked = `The grader called this ${level}, but nothing you said or wrote was found to back that up, so it earns nothing.`
    return areaGrade(area, 'miss', unbacked, [])
  })
  const bugs = reply.bugs.flatMap((bug): Bug[] => {
    const where = `Bug (${bug.what})`
    const appeared = quotable.get(bug.appeared)
    if (appeared?.type !== 'code') {
      problems.push(`${where}: there is no code event with the id ${bug.appeared}`)
      return []
    }
    const pointedAt = events.some((e) => e.type === 'sent_back' && e.caseName === bug.case && e.at >= appeared.at)
    return [
      {
        what: prose(where, bug.what),
        at: appeared.at,
        outcome: pointedAt ? 'told' : bug.outcome,
        evidence: evidence(where, bug.evidence),
      },
    ]
  })
  return {
    problems,
    judged: {
      areas,
      bugs: bugs.sort((a, b) => a.at - b.at),
      fix: prose('fix', reply.fix),
      summary: prose('summary', reply.summary),
    },
  }
}

function areaGrade({ id, name, weight }: Pack['rubric']['areas'][number], level: Level, why: string, evidence: Evidence[]): AreaGrade {
  return { id, name, weight, level, score: levelScore(level), why, evidence }
}

function stageResult(stage: Stage, reached: Stage[], events: SessionEvent[]): Report['stages'][number] {
  const done = events.find((e) => e.type === 'stage_done' && e.stageId === stage.id)
  const tests = events.findLast((e) => e.type === 'tests' && e.stageId === stage.id)
  const known = new Set(reached.map((s) => s.id))
  return {
    title: stage.title,
    startedAt: events.find((e) => e.type === 'stage_started' && e.stageId === stage.id)!.at,
    doneAt: done?.at ?? null,
    moved: done?.type === 'stage_done' ? done.moved : null,
    tests: tests?.type === 'tests' ? { ...tests.result, cases: tests.result.cases.filter((c) => known.has(c.stage)) } : null,
  }
}
