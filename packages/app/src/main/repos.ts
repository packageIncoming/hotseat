import { cloneRepo, readFolder, type Repo } from '@hotseat/core'
import { dialog, type BrowserWindow } from 'electron'
import type { AskAboutProjects, RepoCard } from '../shared/api.ts'

// Only here and only until the app closes. What an interview needs of one is saved with it.
const repos = new Map<string, Repo>()
let count = 0

function keep(repo: Repo): RepoCard {
  const id = `r${++count}`
  repos.set(id, repo)
  return { id, name: repo.name, files: Object.keys(repo.files), secrets: repo.secrets, tooLong: repo.tooLong }
}

export const addRepoLink = async (link: string) => keep(await cloneRepo(link))

export async function addRepoFolder(window: BrowserWindow): Promise<RepoCard | null> {
  const { canceled, filePaths } = await dialog.showOpenDialog(window, { properties: ['openDirectory'] })
  return canceled || !filePaths[0] ? null : keep(await readFolder(filePaths[0]))
}

// Without the files that they left out. Two with the same name still need a folder each.
export function attached(asked: AskAboutProjects['repos']): Repo[] {
  const names = new Set<string>()
  return asked.map(({ id, out }) => {
    const repo = repos.get(id)
    if (!repo) throw new Error('One of the repos is gone. Remove it and add it again.')
    const files = Object.fromEntries(Object.entries(repo.files).filter(([path]) => !out.includes(path)))
    if (Object.keys(files).length === 0) throw new Error(`You left out every file of ${repo.name}. Put one back, or remove it.`)
    let { name } = repo
    for (let n = 2; names.has(name); n++) name = `${repo.name}-${n}`
    names.add(name)
    return { ...repo, name, files }
  })
}

export const removeRepo = async (id: string) => void repos.delete(id)
