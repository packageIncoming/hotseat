import { blurbOf, loadPersonas, patiently, readPersona, savePersona, shipped, type FoundPersona, type PersonaFolders } from '@hotseat/core'
import { dialog, shell, type BrowserWindow } from 'electron'
import { readFile } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import type { PersonaCard, PersonaDraft, PersonaToEdit } from '../shared/api.ts'
import { answers } from './places.ts'
import { readSettings } from './settings.ts'

async function folders(): Promise<PersonaFolders> {
  return { builtIn: shipped('personas'), own: (await readSettings()).personasDir }
}

// A drive that is gone leaves the ones that came with the app.
export async function allPersonas() {
  const { builtIn, own } = await folders()
  return loadPersonas({ builtIn, own: (await answers(own)) ? own : '' })
}

// An id is only ever compared with the files that are there, and never made into a path.
export const findPersona = async (id: string) => (await allPersonas()).find(({ persona }) => persona.id === id)

export async function personaCards(): Promise<PersonaCard[]> {
  return (await allPersonas()).map(({ persona, own, problems }) => ({ id: persona.id, name: persona.name, blurb: blurbOf(persona), own, problems }))
}

export async function personaToEdit(id: string): Promise<PersonaToEdit> {
  const found = await findPersona(id)
  if (!found) throw new Error('That interviewer is gone.')
  return toEdit(found)
}

export const saveOwnPersona = async (id: string | null, draft: PersonaDraft) => savePersona(await folders(), id, draft)

export async function deletePersona(id: string) {
  const found = await findPersona(id)
  if (!found) throw new Error('That interviewer is already gone.')
  if (!found.own) throw new Error(`${found.persona.name} came with Hotseat and can't be deleted.`)
  await patiently(() => shell.trashItem(found.file))
}

export async function pickPersonaFile(window: BrowserWindow): Promise<PersonaToEdit | null> {
  const { canceled, filePaths } = await dialog.showOpenDialog(window, {
    properties: ['openFile'],
    filters: [{ name: 'Markdown', extensions: ['md', 'markdown', 'txt'] }],
  })
  const file = filePaths[0]
  if (canceled || !file) return null
  return readPersonaFile(basename(file), await readFile(file))
}

// Nothing is added until it is saved.
export const readPersonaFile = async (name: string, bytes: Uint8Array): Promise<PersonaToEdit> =>
  toEdit(readPersona(basename(name, extname(name)), Buffer.from(bytes)))

// The page holds the window open while something in its form isn't saved.
export function askBeforeClosing(window: BrowserWindow) {
  window.webContents.on('will-prevent-unload', (event) => {
    const choice = dialog.showMessageBoxSync(window, {
      type: 'question',
      title: 'Hotseat',
      message: "The interviewer you're writing isn't saved.",
      buttons: ['Keep Hotseat open', 'Close without saving'],
      defaultId: 0,
      cancelId: 0,
    })
    if (choice === 1) event.preventDefault()
  })
}

export async function openPersonasFolder() {
  const problem = await shell.openPath((await folders()).own)
  if (problem) throw new Error(`The folder could not be opened. ${problem}`)
}

function toEdit({ persona: { id: _, ...draft }, problems }: Pick<FoundPersona, 'persona' | 'problems'>): PersonaToEdit {
  return { draft, problems }
}
