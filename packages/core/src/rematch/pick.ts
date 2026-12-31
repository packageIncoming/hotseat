import { z } from 'zod'
import type { Models } from '../models/types.ts'
import type { Pack } from '../pack/schema.ts'
import type { Topic } from '../progress/types.ts'
import { PICKER, pickPrompt } from './prompt.ts'
import type { Target } from './types.ts'

const MOST = 3
// The list is sorted by what slips most and latest, so what is left out hardly matters any more.
const LOOKED_AT = 12

export const targetShape = (names: string[]) =>
  z.object({
    targets: z.array(
      z.object({
        moment: z.string(),
        setup: z.string(),
        holding: z.string(),
        // Not checked as an enum, since not every model keeps the capitals.
        name: z.string().meta({ enum: names }),
      }),
    ),
  })

// Gives fewer than two, or none, when the interview can't test more of them.
export async function pickTargets({ pack, weak, models }: { pack: Pack; weak: Topic[]; models: Models }): Promise<Target[]> {
  const topics = weak.slice(0, LOOKED_AT)
  if (!topics.length) return []

  const schema = targetShape(topics.map((t) => t.name))
  const prompt = { system: PICKER, messages: [{ role: 'user' as const, content: pickPrompt(pack, topics) }] }
  const reply = await models.json('background', prompt, schema)

  const targets = new Map<string, Target>()
  for (const { name, moment, setup, holding } of reply.targets) {
    const topic = topics.find((t) => t.name.toLowerCase() === name.trim().toLowerCase())
    if (!topic || targets.has(topic.name)) continue
    const { date, outcome, what } = topic.moments[0]!
    targets.set(topic.name, { name: topic.name, kind: topic.kind, last: { date, outcome, what }, moment, setup, holding })
  }
  return [...targets.values()].slice(0, MOST)
}
