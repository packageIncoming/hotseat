import {
  addDays,
  changePlan,
  dayFrom,
  emptyPlan,
  fileTrouble,
  followPlan,
  isOpen,
  kindOf,
  kindsFrom,
  openStore,
  PlanFile,
  readRecord,
  slipsFrom,
  weekdayOf,
  type Item,
  type Facts,
  type Plan,
  type Practised,
} from '@hotseat/core'
import { app } from 'electron'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Schedule, ScheduleApi } from '../shared/schedule.ts'
import { controls, pickedPack, surprisePack, type Problems, type Room } from './interview.ts'
import { writeJson } from './json.ts'
import { readKey } from './keys.ts'
import { allPacks } from './packs.ts'
import { progressSoFar } from './progress.ts'
import { readSettings } from './settings.ts'

const file = () => join(app.getPath('home'), 'Hotseat', 'plan.json')

// One that can't be read is never written over.
async function readPlan(): Promise<Plan> {
  const text = await readFile(file(), 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return null
    throw new Error(`Your plan can't be read: ${file()}. ${fileTrouble(error)}`)
  })
  if (text === null) return emptyPlan(new Date())
  try {
    return PlanFile.parse(JSON.parse(text))
  } catch {
    throw new Error(`Your plan can't be read. Put ${file()} right, or delete it to start over.`)
  }
}

// How a session ended never changes, so it is only looked up once.
const ended = new Map<string, { why: string; minutes: number }>()

async function lookAround(): Promise<Facts> {
  const packs = new Map((await allPacks()).flatMap(({ id, loaded }) => (loaded.ok ? [[id, loaded.pack.meta]] : [])))
  const store = openStore((await readSettings()).sessionsDir)
  const sessions = store.list().flatMap(({ id, graded, old, score }): Practised[] => {
    const started = store.started(id)
    const record = readRecord(store.folder(id))
    const meta = record?.pack.meta ?? packs.get(started?.packId ?? '')
    if (!started || !meta) return []
    if (!ended.has(id)) {
      const report = graded ? store.report(id) : null
      const events = report ? [] : store.events(id)
      const last = events.findLast(({ type }) => type === 'ended') ?? events.at(-1)
      if (report) ended.set(id, { why: report.why, minutes: report.minutes })
      else if (last?.type === 'ended') ended.set(id, { why: last.why, minutes: last.at / 60_000 })
      // Cut off by a crash or a power cut.
      else if (last && !controls()) ended.set(id, { why: 'lost', minutes: last.at / 60_000 })
    }
    const end = ended.get(id)
    return [
      {
        id,
        packId: started.packId,
        kind: record ? 'leetcode' : kindOf(meta),
        day: dayFrom(new Date(started.date)),
        at: started.date,
        score,
        old,
        // One that was given up or cut off before half of it was over isn't practice.
        counts: end !== undefined && (end.why === 'finished' || end.why === 'time' || end.minutes >= meta.minutes / 2),
      },
    ]
  })
  // An onsite with all its rounds done is one thing, and they aren't counted a second time by themselves.
  for (const onsite of store.onsites()) {
    const ids = onsite.rounds.map(({ sessionId }) => sessionId)
    const whole = !ids.includes(null)
    if (whole || isOpen(onsite)) for (const one of sessions) if (ids.includes(one.id)) Object.assign(one, { counts: false, round: whole ? 'whole' : 'going' })
    if (!whole) continue
    const card = store.scorecard(onsite.id)
    const at = sessions.find(({ id }) => id === ids.at(-1))?.at ?? onsite.date
    sessions.push({ id: onsite.id, packId: '', kind: 'onsite', day: dayFrom(new Date(onsite.date)), at, score: card?.score ?? null, old: card !== null && !card.scale, counts: true })
  }
  const lengths = [...packs.values()].map((meta) => ({ kind: kindOf(meta), minutes: meta.minutes }))
  return {
    today: dayFrom(new Date()),
    kinds: kindsFrom(lengths, (await readKey('leetcode')) !== null),
    sessions,
    slips: slipsFrom((await progressSoFar()).weak, sessions),
  }
}

let facts: Facts | null = null

// One after the other, so that no change is lost to another one.
let line: Promise<unknown> = Promise.resolve()
function inLine<T>(work: () => Promise<T>): Promise<T> {
  const mine = line.then(work)
  line = mine.catch(() => {})
  return mine
}

const follow = (change: (plan: Plan, facts: Facts) => ReturnType<typeof followPlan>) =>
  inLine(async (): Promise<Schedule> => {
    facts = await lookAround()
    const before = await readPlan()
    const { plan, counts } = change(before, facts)
    const empty = plan.interviews.length + plan.items.length === 0
    if (JSON.stringify(plan) !== JSON.stringify(before) && !(empty && before.items.length + before.interviews.length === 0)) await writeJson(file(), plan)
    return { ...facts, plan, counts }
  })

// The interview for one that is planned: the one they chose, or any of its kind that fits the day
// next to what else there is. The day before an interview stays as light as it was planned.
async function roomFor({ id, kind, packId, minutes, day }: Item, plan: Plan): Promise<Room | Problems> {
  if (packId) return pickedPack(packId)
  const others = plan.items.filter((one) => one.day === day && one.id !== id && (one.state === 'planned' || one.state === 'done'))
  const eve = plan.interviews.some(({ date }) => date === addDays(day, 1))
  const most = eve ? minutes : Math.max(minutes, others.reduce((left, one) => left - one.minutes, plan.minutes[weekdayOf(day)]!))
  const packs = (await allPacks()).flatMap(({ loaded }) => (loaded.ok && kindOf(loaded.pack.meta) === kind ? loaded.pack : []))
  const fits = packs.filter(({ meta }) => meta.minutes <= most)
  return surprisePack((fits.length > 0 ? fits : packs).map(({ id }) => id))
}

type Outside = { open(choose: () => Promise<Room | Problems>, personaId: string | null, rematch: boolean): ReturnType<ScheduleApi['open']> }

export const scheduleCalls = ({ open }: Outside): ScheduleApi => ({
  now: () => follow(followPlan),
  change: (change) => follow((plan, facts) => changePlan(plan, change, facts)),
  async preview(draft) {
    facts ??= await lookAround()
    const { counts, plan } = changePlan(await readPlan(), { type: 'interview', draft }, facts)
    return counts[draft.id ?? plan.interviews.at(-1)!.id]!
  },
  async open(itemId, personaId, rematch) {
    const plan = await readPlan()
    const item = plan.items.find(({ id }) => id === itemId)
    if (!item) return { ok: false, problems: ['That is no longer in your plan.'] }
    return open(() => roomFor(item, plan), personaId, rematch)
  },
})
