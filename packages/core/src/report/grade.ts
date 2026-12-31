import { z } from 'zod'
import type { Models, Prompt } from '../models/types.ts'
import { hasCode, LEVELS } from '../pack/schema.ts'
import type { Level, Pack, Stage } from '../pack/schema.ts'
import { boardsIn } from '../session/board.ts'
import type { SessionEvent } from '../session/types.ts'
import { boardsToShow, boardWhen } from './design.ts'
import { whoWrote } from './assistant.ts'
import { testedLast } from './last-tests.ts'
import { graderSystem, sessionPrompt } from './prompt.ts'
import { findQuote, quotablesIn, strayQuotes, unquoteStrays } from './quotes.ts'
import { inOrder } from './record.ts'
import { SCALE, totalScore, worth } from './score.ts'
import type { AreaGrade, Bug, Evidence, Explained, Report } from './types.ts'

const Quotes = z.array(z.object({ quote: z.string(), from: z.string() }))
// The quotes and the reason come before the level so that the level follows from them.
const AreaReply = z.object({ evidence: Quotes, why: z.string(), level: z.enum([...LEVELS, 'left out']) })
const BugReply = z.object({
  what: z.string(),
  appeared: z.string(),
  evidence: Quotes,
  outcome: z.enum(['caught', 'told', 'never knew']),
  case: z.string().nullable(),
})

const CodeReply = z.object({
  shown: z.string(),
  said: z.string(),
  does: z.string(),
  evidence: Quotes,
  differs: z.string().nullable(),
  line: z.string().nullable(),
  resume: z.string().nullable(),
})

type Reply = {
  areas: Record<string, z.infer<typeof AreaReply>>
  bugs: z.infer<typeof BugReply>[]
  code?: z.infer<typeof CodeReply>[]
  asked: string[]
  fix: string
  summary: string
}

// `asked` is the keys of answers they asked for and never got. The app only knows which ones were given.
type Judged = Pick<Report, 'areas' | 'bugs' | 'code' | 'fix' | 'summary'> & { asked: string[] }

export async function gradeSession({ pack, personaName, events: saved, models }: {
  pack: Pack
  // Only for the top of the report. Nothing a persona file says reaches the grader.
  personaName: string
  events: SessionEvent[]
  models: Models
}): Promise<Report> {
  const events = inOrder(saved)
  const reached = events
    .filter((e) => e.type === 'stage_started')
    .flatMap((e) => pack.stages.filter((s) => s.id === e.stageId))
  const { asked, ...judged } = tookPart(events) ? await judge(pack, reached, events, models) : nothingToJudge(pack)

  const boards = boardsToShow(events, judged.areas.flatMap((area) => area.evidence))
  const ended = events.findLast((e) => e.type === 'ended')
  const told = new Set([...asked, ...events.filter((e) => e.type === 'told').map((e) => e.key)])
  return {
    packTitle: pack.meta.title,
    personaName,
    date: events.find((e) => e.type === 'started')?.date ?? '',
    minutes: oneDecimal((ended ?? events.at(-1))!.at / 60_000),
    why: ended?.why ?? 'lost',
    score: totalScore(judged.areas),
    scale: SCALE,
    ...(pack.meta.assistant && { written: whoWrote(events) }),
    ...judged,
    ...(boards && { boards }),
    stages: reached.map((stage) => stageResult(pack, stage, reached, events)),
    // Asking back is allowed in a behavioral round, but nobody has to.
    neverAsked:
      pack.meta.type === 'behavioral'
        ? []
        : reached.flatMap((stage) =>
            stage.answers.filter((a) => !told.has(a.key)).map(({ about, answer }) => ({ stage: stage.title, about, answer })),
          ),
  }
}

const oneDecimal = (n: number) => Math.round(n * 10) / 10

function tookPart(events: SessionEvent[]): boolean {
  return events.some(
    (e) =>
      (e.type === 'said' && e.who === 'you') ||
      e.type === 'asked' ||
      (e.type === 'board' && e.set.length > 0) ||
      (e.type === 'code' && e.text.split('\n').some((line, i) => line.trim() && e.authors[i] === 'you')),
  )
}

function nothingToJudge(pack: Pack): Judged {
  return {
    areas: pack.rubric.areas.map((area) => areaGrade(area, null, 'Nothing from you was heard or written, so there was nothing to judge.', [])),
    bugs: [],
    asked: [],
    fix: 'Say something out loud from the first question on, even if you are not sure of it. If you did, the app could not hear you, so check your microphone before the next one.',
    summary: 'The session ended before anything from you was heard or written, so there is nothing to grade.',
  }
}

export const replyShape = (areas: string[], ownCode: boolean) =>
  z.object({
    areas: z.object(Object.fromEntries(areas.map((id) => [id, AreaReply]))),
    bugs: z.array(BugReply),
    ...(ownCode && { code: z.array(CodeReply) }),
    asked: z.array(z.string()),
    fix: z.string(),
    summary: z.string(),
  })

async function judge(pack: Pack, reached: Stage[], events: SessionEvent[], models: Models): Promise<Judged> {
  const schema = replyShape(pack.rubric.areas.map(({ id }) => id), Boolean(pack.own))
  const prompt: Prompt = {
    system: graderSystem(pack),
    messages: [{ role: 'user', content: sessionPrompt(pack, reached, events) }],
  }
  const first = (await models.json('grader', prompt, schema)) as Reply
  const checked = check(pack, reached, events, first)
  if (!checked.problems.length) return checked.judged

  const second = (await models.json(
    'grader',
    {
      ...prompt,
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
  )) as Reply
  return check(pack, reached, events, second).judged
}

// Keeps what the session backs up and lists what it doesn't.
function check(pack: Pack, reached: Stage[], events: SessionEvent[], reply: Reply): { judged: Judged; problems: string[] } {
  const problems: string[] = []
  const quotable = quotablesIn(events)
  const boards = boardsIn(events)
  const session = [...[...quotable.values()].map((e) => e.text), ...reached.flatMap((s) => [s.say, s.statement ?? '', s.check.ask])]

  const evidence = (where: string, quotes: z.infer<typeof Quotes>): Evidence[] =>
    quotes.flatMap(({ from, quote }) => {
      const found = findQuote(quotable, from, quote)
      if ('evidence' in found) return [{ ...found.evidence, ...(boards.length && { board: boardWhen(boards, events, from)?.id }) }]
      problems.push(`${where}, quote from ${from}: ${found.problem}. The quote was: ${quote}`)
      return []
    })
  const prose = (where: string, text: string): string => {
    for (const quote of strayQuotes(text, session)) problems.push(`${where} puts words in quotation marks that nobody said or wrote: ${quote}`)
    return unquoteStrays(text, session)
  }

  const areas = pack.rubric.areas.map((area) => {
    const { level, why, evidence: quotes } = reply.areas[area.id]!
    if (level === 'left out') return areaGrade(area, null, prose(area.name, why), [])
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
    // A later bug that fails the same case is the one they were sent back for.
    const later = reply.bugs.filter((other) => other.case === bug.case).map((other) => quotable.get(other.appeared)?.at ?? 0).filter((at) => at > appeared.at)
    const pointedAt = events.some((e) => e.type === 'sent_back' && e.caseName === bug.case && e.at >= appeared.at && e.at < Math.min(...later))
    return [
      {
        what: prose(where, bug.what),
        at: appeared.at,
        outcome: pointedAt ? 'told' : bug.outcome,
        evidence: evidence(where, bug.evidence),
      },
    ]
  })
  const code = reply.code?.flatMap((one): Explained[] => {
    const shown = events.find((e) => e.type === 'shown' && e.id === one.shown)
    if (shown?.type !== 'shown') {
      problems.push(`code: nothing with the id ${one.shown} was on their screen`)
      return []
    }
    const { path, first, last, at, text } = shown
    const where = `${path}, lines ${first} to ${last}`
    // The name of the file and the line numbers aren't code.
    const lines = text.split('\n').slice(1).map((line) => line.replace(/^\d+\| /, ''))
    const line = one.line && lines.find((real) => real.trim() !== '' && real.trim() === one.line!.replace(/^\s*\d+\| ?/, '').trim())
    if (one.differs && !line) problems.push(`${where}: the line behind what differs is not in there, so that was taken out: ${one.line}`)
    const flagged = pack.stages.some((stage) => stage.chunks?.some((piece) => piece.mismatch && piece.path === path && piece.first === first && piece.last === last))
    return [
      {
        path,
        first,
        last,
        at,
        said: prose(where, one.said),
        does: prose(where, one.does),
        differs: one.differs && line ? prose(where, one.differs) : null,
        line: one.differs && line ? line.trim() : null,
        resume: one.resume && flagged ? prose(where, one.resume) : null,
        evidence: evidence(where, one.evidence),
      },
    ]
  })
  return {
    problems,
    judged: {
      areas,
      ...(code && { code }),
      bugs: bugs.sort((a, b) => a.at - b.at),
      asked: reply.asked,
      fix: prose('fix', reply.fix),
      summary: prose('summary', reply.summary),
    },
  }
}

function areaGrade({ id, name, weight }: Pack['rubric']['areas'][number], level: Level | null, why: string, evidence: Evidence[]): AreaGrade {
  return { id, name, weight, level, score: worth(level), why, evidence }
}

function stageResult(pack: Pack, stage: Stage, reached: Stage[], events: SessionEvent[]): Report['stages'][number] {
  const done = events.find((e) => e.type === 'stage_done' && e.stageId === stage.id)
  const tests = events.findLast((e) => e.type === 'tests' && e.stageId === stage.id)
  const known = new Set(reached.map((s) => s.id))
  // On a stage that was cut off, a run from before the last change says nothing about how it ended.
  const counts = done || testedLast(events, stage.id)
  // They can have run after the interview, when they couldn't in it.
  const ran = tests?.type === 'tests' ? tests.result.cases.filter((c) => c.status !== 'skipped') : []
  const moved = done?.type === 'stage_done' && done.moved === 'untested' && ran.length > 0 ? (ran.every((c) => c.status === 'pass') ? 'passed' : 'broken') : done?.type === 'stage_done' && done.moved
  return {
    title: stage.title,
    startedAt: events.find((e) => e.type === 'stage_started' && e.stageId === stage.id)!.at,
    doneAt: done?.at ?? null,
    // With no code there never were any hidden tests to say something about.
    moved: !moved ? null : hasCode(pack.meta.type) || moved === 'skipped' ? moved : 'talked',
    tests: tests?.type === 'tests' && counts ? { ...tests.result, cases: tests.result.cases.filter((c) => known.has(c.stage)) } : null,
  }
}
