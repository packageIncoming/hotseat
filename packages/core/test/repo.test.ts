import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { checkedLink, readFolder } from '../src/repo/read.ts'
import { hasSecret } from '../src/repo/secrets.ts'
import { backedByCode } from '../src/session/notes.ts'
import type { Note } from '../src/session/types.ts'

let root: string
beforeAll(async () => void (root = await mkdtemp(join(tmpdir(), 'hotseat-repo-test-'))))
afterAll(() => rm(root, { recursive: true, force: true }))

test.for([
  ['http://github.com/maya/tidewatch', 'https://'],
  ['git@github.com:maya/tidewatch.git', 'https://'],
  ['ext::sh -c touch% /tmp/x', 'https://'],
  ['file:///etc', 'https://'],
  ['--upload-pack=x', 'https://'],
  ['https://maya:hunter2@github.com/maya/tidewatch', 'name and password'],
  ['https://github.com/maya', 'repo'],
])('refuses %s', ([link, why]) => expect(() => checkedLink(link!)).toThrow(why!))

test('takes a link to a file as a link to its repo', () => {
  expect(checkedLink(' https://github.com/maya/tidewatch/blob/main/src/a.py?plain=1#L3 ')).toEqual({ url: 'https://github.com/maya/tidewatch', name: 'tidewatch' })
})

// Put together here, so that nothing in this file looks like a secret itself.
const token = ['ghp', 'x'.repeat(36)].join('_')
const files: Record<string, string | Buffer> = {
  'src/ingest.py': 'def ingest(batch):\n    password = os.environ["DB_PASSWORD"]\n    return token_count(batch)\n',
  'README.md': '# Tidewatch\n',
  'levels.ipynb': JSON.stringify({ cells: [{ cell_type: 'markdown', source: ['# Levels'] }, { cell_type: 'code', source: ['a = 1\n', 'a'], outputs: ['x'.repeat(300_000)] }] }),
  '.env': 'A=1',
  '.env.example': 'A=',
  'deploy/server.pem': 'x',
  'src/settings.py': `API_KEY = "${'k7'.repeat(10)}"\n`,
  'src/db.py': `connect("postgres://tide:${'longpass'}@db/tide")\n`,
  'config/prod.yaml': `db_password: ${'q8z'.repeat(6)}\n`,
  'src/github.ts': `const t = '${token}'\n`,
  'src/ai.ts': `const ai = new OpenAI("sk-${'k7'.repeat(20)}")\n`,
  'src/env.ts': `const API_KEY: string = "${'k7'.repeat(10)}"\n`,
  'src/ask.py': `key = os.environ.get("API_KEY", "${'k7'.repeat(10)}")\n`,
  'node_modules/left/index.js': 'x\n',
  'package-lock.json': '{}\n',
  'logo.png': Buffer.from([1, 0, 2]),
  'ignored.txt': 'x\n',
  '.gitignore': 'ignored.txt\n',
}
const SECRET = ['.env', '.env.example', 'config/prod.yaml', 'deploy/server.pem', 'src/ai.ts', 'src/ask.py', 'src/db.py', 'src/env.ts', 'src/github.ts', 'src/settings.py']

const random = 'k7Qx'.repeat(6)
const word = ['winter', 8220].join('')
test.for([
  `app.secret_key = b'${word}'`,
  `os.environ["API_KEY"] = "${random}"`,
  `const s = process.env.JWT_SECRET || '${word}'`,
  `const API_KEY: &str = "${random}";`,
  `#define WIFI_PASSWORD "${word}"`,
  `      - POSTGRES_PASSWORD=${word}`,
  `ENV API_KEY ${random}`,
  `api_key: ${random} # production`,
  `API_KEY = (\n    "${random}"\n)`,
  `fetch("https://api.example.com/v1?appid=${random}&q=1")`,
  `login("admin", "${word}Ab!")`,
  `sql.Open("mysql", "root:${word}@tcp(127.0.0.1:3306)/db")`,
  `Client("${random}${random}")`,
  `headers: { authorization: 'token ${'a1'.repeat(20)}' }`,
  `"8=FIX.4.4|35=A|553=me|554=${word}|"`,
  `- name: DB_PASSWORD\n  value: ${word}`,
  `redis-cli -a ${word}`,
])('sees the secret in %s', (code) => expect(hasSecret(code)).toBe(true))

test.for([
  'class Token:\n    kind = "IDENTIFIER"',
  'self.password = config.password\ntoken = self.next_token\npassword1 = data.get("password1")',
  'const TOKEN_KEY = "access_token"\nconst tokenUrl = "https://oauth2.example.com/token"',
  'tokenizer_path = "models/Llama-3.2-1B/tokenizer.model"',
  'GIT_TAG f8d7d77c06936315286eb55f8de22cd23c188571',
  'cache.put("key1", "value1");\nconst auto& key = it->first;',
  'proc = lib.NewProc("RegQueryInfoKeyW")\nkey = "model.layers.0.self_attn.q_proj.weight"',
  '{ "login.password": "Password", "resetPassword": "Zurücksetzen" }',
  'password = hashlib.new("sha256", salt)\npassword.encode("utf-8")',
])('takes no code for a secret in %s', (code) => expect(hasSecret(code)).toBe(false))

// The window stands still while a file is looked through.
test('a long line of a stranger does not hold it up', () => {
  const start = performance.now()
  for (const piece of ['-eyJ', 'secret_a', 'password', 'pass:pass="', 'a.']) hasSecret(piece.repeat(200_000 / piece.length))
  expect(performance.now() - start).toBeLessThan(10_000)
})

test.for([true, false])('reads a folder without secrets, links and what is not theirs, git: %s', async (withGit) => {
  const dir = join(root, withGit ? 'with' : 'without')
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true })
    await writeFile(join(dir, path), content)
  }
  await writeFile(join(root, 'outside.txt'), 'private')
  await symlink(join(root, 'outside.txt'), join(dir, 'inside.txt'))
  if (withGit) {
    const git = (...args: string[]) => execFileSync('git', ['-C', dir, '-c', 'user.name=Maya', '-c', 'user.email=m@example.com', ...args], { stdio: 'ignore' })
    git('init')
    git('add', '-f', 'src', 'README.md', '.env', '.gitignore')
    git('commit', '-m', 'x')
    // A repo can name a program that git runs when it lists files.
    git('config', 'core.fsmonitor', `touch ${join(root, 'ran')}; false`)
  }
  const repo = await readFolder(dir)
  expect(Object.keys(repo.files).sort()).toEqual(['.gitignore', 'README.md', ...(withGit ? [] : ['ignored.txt']), 'levels.ipynb', 'src/ingest.py'])
  expect(repo.files['levels.ipynb']).toBe('# %%\na = 1\na\n')
  expect(repo.secrets.toSorted()).toEqual(SECRET)
  expect(repo.by['src/ingest.py']).toBe(withGit ? 'Maya' : undefined)
  await expect(rm(join(root, 'ran'))).rejects.toThrow()
})

// Git gets the parts of a repo that are missing by itself, over a connection that the repo's settings can put any program behind.
test('getting what a repo is missing starts nothing', async () => {
  const dir = join(root, 'missing')
  await mkdir(dir)
  await writeFile(join(dir, 'a.py'), 'x = 1\n')
  const git = (...args: string[]) => `${execFileSync('git', ['-C', dir, '-c', 'user.name=Maya', '-c', 'user.email=m@example.com', ...args])}`.trim()
  git('init', '-q')
  git('add', '.')
  git('commit', '-qm', 'x')
  const tree = git('rev-parse', 'HEAD^{tree}')
  await rm(join(dir, '.git/objects', tree.slice(0, 2), tree.slice(2)))
  const settings = { 'core.repositoryformatversion': '1', 'extensions.partialClone': 'origin', 'remote.origin.promisor': 'true', 'remote.origin.url': 'ssh://nowhere/x', 'protocol.ssh.allow': 'always', 'core.sshCommand': `touch ${join(root, 'ran')}; false` }
  for (const [name, value] of Object.entries(settings)) git('config', name, value)
  expect(Object.keys((await readFolder(dir)).files)).toEqual(['a.py'])
  await expect(rm(join(root, 'ran'))).rejects.toThrow()
})

test('nothing is held against anyone over code that nobody read', () => {
  const note = (kind: Note['kind'], first: number, last: number): Note => ({ id: `${first}`, kind, where: '', what: '', ask: '', status: 'open', lines: { path: 'a.py', first, last } })
  const seen = [{ path: 'a.py', first: 1, last: 20 }]
  const kept = backedByCode([note('bug', 5, 9), note('bug', 15, 25), note('question', 30, 31)], seen)
  expect(kept.map(({ id, lines }) => [id, lines?.first])).toEqual([['5', 5], ['30', undefined]])
})
