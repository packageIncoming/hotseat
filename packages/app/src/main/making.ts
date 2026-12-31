import { createModels, createShell, languagesIn, loadPack, makeFromProjects, makePack, PROJECTS_TITLE, type Made, type PackRequest } from '@hotseat/core'
import { dialog, type BrowserWindow } from 'electron'
import type { AskAboutProjects, Making } from '../shared/api.ts'
import { readKey } from './keys.ts'
import { answerFor, rememberAsked } from './packs.ts'
import { readAsked } from './resume.ts'
import { readSettings } from './settings.ts'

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

async function run(request: PackRequest, signal: AbortSignal, write: Write) {
  const made = await withTools(signal, write).catch((error: Error): Made => ({ ok: false, reason: error.message }))
  if (made.ok) {
    const loaded = await loadPack(made.dir)
    // Made here, so nobody is asked whether it may run.
    if (loaded.ok) await answerFor([loaded.pack], true).catch(() => {})
    // Only a label in the list. The interview is fine without it.
    if (!making!.fromFiles) await rememberAsked(made.id, request.about).catch(() => {})
    change({ ...making!, result: { ok: true, id: made.id, rough: made.rough } })
  }
  else change(signal.aborted ? null : { ...making!, result: made })
}

async function withTools(signal: AbortSignal, write: Write): Promise<Made> {
  const key = await readKey('anthropic')
  if (!key) return { ok: false, reason: 'The Anthropic key is missing or can no longer be read. Enter it again in Settings.' }
  const { models, packsDir } = await readSettings()
  return write({ models: createModels(key, models), packsDir, signal })
}

export async function dismiss() {
  if (!inProgress()) return change(null)
  stop.abort()
  await job
}

let asking = false

// Asked while there is still a window to come back to. By the time the app quits it is gone.
export function askBeforeClosing(window: BrowserWindow) {
  window.on('close', (event) => {
    if (!inProgress()) return
    event.preventDefault()
    if (asking) return
    asking = true
    void leave(window).finally(() => (asking = false))
  })
}

async function leave(window: BrowserWindow) {
  const { response } = await dialog.showMessageBox(window, {
    type: 'question',
    title: 'Hotseat',
    message: 'An interview is still being made.',
    detail: 'Closing Hotseat stops it. What it has so far is thrown away, and what it has used so far is still charged.',
    buttons: ['Keep Hotseat open', 'Stop it and close'],
    defaultId: 0,
    cancelId: 0,
  })
  if (response !== 1) return
  // It may have finished while the question was open.
  if (inProgress()) await dismiss()
  window.close()
}
