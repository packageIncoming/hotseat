import { readSource, type ProjectsRequest } from '@hotseat/core'
import { app, shell } from 'electron'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { AskAboutProjects } from '../shared/api.ts'
import { attached } from './repos.ts'

const folder = () => join(app.getPath('home'), 'Hotseat', 'resume')

const kept = async () => (await readdir(folder()).catch(() => [])).filter((name) => !name.startsWith('.'))

export const keptResume = async () => (await kept())[0] ?? null

export async function forgetResume() {
  for (const name of await kept()) await shell.trashItem(join(folder(), name))
}

export async function readAsked({ resume, keep, others, repos, ...rest }: AskAboutProjects): Promise<ProjectsRequest> {
  const request = { ...rest, repos: attached(repos), resume: await readResume(resume), others: others.map(({ name, bytes }) => readSource(name, bytes)) }
  if (resume && keep) {
    await forgetResume()
    await mkdir(folder(), { recursive: true })
    await writeFile(join(folder(), basename(resume.name)), resume.bytes, { mode: 0o600 })
  }
  return request
}

async function readResume(given: AskAboutProjects['resume']) {
  if (given) return readSource(given.name, given.bytes)
  const name = await keptResume()
  if (!name) throw new Error('The resume that was kept on this computer is gone. Add it again.')
  return readSource(name, await readFile(join(folder(), name)))
}
