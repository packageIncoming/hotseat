import { afterEach, expect, test, vi } from 'vitest'
import { createModels, DEFAULT_MODELS } from '../src/index.ts'

afterEach(() => vi.unstubAllGlobals())

const event = (type: string, more = {}) => `event: ${type}\ndata: ${JSON.stringify({ type, ...more })}\n\n`
const sse = (...events: string[]) => new Response(events.join(''), { headers: { 'content-type': 'text/event-stream' } })
const START = event('message_start', { message: { id: 'm', type: 'message', role: 'assistant', content: [], usage: {} } })
const HALF = START + event('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }) + event('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'say\nIt can have up to' } })

// Everything the speaker said to what Anthropic, or whatever sits in its place, sent back.
async function speak(reply: () => Response) {
  let asked = 0
  vi.stubGlobal('fetch', async (url: string) => {
    if (String(url).includes('/v1/models/')) return Response.json({ id: 'model', max_tokens: 64_000 })
    asked++
    return reply()
  })
  let said = ''
  const words = createModels('key', DEFAULT_MODELS).stream('speaker', { system: 'You talk.', messages: [{ role: 'user', content: 'Hi.' }] }, new AbortController().signal)
  try {
    for await (const word of words) said += word
    return { said, asked, problem: null }
  } catch (error) {
    return { said, asked, problem: (error as Error).message }
  }
}

test('a reply that stops halfway is not taken for a whole one', async () => {
  expect(await speak(() => sse(HALF))).toMatchObject({ said: 'say\nIt can have up to', problem: expect.stringContaining('broke off') })
  expect((await speak(() => sse(HALF, event('message_stop')))).problem).toBe(null)
})

test('a web page in place of an answer never gets on the screen, and nobody sits out an hour', async () => {
  const page = await speak(() => new Response('<html>Welcome to our hotel</html>', { status: 403 }))
  expect(page.problem).toContain('wifi')
  expect(page.problem).not.toMatch(/[<{]/)
  const limited = () => Response.json({ type: 'error', error: { type: 'rate_limit_error', message: 'x' } }, { status: 429, headers: { 'retry-after': '3600' } })
  expect(await speak(limited)).toMatchObject({ asked: 1, problem: expect.stringContaining('60 minutes') })
})
