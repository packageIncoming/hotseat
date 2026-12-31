import {
  createModels,
  isOpen,
  kindName,
  kindOf,
  kindsFrom,
  nextRound,
  ONSITE,
  readDay,
  seatInterviewers,
  type GradedRound,
  type Onsite,
  type OnsiteRound,
  type Scorecard,
  type SessionUpdate,
  type Store,
} from '@hotseat/core'
import { basename } from 'node:path'
import type { PastSession } from '../shared/api.ts'
import type { OnsiteApi, OnsiteCard, OnsitePlan } from '../shared/onsite.ts'
import { letSleep, stayAwake } from './awake.ts'
import { hadBefore, openInterview, pastSessions, reportFor, setUp, surprises, whatsWrong, type Problems } from './interview.ts'
import { readKey } from './keys.ts'
import { allowed, allPacks, findPack } from './packs.ts'
import { allPersonas } from './personas.ts'
import { readNew } from './progress.ts'
import { putSessionAway, sessionStore as store, storeHere } from './places.ts'
import { readSettings } from './settings.ts'

type Outside = { onUpdate(update: SessionUpdate): void }

const MINUTE = 60_000
const LONGER = 5 * MINUTE


function find(sessions: Store, id: string): Onsite {
  const onsite = sessions.onsites().find((one) => one.id === id)
  if (!onsite) throw new Error('This onsite is no longer in your sessions folder.')
  return onsite
}

function cardOf(onsite: Onsite): OnsiteCard {
  const { id, date, nextAt, rounds } = onsite
  const open = isOpen(onsite)
  return {
    id,
    date,
    open,
    nextAt,
    rounds: rounds.map(({ kind, minutes, sessionId }) => ({ kind: kindName(kind), minutes, done: sessionId !== null, sessionId: open ? null : sessionId })),
  }
}

// Draws whatever is left to a surprise, and tries all of it, so that nothing turns out to be broken
// halfway through the day.
async function choosePacks({ rounds }: OnsitePlan): Promise<Pick<OnsiteRound, 'packId' | 'minutes'>[] | { problems: Problems }> {
  const taken = new Set(rounds.map(({ packId }) => packId))
  const chosen: Pick<OnsiteRound, 'packId' | 'minutes'>[] = []
  // One question for the whole day, before the first of them is tried.
  const all = (await allPacks()).flatMap(({ loaded }) => (loaded.ok ? loaded.pack : []))
  const drawnKinds = new Set(rounds.flatMap(({ kind, packId }) => (packId ? [] : kind)))
  await allowed(all.filter((pack) => taken.has(pack.id) || drawnKinds.has(kindOf(pack.meta))), ({ id }) => taken.has(id))
  for (const { kind, packId } of rounds) {
    if (packId) {
      const loaded = await findPack(packId)
      const problems = loaded.ok ? await whatsWrong(loaded.pack) : loaded.problems
      if (!loaded.ok || problems.length > 0) return { problems }
      chosen.push({ packId, minutes: loaded.pack.meta.minutes })
      continue
    }
    let drawn = null
    for (const pack of await surprises((one) => kindOf(one.meta) === kind && !taken.has(one.id))) {
      if ((await whatsWrong(pack).catch(() => [''])).length > 0) continue
      drawn = pack
      break
    }
    if (!drawn) return { problems: [`There aren't enough interviews that work for a round of this kind: ${kindName(kind)}. Pick the interviews yourself to see what's wrong with them.`] }
    taken.add(drawn.id)
    chosen.push({ packId: drawn.id, minutes: drawn.meta.minutes })
  }
  return chosen
}

// `find` gives the day, once there is one, and opens the first round that hasn't been sat.
async function openRound(day: () => Promise<Onsite | Problems>, { personaId, drawn }: { personaId: string; drawn: boolean }, { onUpdate }: Outside) {
  const sessions = storeHere()
  let onsite: Onsite
  let round: OnsiteRound
  const opened = await openInterview(
    async () => {
      const found = await day()
      if (Array.isArray(found)) return found
      onsite = found
      round = nextRound(onsite)!
      const loaded = await findPack(round.packId)
      // What is wrong with it could name it.
      if (!loaded.ok) return ["This round's interview was changed or taken away since the day began. End the onsite here to get the scorecard for the rounds you did."]
      // Only when it changed since.
      if ((await allowed([loaded.pack], () => true)).length === 0) return []
      const room = await setUp(loaded.pack)
      if (Array.isArray(room)) return room
      return {
        ...room,
        keep(folder) {
          Object.assign(round, { sessionId: basename(folder) })
          sessions.saveOnsite({ ...onsite, nextAt: null })
        },
      }
    },
    personaId,
    false,
    (update) => {
      onUpdate(update)
      if (update.type === 'ended') void afterRound(sessions, onsite, round.sessionId!).catch(() => {})
    },
  )
  if (!opened.ok) return opened
  return { ...opened, card: { ...opened.card, persona: drawn ? null : opened.card.persona, onsiteId: onsite!.id } }
}

// The round is graded while the person has a break or sits in the next one. If that fails, the
// scorecard tries again.
async function afterRound(sessions: Store, onsite: Onsite, sessionId: string) {
  if (nextRound(onsite)) {
    const nextAt = Date.now() + onsite.breakMinutes * MINUTE
    stayAwake(nextAt)
    sessions.saveOnsite({ ...onsite, nextAt })
  }
  await reportFor(sessionId)
}

const usableOnes = async () => (await allPersonas()).filter(({ problems }) => problems.length === 0).map(({ persona }) => persona.id)

async function start(plan: OnsitePlan, outside: Outside) {
  const usable = await usableOnes()
  if (usable.length === 0) return { ok: false as const, problems: ['None of your interviewers can be used right now.'] }
  const wanted = plan.rounds.map(({ personaId }) => personaId)
  if (wanted.some((id) => id !== null && !usable.includes(id))) return { ok: false as const, problems: ['One of the interviewers you picked is gone. Pick another one.'] }
  const seated = seatInterviewers(wanted, usable, (await hadBefore()).slice(0, 1).map(({ personaId }) => personaId))

  const day = async (): Promise<Onsite | Problems> => {
    const chosen = await choosePacks(plan)
    if ('problems' in chosen) return chosen.problems
    return {
      id: `${(await store()).create()}${ONSITE}`,
      date: new Date().toISOString(),
      breakMinutes: plan.breakMinutes,
      nextAt: null,
      stopped: false,
      rounds: plan.rounds.map(({ kind, personaId }, i) => ({ kind, ...chosen[i]!, personaId: seated[i]!, drawn: personaId === null, sessionId: null })),
    }
  }
  return openRound(day, { personaId: seated[0]!, drawn: wanted[0] === null }, outside)
}

async function next(id: string, outside: Outside) {
  const onsite = find(await store(), id)
  if (!isOpen(onsite)) return { ok: false as const, problems: ['This onsite is over.'] }
  const round = nextRound(onsite)!
  // Nobody can be picked anymore, so someone else comes when an interviewer was changed or taken away since.
  const usable = await usableOnes()
  if (usable.length > 0 && !usable.includes(round.personaId)) {
    const others = onsite.rounds.map((one) => (one === round ? null : one.personaId))
    Object.assign(round, { personaId: seatInterviewers(others, usable, [])[onsite.rounds.indexOf(round)], drawn: true })
  }
  return openRound(async () => onsite, round, outside)
}

async function change(id: string, how: (onsite: Onsite) => Partial<Onsite>): Promise<OnsiteCard> {
  const sessions = await store()
  const onsite = find(sessions, id)
  const changed = { ...onsite, ...how(onsite) }
  sessions.saveOnsite(changed)
  if (changed.stopped || changed.nextAt === null) letSleep()
  else stayAwake(changed.nextAt)
  return cardOf(changed)
}

const reading = new Map<string, Promise<Scorecard>>()

function scorecardFor(id: string, again = false): Promise<Scorecard> {
  let card = reading.get(id)
  if (!card) {
    card = readWhole(id, again).finally(() => reading.delete(id))
    reading.set(id, card)
  }
  return card
}

// One round that can't be graded doesn't hold up the others. It joins them once it has a report.
async function readWhole(id: string, again: boolean): Promise<Scorecard> {
  const sessions = await store()
  const done = sessions.scorecard(id)
  const missed = done?.missing ?? []
  if (done && !(again && missed.length > 0) && !missed.some(({ sessionId }) => sessions.report(sessionId))) return done
  const onsite = find(sessions, id)
  if (isOpen(onsite)) throw new Error('This onsite has another round to come. The scorecard comes after the last one.')

  const sat = onsite.rounds.flatMap(({ sessionId, kind, minutes }, i) => (sessionId && sessions.started(sessionId) ? [{ round: i + 1, sessionId, kind, minutes }] : []))
  if (sat.length === 0) throw new Error('The sessions of this onsite are no longer in your sessions folder.')
  const rounds: GradedRound[] = []
  const missing: NonNullable<Scorecard['missing']> = []
  await Promise.all(sat.map((one) => reportFor(one.sessionId).then(
    (report) => rounds.push({ ...one, report }),
    (error: Error) => missing.push({ ...one, kind: kindName(one.kind), why: error.message }),
  )))
  rounds.sort((a, b) => a.round - b.round)
  missing.sort((a, b) => a.round - b.round)
  if (rounds.length === 0) throw new Error(`${missing.length === 1 ? "The round you did couldn't be graded" : 'None of the rounds could be graded'}. ${missing[0]!.why}`)
  if (done && missing.length === missed.length) return { ...done, missing }
  let card
  try {
    const key = await readKey('anthropic')
    if (!key) throw new Error('The Anthropic key is missing or can no longer be read. Enter it again in Settings.')
    card = await readDay({ onsite, rounds, missing, models: createModels(key, (await readSettings()).models) })
  } catch (error) {
    if (done && !again) return done
    throw error
  }
  sessions.saveScorecard(id, card)
  // Progress leaves out the rounds of a day that is still going, so it hasn't read them yet.
  void readNew()
    .catch(() => {})
    .then(() => putSessionAway(id))
  return card
}

// Past sessions, with the rounds of an onsite as one entry.
export async function pastEntries(): Promise<PastSession[]> {
  const sessions = await store()
  const onsites = sessions.onsites()
  const singles = await pastSessions()
  const inOne = new Set(onsites.flatMap(({ rounds }) => rounds.map(({ sessionId }) => sessionId)))
  const days = onsites.map((onsite): PastSession => {
    const card = cardOf(onsite)
    const ids = onsite.rounds.map(({ sessionId }) => sessionId)
    const scorecard = sessions.scorecard(onsite.id)
    return {
      id: onsite.id,
      graded: scorecard !== null,
      packTitle: null,
      type: null,
      date: onsite.date,
      score: scorecard?.score ?? null,
      grading: reading.has(onsite.id) || (!card.open && singles.some(({ id, grading }) => grading && ids.includes(id))),
      onsite: card,
    }
  })
  return [...singles.filter(({ id }) => !inOne.has(id)), ...days].sort((a, b) => b.date.localeCompare(a.date))
}

export const onsiteCalls = (outside: Outside): OnsiteApi => ({
  kinds: async () => kindsFrom([], false).filter(({ id }) => id !== 'leetcode' && id !== 'onsite').map(({ id, name }) => ({ id, name })),
  start: (plan) => start(plan, outside),
  next: (id) => next(id, outside),
  card: async (id) => cardOf(find(await store(), id)),
  longer: (id) => change(id, ({ nextAt }) => ({ nextAt: Math.max(Date.now(), nextAt ?? 0) + LONGER })),
  stop: (id) => change(id, () => ({ stopped: true })),
  scorecard: (id, again) => scorecardFor(id, again),
})
