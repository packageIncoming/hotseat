import { once } from 'node:events'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { setTimeout as sleep } from 'node:timers/promises'
import { afterEach, expect, test, vi } from 'vitest'
import { WebSocketServer } from 'ws'
import { createEars } from '../src/speech/ears.ts'

afterEach(() => vi.useRealTimers())

test('a dropped connection loses none of what was said, however long it takes to come back', async () => {
  // Stands in for ElevenLabs. Every piece of audio is a number, and the transcript is the numbers heard.
  let connections = 0
  let refused = 0
  const server = new WebSocketServer({
    port: 0,
    host: '127.0.0.1',
    verifyClient(_, answer) {
      const gone = connections === 1 && refused++ < 2
      if (gone) vi.advanceTimersByTime(120_000)
      answer(!gone, 503)
    },
  })
  await once(server, 'listening')
  server.on('connection', (socket) => {
    const first = ++connections === 1
    const heard: number[] = []
    socket.send(JSON.stringify({ message_type: 'session_started' }))
    socket.on('message', (data) => {
      const pcm = Buffer.from(JSON.parse(String(data)).audio_base_64, 'base64')
      const number = pcm.readInt16LE(0)
      const type = number ? 'partial_transcript' : 'committed_transcript'
      if (number) heard.push(number)
      socket.send(JSON.stringify({ message_type: type, text: heard.join(' ') }))
      if (first && heard.length === 5) socket.terminate()
    })
  })

  vi.useFakeTimers({ toFake: ['performance'] })
  const finals: string[] = []
  const troubles: (string | null)[] = []
  const ears = createEars('key', `http://127.0.0.1:${(server.address() as AddressInfo).port}`)
  await ears.start([], { onPartial() {}, onFinal: (text) => finals.push(text), onLate() {}, onTrouble: (message) => troubles.push(message) })

  const said = Array.from({ length: 20 }, (_, i) => i + 1)
  for (const number of [...said, 0]) {
    ears.hear(new Uint8Array(new Int16Array(1600).fill(number).buffer))
    await sleep(5)
  }
  await expect.poll(() => finals, { timeout: 3000 }).toEqual([said.join(' ')])
  expect(connections).toBe(2)
  expect([troubles[0], troubles.at(-1)]).toEqual([expect.stringContaining('on its side'), null])

  await ears.stop()
  server.close()
})

test('after a gap, what is missing is heard at once, and nothing twice', async () => {
  const resumed: unknown[] = []
  // Has heard the first second when the connection goes, and gets the rest as a file.
  const http = createServer((request, response) => {
    request.resume().on('end', () => {
      const word = (text: string, start: number) => ({ text, type: 'word', start, end: start + 0.4 })
      response.end(JSON.stringify({ words: [word('late', 0.2), { text: ' ', type: 'spacing' }, word('words', 1), word('cut', 18.8)] }))
    })
  })
  const server = new WebSocketServer({ server: http.listen(0, '127.0.0.1') })
  await once(http, 'listening')
  const live: number[] = []
  server.on('connection', (socket, { headers }) => {
    const id = headers['xi-session-id']
    if (id) {
      resumed.push([id, headers['xi-resume-token'], headers['xi-resume-last-segment-index']])
      socket.send(JSON.stringify({ message_type: 'session_resumed', resume_token: 'second', audio_position_seconds: 1, last_committed_transcript: { segment_index: 0, text: 'early' } }))
    } else socket.send(JSON.stringify({ message_type: 'session_started', session_id: 'one', resume_token: 'first' }))
    let pieces = 0
    socket.on('message', (data) => {
      if (id) live.push(Buffer.from(JSON.parse(String(data)).audio_base_64, 'base64').readInt16LE(0))
      else if (++pieces === 12) {
        socket.send(JSON.stringify({ message_type: 'committed_transcript', text: 'early', segment_index: 0 }))
        setTimeout(() => socket.terminate(), 50)
      }
    })
  })

  const heard: string[] = []
  const ears = createEars('key', `http://127.0.0.1:${(http.address() as AddressInfo).port}`)
  await ears.start([], { onPartial() {}, onFinal: (text) => heard.push(text), onLate: (lines) => heard.push(...lines.map(({ text }) => text)), onTrouble() {} })
  for (let i = 1; i <= 12; i++) ears.hear(new Uint8Array(new Int16Array(1600).fill(i).buffer))
  await expect.poll(() => heard, { timeout: 3000 }).toEqual(['early'])
  for (let i = 13; i <= 200; i++) ears.hear(new Uint8Array(new Int16Array(1600).fill(i).buffer))
  await expect.poll(() => heard, { timeout: 5000 }).toEqual(['early', 'late words'])
  // The word at the very end may go on, so it is heard the usual way, from just before it.
  await expect.poll(() => live.at(-1)).toBe(200)
  expect(live[0]).toBeGreaterThan(190)
  expect(resumed).toEqual([['one', 'first', '0']])

  await ears.stop()
  http.close()
  http.closeAllConnections()
})

test('it goes on without the setting for background voices when that is refused', async () => {
  const server = new WebSocketServer({ port: 0, host: '127.0.0.1' })
  await once(server, 'listening')
  server.on('connection', (socket, { url }) => {
    socket.send(JSON.stringify({ message_type: 'session_started' }))
    if (url!.includes('filter_background_audio')) return socket.send(JSON.stringify({ message_type: 'invalid_request', error: 'Not with this model.' }))
    socket.on('message', () => socket.send(JSON.stringify({ message_type: 'partial_transcript', text: 'hello' })))
  })
  const heard: string[] = []
  const trouble: string[] = []
  const ears = createEars('key', `http://127.0.0.1:${(server.address() as AddressInfo).port}`)
  await ears.start([], { onPartial: (text) => heard.push(text), onFinal() {}, onLate() {}, onTrouble: (message) => message && trouble.push(message) })
  ears.hear(new Uint8Array(3200))
  await expect.poll(() => heard).toContain('hello')
  expect(trouble).toEqual([])
  await ears.stop()
  server.close()
})
