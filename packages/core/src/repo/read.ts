import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { lstat, mkdtemp, readdir, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, sep } from 'node:path'
import { patiently } from '../files.ts'
import { hasSecret, isSecretPlace } from './secrets.ts'
import type { Repo } from './types.ts'

const CLONE_MS = 180_000
const READ_MS = 60_000
const MOST_ON_DISK = 300 * 1024 * 1024
const MOST_LISTED = 50_000
// Pictures and the like are in there too. All of it is in memory at once, and what is small on disk can be huge here.
const MOST_AT_ONCE = 100 * 1024 * 1024
const MOST_FILES = 2_000
const MOST_IN_FILE = 200 * 1024
// Most of a notebook is the pictures and tables that came out of it, and those are left behind.
const MOST_IN_NOTEBOOK = 20 * 1024 * 1024
const MOST_TEXT = 5 * 1024 * 1024
// On average. What is longer was packed by a program, and nobody can explain it from the screen.
const MOST_ON_A_LINE = 500

const TOO_LARGE = 'That is more code than an interview can use. Attach a folder with only the part you want to be asked about.'

// Nothing that a repo brings along may run: no hooks, no filters, no helper that its own settings name.
// That is why it may also read one that belongs to another account, such as a folder in WSL seen from Windows.
const NOTHING_RUNS = ['core.hooksPath=/dev/null', 'core.fsmonitor=false', 'log.showSignature=false', 'safe.directory=*'].flatMap((one) => ['-c', one])

type Limits = { ms: number; input?: string; stop?: AbortSignal }

function git(args: string[], { ms, input, stop }: Limits): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    // Git fetches what a repo is missing by itself, with whatever program the repo's settings name for it.
    const mayFetch = args[0] === 'clone' ? { GIT_ALLOW_PROTOCOL: 'https' } : { GIT_ALLOW_PROTOCOL: '', GIT_NO_LAZY_FETCH: '1' }
    const env = { ...process.env, ...mayFetch, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', SSH_ASKPASS: '', GCM_INTERACTIVE: 'never', LC_ALL: 'C' }
    const timer = AbortSignal.timeout(ms)
    const child = spawn('git', [...NOTHING_RUNS, ...args], { env, windowsHide: true, signal: stop ? AbortSignal.any([timer, stop]) : timer })
    const out: Buffer[] = []
    let said = ''
    child.stdout.on('data', (chunk: Buffer) => out.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => (said = `${said}${chunk}`.slice(-2000)))
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(said.trim() || `git stopped with ${code}`))))
    child.stdin.on('error', () => {})
    child.stdin.end(input)
  })
}

const isMissing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT'

// ---- From a link

const USE_A_FOLDER = 'clone it yourself and attach the folder'

export function checkedLink(text: string): { url: string; name: string } {
  let link: URL
  try {
    link = new URL(text.trim())
    decodeURIComponent(link.pathname)
  } catch {
    throw new Error('That is not a link. Copy it from the address bar, starting with https://.')
  }
  if (link.protocol !== 'https:') throw new Error(`Only links that start with https:// work. For anything else, ${USE_A_FOLDER}.`)
  if (link.username || link.password) throw new Error(`Take the name and password out of the link. For a private repo, ${USE_A_FOLDER}.`)
  let parts = link.pathname.split('/').filter(Boolean)
  // Somebody may be looking at one of its files.
  if (link.hostname === 'github.com') parts = parts.slice(0, 2)
  // GitLab has a folder named - between the two.
  else if (parts.includes('-')) parts = parts.slice(0, parts.indexOf('-'))
  const name = parts.at(-1)?.replace(/\.git$/, '')
  if (!name || parts.length < 2) throw new Error("That link doesn't lead to a repo.")
  return { url: `https://${link.host}/${parts.join('/')}`, name: decodeURIComponent(name) }
}

// Its files are read straight out of git, so that none of them is ever put on the disk by itself.
export async function cloneRepo(link: string): Promise<Repo> {
  const { url, name } = checkedLink(link)
  const dir = await mkdtemp(join(tmpdir(), 'hotseat-repo-'))
  const tooLarge = new AbortController()
  const watch = setInterval(() => void sizeOf(dir).then((size) => size > MOST_ON_DISK && tooLarge.abort()), 1000)
  try {
    await git(['clone', '--bare', '--single-branch', '--no-tags', '--template=', '--', url, dir], { ms: CLONE_MS, stop: tooLarge.signal })
    return await readBare(dir, name)
  } catch (error) {
    if (tooLarge.signal.aborted) throw new Error(`${name} is too large to fetch. If you have it here, attach the folder with the part you want to be asked about.`)
    if ((error as Error).name === 'AbortError') throw new Error(`Fetching ${name} took too long. If you have it here, attach the folder.`)
    if (isMissing(error)) throw new Error('Git is not installed, and it is needed for a link. Install it, or download the code and attach the folder.')
    if (/could not read Username|Authentication failed|not found|terminal prompts disabled|403|401/i.test((error as Error).message)) {
      throw new Error(`${name} could not be opened. Check the link. If it is private, ${USE_A_FOLDER}.`)
    }
    throw error
  } finally {
    clearInterval(watch)
    await patiently(() => rm(dir, { recursive: true, force: true })).catch(() => {})
  }
}

async function sizeOf(dir: string): Promise<number> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => [])
  const sizes = await Promise.all(entries.map((one) => (one.isFile() ? lstat(join(one.parentPath, one.name)).then(({ size }) => size, () => 0) : 0)))
  return sizes.reduce((sum, size) => sum + size, 0)
}

async function readBare(dir: string, name: string): Promise<Repo> {
  const inside = (args: string[], input?: string) => git([`--git-dir=${dir}`, ...args], { ms: READ_MS, input })
  const commit = await inside(['rev-parse', '--verify', 'HEAD']).catch(() => {
    throw new Error(`${name} has no code in it yet.`)
  })
  const sieve = createSieve()
  // A link or a repo inside the repo is neither kind of plain file.
  const listed = `${await inside(['ls-tree', '-r', '-z', '--long', 'HEAD'])}`.split('\0').flatMap((line) => {
    const [, mode, id, size, path] = /^(\d+) \w+ (\w+) +(\S+)\t([^]+)$/.exec(line) ?? []
    return id && path && mode!.startsWith('100') && sieve.wants(path, Number(size)) ? [{ id, path, size: Number(size) }] : []
  })
  if (listed.reduce((sum, { size }) => sum + size, 0) > MOST_AT_ONCE) throw new Error(TOO_LARGE)
  const contents = await inside(['cat-file', '--batch'], listed.map(({ id }) => `${id}\n`).join(''))
  let at = 0
  for (const { path } of listed) {
    const end = contents.indexOf(10, at)
    const size = Number(contents.toString('latin1', at, end).split(' ')[2])
    sieve.add(path, contents.subarray(end + 1, end + 1 + size))
    at = end + 1 + size + 1
  }
  return sieve.done(name, `${commit}`.trim(), await authors((args) => inside(args)))
}

// ---- From a folder

// Only reads. With git, what the person told it to ignore stays out.
export async function readFolder(dir: string): Promise<Repo> {
  const inside = (args: string[]) => git(['-C', dir, ...args], { ms: READ_MS })
  const top = await realpath(dir)
  const listed = await inside(['ls-files', '-z', '--cached', '--others', '--exclude-standard']).then(
    (all) => `${all}`.split('\0').filter(Boolean),
    (error) => {
      if (!inRepo(top)) return null
      const why = isMissing(error) ? 'it is not installed. Install it' : `it said: ${error.message}. Put that right`
      throw new Error(`Only Git knows which files in ${basename(top)} are private to you, and ${why}, then add the folder again.`)
    },
  )
  const sieve = createSieve()
  for (const path of new Set(listed ?? (await walk(dir)))) {
    const file = join(dir, path)
    const found = await lstat(file).catch(() => null)
    // A link could lead out of the folder, and so could a folder that is one.
    if (!found?.isFile() || !sieve.wants(path, found.size)) continue
    if (!(await realpath(file)).startsWith(top + sep)) continue
    sieve.add(path, await readFile(file))
  }
  const commit = listed && (await inside(['rev-parse', '--verify', 'HEAD']).then((id) => `${id}`.trim(), () => null))
  return sieve.done(basename(top), commit, commit ? await authors(inside) : {})
}

function inRepo(dir: string): boolean {
  return existsSync(join(dir, '.git')) || (dir !== dirname(dir) && inRepo(dirname(dir)))
}

async function walk(top: string): Promise<string[]> {
  const found: string[] = []
  const open = ['']
  for (let folder = open.pop(); folder !== undefined; folder = open.pop()) {
    for (const one of await readdir(join(top, folder), { withFileTypes: true }).catch(() => [])) {
      const path = `${folder}${one.name}`
      if (one.isDirectory()) {
        if (!NOT_THEIRS.test(`${path}/`)) open.push(`${path}/`)
      } else if (one.isFile()) found.push(path)
    }
    if (found.length > MOST_LISTED) throw new Error(TOO_LARGE)
  }
  return found
}

async function authors(inside: (args: string[]) => Promise<Buffer>): Promise<Record<string, string>> {
  const log = await inside(['-c', 'core.quotePath=false', 'log', '--no-merges', '-n', '3000', '--relative', '--name-only', '--format=%x01%aN']).catch(() => '')
  const counts = new Map<string, Map<string, number>>()
  for (const commit of `${log}`.split('\x01').slice(1)) {
    const [who, ...paths] = commit.split('\n').filter(Boolean)
    for (const path of paths) {
      const all = counts.get(path) ?? new Map<string, number>()
      counts.set(path, all.set(who!, (all.get(who!) ?? 0) + 1))
    }
  }
  return Object.fromEntries([...counts].map(([path, all]) => [path, [...all].sort((a, b) => b[1] - a[1])[0]![0]]))
}

// ---- What may be used

const NOT_THEIRS =
  /(^|\/)(\.git|\.hg|\.svn|\.idea|\.vscode|\.venv|venv|env|node_modules|bower_components|vendor|third[-_]?party|external|Pods|__pycache__|\.[a-z]+_cache|\.next|\.nuxt|\.gradle|\.terraform|dist|build|out|target|bin|obj|coverage|site-packages)\/|(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Cargo\.lock|poetry\.lock|uv\.lock|Pipfile\.lock|composer\.lock|Gemfile\.lock|go\.sum|flake\.lock|packages\.lock\.json)$|\.(min\.(js|css)|map|svg|csv|tsv|snap|log|pb\.go|lock)$|_pb2(_grpc)?\.py$/i
const GENERATED = /@generated|\bdo not edit\b|automatically generated|auto-generated by/i

const isNotebook = (path: string) => /\.ipynb$/i.test(path)

// The code in it, cell by cell, the way editors write a notebook as a plain file. Empty if it isn't one.
function codeIn(notebook: string): string {
  try {
    const { cells } = JSON.parse(notebook) as { cells: { cell_type: string; source: string | string[] }[] }
    const code = cells.filter((cell) => cell.cell_type === 'code').map(({ source }) => [source].flat().join('').trim())
    return code.filter(Boolean).map((cell) => `# %%\n${cell}\n`).join('\n')
  } catch {
    return ''
  }
}

function createSieve() {
  const files: Record<string, string> = {}
  const secrets: string[] = []
  const tooLong: string[] = []
  let total = 0
  return {
    // Before it is even read.
    wants(path: string, size: number): boolean {
      if (NOT_THEIRS.test(path)) return false
      if (isSecretPlace(path)) {
        secrets.push(path)
        return false
      }
      const fits = size <= (isNotebook(path) ? MOST_IN_NOTEBOOK : MOST_IN_FILE)
      if (!fits) tooLong.push(path)
      return size > 0 && fits
    },
    add(path: string, bytes: Buffer) {
      if (bytes.includes(0)) return
      let text: string
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\r\n?/g, '\n')
      } catch {
        return
      }
      if (isNotebook(path)) text = codeIn(text)
      if (text.length > MOST_IN_FILE) return void tooLong.push(path)
      if (!text.trim() || GENERATED.test(text.slice(0, 600)) || text.length / text.split('\n').length > MOST_ON_A_LINE) return
      if (hasSecret(text, path)) return void secrets.push(path)
      files[path] = text
      total += text.length
      if (total > MOST_TEXT || Object.keys(files).length > MOST_FILES) throw new Error(TOO_LARGE)
    },
    done(name: string, commit: string | null, by: Record<string, string>): Repo {
      const kept = Object.keys(files)
      if (kept.length === 0) throw new Error(`There is no code in ${name} that can be read.${secrets.length ? ' What is there may hold secrets, so it was left out.' : tooLong.length ? ` Files over ${MOST_IN_FILE / 1024} KB are left out. Put the part you want to be asked about in a smaller one.` : ''}`)
      return { name, commit, files, secrets, tooLong, by: Object.fromEntries(kept.flatMap((path) => (by[path] ? [[path, by[path]]] : []))) }
    },
  }
}
