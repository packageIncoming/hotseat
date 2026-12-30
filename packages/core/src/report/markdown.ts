import type { SessionEvent } from '../session/types.ts'
import { inOrder } from './record.ts'
import { clock } from './time.ts'
import type { Evidence, Report } from './types.ts'

const ENDED = { finished: 'every stage done', time: 'time ran out', stopped: 'you stopped it' }
const MOVED: Record<string, string> = {
  passed: 'hidden tests passed',
  broken: 'moved on with hidden tests failing',
  untested: 'no hidden tests ran',
}
const OUTCOME = { caught: 'You caught it.', told: 'You had to be told.', 'never knew': 'You never knew.' }

export function reportMarkdown(report: Report): string {
  const { areas, stages, bugs, neverAsked } = report
  return blocks([
    `# ${report.packTitle}: ${report.score.toFixed(1)} out of 10`,
    `${new Date(report.date).toLocaleDateString('en-US', { dateStyle: 'long' })}, ${report.styleName}, ${length(report.minutes)}, ${ENDED[report.why]}`,
    report.summary,
    '## Areas',
    `| Area | Level | Score | Weight |\n|---|---|---|---|\n${areas
      .map((a) => `| ${a.name.replaceAll('|', '\\|')} | ${a.level} | ${a.score.toFixed(1)} | ${a.weight} |`)
      .join('\n')}`,
    ...areas.flatMap((a) => [
      `### ${a.name}: ${a.level}`,
      a.why,
      a.evidence.length === 0 && a.level !== 'miss' && 'Nothing you said or wrote was quoted for this.',
      ...a.evidence.map(quote),
    ]),
    '## Stages',
    ...stages.flatMap((s) => [
      `### ${s.title}`,
      s.doneAt === null
        ? `Started at ${clock(s.startedAt)}, not finished.`
        : `${clock(s.startedAt)} to ${clock(s.doneAt)}, ${MOVED[s.moved ?? 'untested']}.`,
      s.tests && testResult(s.tests),
    ]),
    bugs.length > 0 && '## Bugs',
    ...bugs.flatMap((b) => [`**${clock(b.at)}** ${b.what} ${OUTCOME[b.outcome]}`, ...b.evidence.map(quote)]),
    neverAsked.length > 0 && '## What you should have asked',
    neverAsked.map((q) => `- ${q.about} (${q.stage}): ${q.answer}`).join('\n'),
    '## The one fix',
    report.fix,
  ])
}

export function transcriptMarkdown(events: SessionEvent[]): string {
  return blocks(
    inOrder(events).map((e) => {
      if (e.type === 'stage_started') return `## ${clock(e.at)} ${e.stageId}`
      if (e.type === 'said') return `**${clock(e.at)} ${e.who === 'you' ? 'You' : 'Interviewer'}:** ${e.text}`
      if (e.type === 'run') return `${clock(e.at)} You ran the code: ${e.result.phase} ${e.result.ok ? 'worked' : 'failed'}.`
      return null
    }),
  )
}

const blocks = (parts: (string | null | false)[]) => `${parts.filter(Boolean).join('\n\n')}\n`

const length = (minutes: number) => (minutes < 1 ? 'under a minute' : `${Math.round(minutes)} min`)

function quote({ at, kind, quote }: Evidence): string {
  if (kind === 'words') return `> ${quote.replaceAll('\n', '\n> ')} (${clock(at)})`
  return `At ${clock(at)}:\n\n${fenced(quote)}`
}

function fenced(code: string): string {
  const longest = Math.max(2, ...[...code.matchAll(/`+/g)].map((m) => m[0].length))
  const fence = '`'.repeat(longest + 1)
  return `${fence}\n${code}\n${fence}`
}

function testResult({ built, cases }: NonNullable<Report['stages'][number]['tests']>): string {
  if (!built) return 'The code did not build, so no hidden test ran.'
  return cases.map((c) => `- ${c.status}: ${c.try}`).join('\n')
}
