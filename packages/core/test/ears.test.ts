import { once } from 'node:events'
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
      if (gone) vi.setSystemTime(Date.now() + 120_000)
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

  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() })
  const finals: string[] = []
  const troubles: string[] = []
  const ears = createEars('key', `http://127.0.0.1:${(server.address() as AddressInfo).port}`)
  await ears.start([], { onPartial() {}, onFinal: (text) => finals.push(text), onTrouble: (message) => troubles.push(message) })

  const said = Array.from({ length: 20 }, (_, i) => i + 1)
  for (const number of [...said, 0]) {
    ears.hear(new Uint8Array(new Int16Array(1600).fill(number).buffer))
    await sleep(5)
  }
  await expect.poll(() => finals, { timeout: 3000 }).toEqual([said.join(' ')])
  expect(connections).toBe(2)
  expect(troubles[0]).toContain('on its side')

  await ears.stop()
  server.close()
})
