import { SCALE } from '../report/score.ts'
import type { Report } from '../report/types.ts'
import type { Moment, Progress, SessionPatterns, Topic } from './types.ts'

export type GradedSession = {
  id: string
  report: Report
  type: Progress['sessions'][number]['type']
  patterns: SessionPatterns | null
}

export function progressFrom(graded: GradedSession[]): Progress {
  const sessions = graded.toSorted((a, b) => a.report.date.localeCompare(b.report.date) || a.id.localeCompare(b.id))
  const newest = sessions.toReversed()

  const found = new Map<string, Pick<Topic, 'name' | 'kind' | 'moments'>>()
  for (const { id, report, patterns } of newest)
    for (const { name, kind, outcome, what, evidence } of patterns?.patterns ?? []) {
      if (!found.has(name)) found.set(name, { name, kind, moments: [] })
      found.get(name)!.moments.push({ sessionId: id, packTitle: report.packTitle, date: report.date, outcome, what, evidence })
    }
  const topics = [...found.values()].map((topic): Topic => {
    const { moments } = topic
    const slipped = moments.filter((m) => m.outcome === 'slipped').length
    const improving = slipped > 0 && moments.slice(0, 2).every((m) => m.outcome === 'handled')
    return { ...topic, slipped, handled: moments.length - slipped, improving }
  })

  const ages = new Map(newest.map((s, age) => [s.id, age]))
  const isWeak = (t: Topic) => t.slipped > 0 && !t.improving
  return {
    sessions: sessions.map(({ id, type, report }) => ({
      id,
      packTitle: report.packTitle,
      type,
      personaName: report.personaName,
      date: report.date,
      minutes: report.minutes,
      old: report.scale !== SCALE,
      score: report.score,
      areas: report.areas.map(({ id, name, score }) => ({ id, name, score })),
    })),
    weak: topics.filter(isWeak).sort(mostOf('slipped', ages)),
    strong: topics.filter((t) => !isWeak(t)).sort(mostOf('handled', ages)),
    unread: sessions.filter((s) => !s.patterns).map((s) => s.id),
  }
}

// Once isn't a trend, so whatever happened more than once comes first. Then often and recent:
// each time counts for a fifth less with every session since. Only the order comes from this.
function mostOf(outcome: Moment['outcome'], ages: Map<string, number>) {
  const weigh = ({ moments }: Topic) => {
    const times = moments.filter((m) => m.outcome === outcome)
    return { again: times.length > 1 ? 1 : 0, pull: times.reduce((sum, m) => sum + 0.8 ** ages.get(m.sessionId)!, 0) }
  }
  return (a: Topic, b: Topic) => {
    const [x, y] = [weigh(a), weigh(b)]
    return y.again - x.again || y.pull - x.pull
  }
}
