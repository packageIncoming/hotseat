// Starts Hotseat on a computer without keys, waits for the page that asks for them, checks that what comes
// with the app is there, and quits. Runs "npm start", or the installed program if it is given one.
// For the checks on GitHub, where nobody is there to look at the window.
import { spawn } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'

const PORT = 9333
const LIMIT_MS = 180_000

type Target = { url: string; webSocketDebuggerUrl: string }

const ask = async <T>(path: string): Promise<T | null> => {
  const reply = await fetch(`http://127.0.0.1:${PORT}/json/${path}`).catch(() => null)
  return reply && ((await reply.json()) as T)
}

function send(address: string, method: string, params = {}): Promise<any> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(address)
    socket.onopen = () => socket.send(JSON.stringify({ id: 1, method, params }))
    socket.onmessage = ({ data }) => {
      socket.close()
      resolve(JSON.parse(data).result)
    }
    socket.onerror = () => reject(new Error(`${method} got no answer.`))
  })
}

const program = process.argv[2]
const flag = `--remote-debugging-port=${PORT}`
const app = program ? spawn(program, [flag], { stdio: 'inherit' }) : spawn(`npm start -- -- -- ${flag}`, { shell: true, stdio: 'inherit' })
app.on('error', (error) => fail(`${program} could not be started. ${error.message}`))
const exited = new Promise<number | null>((resolve) => app.on('exit', resolve))
void exited.then((code) => {
  if (!found) fail(`The app stopped with code ${code} before its window was ready.`)
})

function fail(message: string) {
  console.error(message)
  process.exit(1)
}

let found = false
let text = ''
let address = ''
const began = Date.now()
while (!found) {
  if (Date.now() - began > LIMIT_MS) fail(`The page that asks for the keys never came up. The window says: ${text || 'nothing'}`)
  await sleep(500)
  const page = (await ask<Target[]>('list'))?.find(({ url }) => url.startsWith('app://hotseat/'))
  if (!page) continue
  const expression = 'JSON.stringify([document.querySelectorAll("input[type=password]").length, document.body.innerText])'
  address = page.webSocketDebuggerUrl
  const { result } = await send(address, 'Runtime.evaluate', { expression })
  // There is no value while the page is still loading.
  if (!result.value) continue
  const [fields, words] = JSON.parse(result.value)
  text = words
  found = fields === 2
}
console.log(`\nThe window is up. It says:\n\n${text}\n`)

const expression = `Promise.all([
  hotseat.packs().then((all) => all.filter(({ card }) => card).length),
  hotseat.personas().then((all) => all.filter(({ own, problems }) => !own && !problems.length).length),
  hotseat.languages().catch((error) => [error.message]),
]).then(JSON.stringify)`
const { result } = await send(address, 'Runtime.evaluate', { expression, awaitPromise: true })
const [packs, personas, languages] = JSON.parse(result.value)
console.log(`${packs} interviews, ${personas} interviewers. Can run: ${languages.join(', ')}`)
const shipped = (folder: string) => readdirSync(new URL(`../${folder}`, import.meta.url)).filter((name) => !name.startsWith('.')).length
if (packs < shipped('packs') || personas !== shipped('personas')) fail('Some of the interviews or interviewers that come with Hotseat are missing.')

const browser = await ask<Target>('version')
void send(browser!.webSocketDebuggerUrl, 'Browser.close').catch(() => {})
const code = await exited
if (code !== 0) fail(`The app closed with code ${code}.`)
