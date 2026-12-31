import { setTimeout as wait } from 'node:timers/promises'
import { createModels, createShell, keepPaid, languagesIn, loadPack, makeFromProjects, makePack, PROJECTS_TITLE, type Made, type PackRequest, type Paid } from '@hotseat/core'
import { app } from 'electron'
import { join } from 'node:path'
import type { AskAboutProjects, Making } from '../shared/api.ts'
import type { Unfinished } from './closing.ts'
import { readJson, writeJson } from './json.ts'
import { readKey } from './keys.ts'
import { answerFor, rememberAsked } from './packs.ts'
import { readAsked } from './resume.ts'
import { HERE, putAway } from './places.ts'
import { readSettings } from './settings.ts'

const PATIENCE_MS = 10_000

type Listener = (making: Making | null) => void

// Kept here and not in the window, so that it goes on whatever page is open.
let making: Making | null = null
let stop = new AbortController()
let job = Promise.resolve()
let tell: Listener = () => {}

export const current = () => making

export const languages = () => languagesIn(createShell())

const inProgress = () => making !== null && making.result === null

function change(next: Making | null) {
  making = next
  tell(next)
}

type Tools = Pick<Parameters<typeof makePack>[0], 'models' | 'packsDir' | 'signal'>
type Write = (tools: Tools) => Promise<Made>

const refuseSecond = () => {
  if (inProgress()) throw new Error('An interview is already being made. Wait until it is ready, or stop it first.')
}

export async function make(request: PackRequest, onChange: Listener) {
  start(request, false, onChange, (tools) =>
    makePack({ ...tools, request, shell: createShell(), onStep: (step) => change({ ...making!, step }) }),
  )
}

export async function makeFromFiles(asked: AskAboutProjects, onChange: Listener) {
  refuseSecond()
  const request = await readAsked(asked)
  const { minutes } = request
  const kind: PackRequest = { type: 'behavioral', statement: 'spoken', pair: false, language: null, minutes, difficulty: 'medium', about: PROJECTS_TITLE }
  start(kind, true, onChange, (tools) => makeFromProjects({ ...tools, request }))
}

function start(request: PackRequest, fromFiles: boolean, onChange: Listener, write: Write) {
  refuseSecond()
  stop = new AbortController()
  tell = onChange
  change({ request, fromFiles, step: 'planning', startedAt: new Date().toISOString(), result: null })
  job = run(request, stop.signal, write)
}

// What the last one that didn't get finished has cost so far. Asked for again, it goes on from there.
const unfinishedFile = () => join(app.getPath('userData'), 'unfinished-interview.json')
type Kept = { request: PackRequest; paid: Paid } | null

async function run(request: PackRequest, signal: AbortSignal, write: Write) {
  const made = await withTools(request, signal, write).catch((error: Error): Made => ({ ok: false, reason: error.message }))
  if (made.ok) {
    const loaded = await loadPack(made.dir)
    // Made here, so nobody is asked whether it may run.
    if (loaded.ok) await answerFor([loaded.pack], true).catch(() => {})
    const { packsDir } = await readSettings()
    // It can be used where it is, so a drive that is slow isn't waited for.
    const moved = await Promise.race([putAway(made.dir, packsDir, freeName), wait(PATIENCE_MS, null)])
    const id = moved ?? made.id
    // Only a label in the list. The interview is fine without it.
    if (!making!.fromFiles) await rememberAsked(id, request.about).catch(() => {})
    change({ ...making!, result: { ok: true, id, rough: made.rough } })
  }
  else change(signal.aborted ? null : { ...making!, result: made })
}

function freeName(name: string, taken: string[]): string {
  const names = new Set(taken.map((one) => one.toLowerCase()))
  let free = name
  for (let n = 2; names.has(free); n++) free = `${name}-${n}`
  return free
}

async function withTools(request: PackRequest, signal: AbortSignal, write: Write): Promise<Made> {
  const key = await readKey('anthropic')
  if (!key) return { ok: false, reason: 'The Anthropic key is missing or can no longer be read. Enter it again in Settings.' }
  const { models } = await readSettings()
  const last = await readJson<Kept>(unfinishedFile(), null)
  const paid = last && JSON.stringify(last.request) === JSON.stringify(request) ? last.paid : {}
  // Without room for it, only a new start costs more.
  const keep = (kept: Kept) => writeJson(unfinishedFile(), kept).catch(() => {})
  const kept = keepPaid(createModels(key, models), models, paid, (paid) => void keep({ request, paid }))
  const made = await write({ models: kept.models, packsDir: HERE.packs(), signal })
  // One that was made and never got right would only go wrong again in the same way.
  if (made.ok || (!kept.brokeOff() && !signal.aborted)) await keep(null)
  else if (!signal.aborted && Object.keys(paid).length > 0) return { ok: false, reason: `${made.reason} What it has so far is kept, and it goes on from there.` }
  return made
}

export async function dismiss() {
  if (!inProgress()) return change(null)
  stop.abort()
  await job
}

export const unfinished = (): Unfinished[] =>
  inProgress()
    ? [
        {
          message: 'An interview is still being made.',
          detail: 'Closing Hotseat stops it. What it has so far is kept, and it goes on from there when you make the same one again.',
          stop: 'Stop it and close',
          end: dismiss,
        },
      ]
    : []
