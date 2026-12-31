import type { SessionEvent } from '../session/types.ts'
import { describeBoard } from '../session/board.ts'
import { boardEntries } from './design.ts'
import { inOrder } from './record.ts'
import { clock } from './time.ts'
import type { Evidence, Report } from './types.ts'

const ENDED = { finished: 'every stage done', time: 'time ran out', stopped: 'you stopped it', lost: 'the app closed before the end' }
const MOVED: Record<string, string> = {
  passed: 'hidden tests passed',
  broken: 'moved on with hidden tests failing',
  untested: 'no hidden tests ran',
  talked: 'finished',
  skipped: 'you skipped the rest of it',
}
const OUTCOME = { caught: 'You caught it.', told: 'You had to be told.', 'never knew': 'You never knew.' }

const LEFT_OUT = 'not in the score'

export function reportMarkdown(report: Report): string {
  const { areas, stages, bugs, code = [], boards = [], neverAsked } = report
  return blocks([
    `# ${report.packTitle}: ${report.score === null ? 'no score' : `${report.score.toFixed(1)} out of 10`}`,
    `${new Date(report.date).toLocaleDateString('en-US', { dateStyle: 'long' })}, ${report.personaName}, ${length(report.minutes)}, ${ENDED[report.why]}`,
    report.summary,
    '## Areas',
    report.written,
    `| Area | Level | Score | Weight |\n|---|---|---|---|\n${areas
      .map((a) => `| ${a.name.replaceAll('|', '\\|')} | ${a.level ?? LEFT_OUT} | ${a.score?.toFixed(1) ?? ''} | ${a.weight} |`)
      .join('\n')}`,
    ...areas.flatMap((a) => [
      `### ${a.name}: ${a.level ?? LEFT_OUT}`,
      a.why,
      ...a.evidence.map(quote),
    ]),
    '## Stages',
    ...stages.flatMap((s) => [
      `### ${s.title}`,
      s.doneAt === null
        ? `Started at ${clock(s.startedAt)}, ${unfinished(s.tests, report.why)}`
        : `${clock(s.startedAt)} to ${clock(s.doneAt)}, ${MOVED[s.moved ?? 'untested']}.`,
      s.tests && testResult(s.tests),
    ]),
    bugs.length > 0 && '## Bugs',
    ...bugs.flatMap((b) => [`**${clock(b.at)}** ${b.what} ${OUTCOME[b.outcome]}`, ...b.evidence.map(quote)]),
    code.length > 0 && '## Your code',
    ...code.flatMap((c) => [
      `### ${c.path}, lines ${c.first} to ${c.last}`,
      `**You said:** ${c.said}`,
      ...c.evidence.map(quote),
      `**It does:** ${c.does}`,
      c.differs && `**Where that doesn't fit:** ${c.differs}`,
      c.line && fenced(c.line),
      c.resume && `**Your resume:** ${c.resume}`,
    ]),
    boards.length > 0 && `## The whiteboard at the end\n\n${asList(describeBoard(boards.at(-1)!.board)) || 'Nothing on it.'}`,
    neverAsked.length > 0 && '## What you should have asked',
    neverAsked.map((q) => `- ${q.about} (${q.stage}): ${q.answer}`).join('\n'),
    '## The one fix',
    report.fix,
  ])
}

const TOOK = { accepted: 'took', edited: 'changed and took', rejected: 'turned down' }

export function transcriptMarkdown(events: SessionEvent[]): string {
  const all = inOrder(events)
  const drawn = boardEntries(all)
  return blocks(
    all.map((e) => {
      if (e.type === 'stage_started') return `## ${clock(e.at)} ${e.stageId}`
      if (e.type === 'asked') return `**${clock(e.at)} You, to the assistant:** ${e.text}`
      if (e.type === 'assistant') return `**${clock(e.at)} Assistant:** ${e.text}`
      if (e.type === 'decided') return `${clock(e.at)} You ${TOOK[e.how]} the assistant's change ${e.id} to ${e.path}.`
      if (e.type === 'said') return `**${clock(e.at)} ${e.who === 'you' ? 'You' : 'Interviewer'}:** ${e.text}`
      if (e.type === 'board') return drawn.get(e.id)!.length ? `${clock(e.at)} On the whiteboard:\n\n\`\`\`diff\n${drawn.get(e.id)!.join('\n')}\n\`\`\`` : null
      if (e.type === 'run') return `${clock(e.at)} You ran the code: ${e.result.phase} ${e.result.ok ? 'worked' : e.result.code === null ? 'was stopped' : 'failed'}.`
      return null
    }),
  )
}

export const blocks = (parts: (string | null | false | undefined)[]) => `${parts.filter(Boolean).join('\n\n')}\n`

const length = (minutes: number) => (minutes < 1 ? 'under a minute' : `${Math.round(minutes)} min`)

export function quote({ at, kind, quote, assistant }: Evidence): string {
  if (assistant === 'asked') return `> ${quote.replaceAll('\n', '\n> ')} (${clock(at)}, typed to the assistant)`
  if (assistant) return `At ${clock(at)}, by the assistant:\n\n${fenced(quote)}`
  if (kind === 'words') return `> ${quote.replaceAll('\n', '\n> ')} (${clock(at)})`
  if (kind === 'board') return `On the whiteboard at ${clock(at)}:\n\n${asList(quote)}`
  return `At ${clock(at)}:\n\n${fenced(quote)}`
}

const asList = (lines: string) => lines.replace(/^(?=.)/gm, '- ')

function fenced(code: string): string {
  const longest = Math.max(2, ...[...code.matchAll(/`+/g)].map((m) => m[0].length))
  const fence = '`'.repeat(longest + 1)
  return `${fence}\n${code}\n${fence}`
}

function unfinished(tests: Report['stages'][number]['tests'], why: Report['why']): string {
  const how = why === 'time' ? 'not finished in time' : 'not finished'
  const counted = tests?.built ? tests.cases.filter((c) => c.status !== 'skipped') : []
  if (!counted.length) return `${how}.`
  const passed = counted.filter((c) => c.status === 'pass').length
  return `${how}, ${passed ? 'but' : 'and'} your last code passes ${passed} of ${counted.length} hidden tests.`
}

function testResult({ built, cases }: NonNullable<Report['stages'][number]['tests']>): string {
  if (!built) return 'The code did not build, so no hidden test ran.'
  return cases.map((c) => `- ${c.status}: ${c.try}`).join('\n')
}
