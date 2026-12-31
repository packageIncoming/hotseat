// Runs "npm start" on a computer without keys and waits for the page that asks for them, then quits.
// For the checks on GitHub, where nobody is there to look at the window.
import { spawn } from 'node:child_process'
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

const app = spawn(`npm start -- -- -- --remote-debugging-port=${PORT}`, { shell: true, stdio: 'inherit' })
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
const began = Date.now()
while (!found) {
  if (Date.now() - began > LIMIT_MS) fail(`The page that asks for the keys never came up. The window says: ${text || 'nothing'}`)
  await sleep(500)
  const page = (await ask<Target[]>('list'))?.find(({ url }) => url.startsWith('app://hotseat/'))
  if (!page) continue
  const expression = 'JSON.stringify([document.querySelectorAll("input[type=password]").length, document.body.innerText])'
  const { result } = await send(page.webSocketDebuggerUrl, 'Runtime.evaluate', { expression })
  // There is no value while the page is still loading.
  if (!result.value) continue
  const [fields, words] = JSON.parse(result.value)
  text = words
  found = fields === 2
}
console.log(`\nThe window is up. It says:\n\n${text}\n`)

const browser = await ask<Target>('version')
void send(browser!.webSocketDebuggerUrl, 'Browser.close').catch(() => {})
const code = await exited
if (code !== 0) fail(`The app closed with code ${code}.`)
