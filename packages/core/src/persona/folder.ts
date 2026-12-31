import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { replaceFile, unreadable } from '../files.ts'
import { idFrom, plain } from './id.ts'
import { type Persona, readPersona, writePersona } from './persona.ts'

// `builtIn` came with the app, `own` is the person's. One in `own` takes the place of a built-in one
// with the same file name.
export type PersonaFolders = { builtIn: string; own: string }

// With problems it can't be used, and `persona` holds only what could be read.
export type FoundPersona = { persona: Persona; own: boolean; file: string; problems: string[] }

const MOST_BYTES = 1024 * 1024

// The order for someone who has never seen them.
const FIRST = ['direct', 'nudge', 'rude']

export async function loadPersonas(folders: PersonaFolders): Promise<FoundPersona[]> {
  const [builtIn, own] = await Promise.all([readFolder(folders.builtIn, false), readFolder(folders.own, true)])
  const replaced = new Set(own.map(({ persona }) => plain(persona.id)))
  const place = ({ persona }: FoundPersona) => (FIRST.indexOf(persona.id) + 1 || FIRST.length + 1)
  return [
    ...builtIn.filter(({ persona }) => !replaced.has(plain(persona.id))).sort((a, b) => place(a) - place(b)),
    ...own.sort((a, b) => a.persona.name.localeCompare(b.persona.name)),
  ]
}

// Without an id it becomes a new file. Built-in ones can't be changed. Returns the id.
export async function savePersona(folders: PersonaFolders, id: string | null, draft: Omit<Persona, 'id'>): Promise<string> {
  const all = await loadPersonas(folders)
  const changed = id === null ? undefined : all.find((one) => one.own && one.persona.id === id)
  if (id !== null && !changed) throw new Error("That interviewer isn't in your folder any more, or it came with Hotseat and can't be changed. Save it as a new one.")

  const name = draft.name.trim()
  if (!name) throw new Error('Give the interviewer a name.')
  if (!draft.manner.trim()) throw new Error('Write who this person is and how they talk.')
  if (all.some((one) => one !== changed && plain(one.persona.name) === plain(name))) {
    throw new Error(`There is already an interviewer called ${name}. Give this one another name.`)
  }

  const newId = changed?.persona.id ?? freeId(name, all)
  const file = changed?.file ?? join(folders.own, `${newId}.md`)
  const content = writePersona({ ...draft, id: newId, name }, changed && (await readFile(file, 'utf8')))
  const { problems } = readPersona(newId, Buffer.from(content))
  if (problems.length > 0) throw new Error(problems.join(' '))

  replaceFile(file, content)
  return newId
}

async function readFolder(dir: string, own: boolean): Promise<FoundPersona[]> {
  const names = (await readdir(dir).catch(() => [])).filter((name) => /^[^.].*\.md$/i.test(name))
  return Promise.all(
    names.map(async (name) => {
      const file = join(dir, name)
      const id = name.slice(0, -'.md'.length)
      try {
        if ((await stat(file)).size > MOST_BYTES) throw new Error(`${name} is far too big to be an interviewer.`)
        return { ...readPersona(id, await readFile(file)), own, file }
      } catch (error) {
        const { persona } = readPersona(id, Buffer.from(''))
        return { persona, own, file, problems: [unreadable(error)] }
      }
    }),
  )
}

function freeId(name: string, all: FoundPersona[]): string {
  const taken = new Set(all.map(({ persona }) => plain(persona.id)))
  const words = idFrom(name)
  let id = words
  for (let n = 2; taken.has(id); n++) id = `${words}-${n}`
  return id
}
