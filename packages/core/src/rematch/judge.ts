import { z } from 'zod'
import type { Models, Prompt } from '../models/types.ts'
import type { Pack } from '../pack/schema.ts'
import { sessionPrompt } from '../report/prompt.ts'
import { findQuote, unquoteStrays } from '../report/quotes.ts'
import type { Quotable } from '../report/quotes.ts'
import { inOrder } from '../report/record.ts'
import type { Report } from '../report/types.ts'
import type { SessionEvent } from '../session/types.ts'
import { JUDGE, JUDGE_STORIES, judgePrompt } from './prompt.ts'
import type { Found, Target } from './types.ts'

const Reply = z.object({
  evidence: z.array(z.object({ from: z.string(), quote: z.string() })),
  what: z.string(),
  outcome: z.enum(['handled', 'slipped', 'never came up']),
  compared: z.string().nullable(),
})
type Reply = z.infer<typeof Reply>

// Comes after the report, which knows nothing about earlier sessions, and changes nothing in it.
export async function judgeTargets({ targets, pack, report, events: saved, models }: {
  targets: Target[]
  pack: Pack
  report: Report
  events: SessionEvent[]
  models: Models
}): Promise<Found[]> {
  if (!targets.length) return []
  const events = inOrder(saved)
  const quotable = new Map<string, Quotable>()
  for (const e of events) if (e.type === 'said' || e.type === 'code') quotable.set(e.id, e)
  const theirs = [...quotable.values()].some((e) => (e.type === 'said' ? e.who === 'you' : e.authors.includes('you')))
  if (!theirs) return targets.map((target) => never(target, 'You said nothing and wrote nothing.'))

  const reached = events.flatMap((e) => (e.type === 'stage_started' ? pack.stages.filter((s) => s.id === e.stageId) : []))
  const prompt: Prompt = {
    system: pack.meta.type === 'behavioral' ? JUDGE + JUDGE_STORIES : JUDGE,
    messages: [{ role: 'user', content: judgePrompt(targets, report, sessionPrompt(pack, reached, events)) }],
    effort: 'medium',
  }
  const schema = z.object(Object.fromEntries(targets.map((_, i) => [`p${i + 1}`, Reply])))
  const texts = [...quotable.values()].map((e) => e.text)

  const check = (reply: Record<string, Reply>) => {
    const problems: string[] = []
    const found = targets.map((target, i): Found => {
      const { evidence: quotes, what, outcome, compared } = reply[`p${i + 1}`]!
      if (outcome === 'never came up') return never(target, unquoteStrays(what, texts))
      const evidence = quotes.flatMap(({ from, quote }) => {
        const result = findQuote(quotable, from, quote)
        if ('evidence' in result) return [result.evidence]
        problems.push(`p${i + 1}, quote from ${from}: ${result.problem}. The quote was: ${quote}`)
        return []
      })
      if (!evidence.length) {
        problems.push(`p${i + 1} is ${outcome}, but no real quote of the candidate shows it`)
        return never(target, 'Nothing you said or wrote was found that shows it either way, so it counts for nothing.')
      }
      return {
        name: target.name,
        kind: target.kind,
        outcome,
        what: unquoteStrays(what, texts),
        compared: compared && unquoteStrays(compared, texts),
        evidence,
      }
    })
    return { found, problems }
  }

  const first = await models.json('grader', prompt, schema)
  const checked = check(first)
  if (!checked.problems.length) return checked.found
  const again = `These did not check out:\n${checked.problems.map((p) => `- ${p}`).join('\n')}\n\nSend all of it again with each one corrected or taken out. If an outcome leaned on a quote that isn't there, change the outcome.`
  const messages: Prompt['messages'] = [
    ...prompt.messages,
    { role: 'assistant', content: JSON.stringify(first) },
    { role: 'user', content: again },
  ]
  return check(await models.json('grader', { ...prompt, messages }, schema)).found
}

const never = ({ name, kind }: Target, what: string): Found => ({ name, kind, outcome: 'never came up', what, compared: null, evidence: [] })
