import { setTimeout as wait } from 'node:timers/promises'
import Anthropic, { AnthropicError, APIConnectionError, APIConnectionTimeoutError, APIError, APIUserAbortError } from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import type { ZodType } from 'zod'
import { turnedAway, whyUnreachable } from '../network.ts'
import { DEFAULT_MODELS, type ModelChoice, type Models, PassingError, type Prompt, type Role } from './types.ts'

type Message = Anthropic.Messages.MessageParam
type Options = Pick<Anthropic.Messages.MessageCreateParams, 'thinking'> & {
  effort?: 'low' | 'medium' | 'high'
}

// An hour, because five minutes of quiet typing would otherwise make the next answer a slow one.
const CACHE = { type: 'ephemeral', ttl: '1h' } as const

// Thinking counts toward these limits, so they leave room for more than the reply.
const STREAM_TOKENS = 8_000
const ASSISTANT_TOKENS = 32_000
const JSON_LIMITS = {
  speaker: { effort: 'low', tokens: 64_000 },
  background: { effort: 'medium', tokens: 64_000 },
  grader: { effort: 'high', tokens: 64_000 },
  // Whole folders of files, so all that the API allows in one reply.
  writer: { effort: 'high', tokens: 128_000 },
  assistant: { effort: 'medium', tokens: ASSISTANT_TOKENS },
} as const

// How long a reply may take to begin, and an answer that takes no thinking. The SDK gives everything ten
// minutes, three times over. A large PDF can need that on a slow connection.
const BEGIN_MS = 120_000
const QUICK_MS = 10_000
const LOOK_UP_MS = 5_000

// When Anthropic says how long to wait. The SDK would sit out an hour without a word.
const LONGEST_WAIT_S = 60
const LONGEST_WAIT_TALKING_S = 5

// Who is asked when a model declines. Its filters sometimes stop a harmless question about memory bugs, number
// theory or how language models are built, and Anthropic says to take that to one of these.
const SECOND: Record<string, string> = { 'claude-opus-5-6': 'claude-opus-5-5', 'claude-sonnet-5-6': 'claude-sonnet-5', 'claude-opus-5': 'claude-opus-4-8' }
const secondFor = (model: string) => SECOND[model] ?? 'claude-opus-5'

// Long enough for a short gap in the network to be over.
const TRY_AGAIN_MS = 10_000

// The SDK also goes by settings that people make for other tools. It would send the key to the address in
// ANTHROPIC_BASE_URL, put the key of another tool in its place, and print the whole interview for ANTHROPIC_LOG.
function connect(apiKey: string, longestWait = LONGEST_WAIT_S): Anthropic {
  delete process.env.ANTHROPIC_CUSTOM_HEADERS
  return new Anthropic({
    apiKey,
    baseURL: 'https://api.anthropic.com',
    logLevel: 'warn',
    async fetch(url, init) {
      const response = await fetch(url, init)
      const asked = response.headers.get('retry-after')
      if (!asked || Number(asked) <= longestWait) return response
      const headers = new Headers(response.headers)
      headers.set('x-should-retry', 'false')
      return new Response(response.body, { status: response.status, headers })
    },
  })
}

// The model wouldn't answer this, or couldn't within the schema.
class Declined extends Error {}
class OutOfShape extends Error {}

type Way = { model: string; simple: boolean }

// `onDetour` hears why a request had to go out in another way than it was meant to.
export function createModels(apiKey: string, choice: ModelChoice, onDetour = (_why: string) => {}): Models {
  const client = connect(apiKey)
  const talking = connect(apiKey, LONGEST_WAIT_TALKING_S)
  const lookups = new Map<string, Promise<Anthropic.ModelInfo>>()
  // What it took to get an answer. It stays that way, since whatever was in the way is still in the conversation.
  const instead = new Map<Role, string>()
  const simpler = new Set<Role>()

  // Models differ in which thinking and effort settings they reject. The API says which.
  function lookUp(model: string): Promise<Anthropic.ModelInfo> {
    let lookup = lookups.get(model)
    if (!lookup) {
      lookup = client.models.retrieve(model, {}, { timeout: LOOK_UP_MS }).catch((error) => {
        throw explain(error, model)
      })
      lookup.catch(() => lookups.delete(model))
      lookups.set(model, lookup)
    }
    return lookup
  }

  // Asked for up front so the first spoken reply doesn't wait for it.
  for (const model of Object.values(choice)) lookUp(model)

  const wayFor = (role: Role): Way => ({ model: instead.get(role) ?? choice[role], simple: simpler.has(role) })

  // Whether it is worth asking again, now by another model, or with nothing in the request that isn't needed.
  function detour(role: Role, tried: Way, error: unknown): boolean {
    const picked = choice[role]
    if (error instanceof Declined) {
      if (tried.model !== picked) return false
      if (!instead.has(role)) onDetour(`${picked} declined to answer, so ${secondFor(picked)} was asked.`)
      instead.set(role, secondFor(picked))
      return true
    }
    const refusal = refusalOf(error)
    if (!refusal) return false
    if (tried.simple) {
      // It wasn't about anything that could be left out.
      simpler.delete(role)
      return false
    }
    if (!simpler.has(role)) onDetour(`${tried.model} didn't take the request as it was, so it got a simpler one. ${refusal}`)
    simpler.add(role)
    return true
  }

  // Nobody picked the second one, so what is wrong with that one isn't worth telling.
  const infoFor = (role: Role, { model }: Way) =>
    lookUp(model).catch((error) => {
      throw model === choice[role] || error instanceof PassingError ? error : new Declined(refused(choice[role]))
    })

  async function* stream(role: Role, prompt: Prompt, signal: AbortSignal): AsyncIterable<string> {
    for (let begun = false; ; ) {
      const way = wayFor(role)
      try {
        for await (const text of streamOnce(role, way, prompt, signal)) {
          begun = true
          yield text
        }
        return
      } catch (error) {
        // Being cut off is normal while talking, so an aborted stream just ends.
        if (signal.aborted) return
        const again = detour(role, way, error)
        if (begun || !again) throw explain(error, choice[role])
      }
    }
  }

  async function* streamOnce(role: Role, way: Way, prompt: Prompt, signal: AbortSignal): AsyncIterable<string> {
    const { model, simple } = way
    const info = await infoFor(role, way)
    const { thinking, effort } = simple ? {} : role === 'assistant' ? thorough(info, 'medium') : quickest(info)
    if (signal.aborted) return
    const events = await talking.messages.create(
      {
        model,
        max_tokens: role === 'assistant' ? Math.min(ASSISTANT_TOKENS, info.max_tokens ?? ASSISTANT_TOKENS) : STREAM_TOKENS,
        stream: true,
        system: [{ type: 'text', text: prompt.system, cache_control: CACHE }],
        messages: cached(prompt.messages),
        thinking,
        output_config: effort && { effort },
      },
      { signal },
    )
    let complete = false
    for await (const event of events) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') yield event.delta.text
      if (event.type === 'message_delta') {
        const why = event.delta.stop_reason
        if (why === 'refusal') throw new Declined(refused(choice[role]))
        if (why === 'max_tokens' || why === 'model_context_window_exceeded') throw new Error('The answer got too long and was cut off.')
      }
      if (event.type === 'message_stop') complete = true
    }
    // A connection that is closed halfway can look like the end.
    if (!complete && !signal.aborted) throw new PassingError(BROKE_OFF)
  }

  async function json<T>(role: Role, prompt: Prompt, schema: ZodType<T>, signal?: AbortSignal): Promise<T> {
    type Answer = { value: T } | { problem: string }
    const { type, schema: shape } = zodOutputFormat(schema)

    async function ask(messages: Prompt['messages'], way: Way): Promise<Answer> {
      const { model, simple } = way
      const info = await infoFor(role, way)
      const limits = JSON_LIMITS[role]
      const settings = simple ? null : thorough(info, prompt.effort ?? limits.effort)
      // Streamed because the SDK refuses to wait on a reply this long any other way.
      const coming = client.messages.stream(
        {
          model,
          max_tokens: Math.min(limits.tokens, info.max_tokens ?? limits.tokens),
          system: [{ type: 'text', text: prompt.system, cache_control: CACHE }],
          messages: withDocuments(cached(settings ? messages : withShape(messages, shape)), prompt.documents),
          thinking: settings?.thinking,
          output_config: settings ? { effort: settings.effort, format: { type, schema: shape } } : undefined,
        },
        { signal, ...(!prompt.documents?.length && { timeout: BEGIN_MS }) },
      )
      const reply = await coming.finalMessage().catch((error) => {
        throw explain(error, model, coming.currentMessage !== undefined)
      })

      if (reply.stop_reason === 'refusal') throw new Declined(refused(choice[role]))
      if (reply.stop_reason === 'schema_enforcement_failed') throw new OutOfShape('Its answer did not fit the schema.')
      if (reply.stop_reason === 'max_tokens') return { problem: 'it was too long and got cut off, so send less this time' }
      if (reply.stop_reason !== 'end_turn') return { problem: `it stopped early (${reply.stop_reason})` }
      // An earlier text block can hold JSON that was started and dropped.
      const text = reply.content.findLast((block) => block.type === 'text')?.text ?? ''
      return read(text, schema, shape)
    }

    // The SDK tries again only until a reply has begun, and a long one has time to break off.
    async function askTwice(messages: Prompt['messages']): Promise<Answer> {
      const way = wayFor(role)
      try {
        return await ask(messages, way)
      } catch (error) {
        if (!signal?.aborted && detour(role, way, error)) return askTwice(messages)
        const waitedLong = error instanceof PassingError && !error.begun && error.cause instanceof APIConnectionTimeoutError
        if (signal?.aborted || !(error instanceof PassingError) || waitedLong) throw error
        await wait(TRY_AGAIN_MS, undefined, { signal })
        return ask(messages, way)
      }
    }

    try {
      const first = await askTwice(prompt.messages)
      if ('value' in first) return first.value
      const again = `Your last reply could not be used: ${first.problem}. Reply again.`
      const second = await askTwice([...prompt.messages, { role: 'user', content: again }])
      if ('value' in second) return second.value
      throw new Error(`${choice[role]} gave a reply that can't be used, twice in a row. Try again, or pick another model in Settings.`)
    } catch (error) {
      signal?.throwIfAborted()
      throw explain(error, choice[role])
    }
  }

  return { stream, json }
}

export async function listModelIds(apiKey: string): Promise<string[]> {
  try {
    const ids: string[] = []
    for await (const model of connect(apiKey).models.list({ limit: 1000 }, { timeout: QUICK_MS })) ids.push(model.id)
    return ids
  } catch (error) {
    throw explain(error)
  }
}

// Listing the models is free and finds a wrong key. Only a real reply, of one token, finds an account
// that can't pay for any.
export async function tryAnthropicKey(apiKey: string): Promise<void> {
  try {
    await connect(apiKey).models.list({ limit: 1 }, { timeout: QUICK_MS })
  } catch (error) {
    if (error instanceof APIError && error.type === 'authentication_error') {
      throw new Error("Anthropic didn't accept this key. Copy all of it again, or make a new one.")
    }
    throw explain(error)
  }
  const model = DEFAULT_MODELS.speaker
  await connect(apiKey)
    .messages.create({ model, max_tokens: 1, messages: [{ role: 'user', content: 'Hello.' }] }, { timeout: QUICK_MS, maxRetries: 0 })
    .catch((error) => {
      // Anything else isn't about the key, and may well be over by the time an interview starts.
      if (error instanceof APIError && cantPay(error)) throw explain(error)
    })
}

// The last message differs on every call, so the part worth caching ends one message earlier. What was cached
// before is only looked for in the 20 before each mark, and more than that can come in between two calls.
const MARKED = [2, 20, 38]

function cached(messages: Prompt['messages']): Message[] {
  return messages.map(({ role, content, picture }, i) => {
    const words = { type: 'text' as const, text: content, ...(MARKED.includes(messages.length - i) && { cache_control: CACHE }) }
    if (!picture) return { role, content: [words] }
    return { role, content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: picture } }, words] }
  })
}

// For when the schema can't go along as one.
function withShape(messages: Prompt['messages'], shape: object): Prompt['messages'] {
  const last = messages.at(-1)!
  const content = `${last.content}\n\nReply with one JSON object that fits this JSON Schema, with nothing before or after it:\n${JSON.stringify(shape)}`
  return [...messages.slice(0, -1), { ...last, content }]
}

function withDocuments(messages: Message[], documents: Prompt['documents'] = []): Message[] {
  const [first, ...rest] = messages
  if (!first || documents.length === 0) return messages
  const pdfs = documents.map(({ title, pdf }) => ({
    type: 'document' as const,
    title,
    source: { type: 'base64' as const, media_type: 'application/pdf' as const, data: Buffer.from(pdf).toString('base64') },
  }))
  const words = typeof first.content === 'string' ? [{ type: 'text' as const, text: first.content }] : first.content
  return [{ role: 'user', content: [...pdfs, ...words] }, ...rest]
}

function quickest({ capabilities }: Anthropic.ModelInfo): Options {
  const types = capabilities?.thinking.types
  return {
    thinking: types?.disabled.supported
      ? { type: 'disabled' }
      : types?.between_tools.supported
        ? { type: 'between_tools' }
        : undefined,
    effort: capabilities?.effort.low.supported ? 'low' : undefined,
  }
}

function thorough({ capabilities }: Anthropic.ModelInfo, effort: 'low' | 'medium' | 'high'): Options {
  return {
    thinking: capabilities?.thinking.types.adaptive.supported ? { type: 'adaptive' } : undefined,
    effort: capabilities?.effort[effort].supported ? effort : undefined,
  }
}

function read<T>(text: string, schema: ZodType<T>, shape: Shape): { value: T } | { problem: string } {
  let data: unknown
  try {
    // Without a schema to hold it, there can be a fence or a sentence around the object.
    data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
  } catch {
    return { problem: 'it was not valid JSON' }
  }
  const result = schema.safeParse(asListed(data, shape, shape))
  if (result.success) return { value: result.data }
  return { problem: result.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') }
}

type Shape = { [key: string]: any }

// Models before 5.6 don't always keep the capitals of a value from a list, as in "never Came up".
function asListed(value: unknown, shape: Shape | undefined, root: Shape): unknown {
  if (shape?.$ref) return asListed(value, root.$defs[shape.$ref.split('/').at(-1)], root)
  if (Array.isArray(value)) return value.map((one) => asListed(one, shape?.items, root))
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, asListed(one, shape?.properties?.[key], root)]))
  }
  if (typeof value !== 'string') return value
  return shape?.enum?.find((one: unknown) => typeof one === 'string' && one.toLowerCase() === value.toLowerCase()) ?? value
}

const refused = (model: string) => `${model} declined to reply. Try again, or pick another model in Settings.`
const BROKE_OFF = "Anthropic's reply broke off. Check your internet connection."

function explain(error: unknown, model = 'that model', begun = false): unknown {
  if (error instanceof APIUserAbortError) return error
  if (error instanceof APIError) {
    return passes(error) ? new PassingError(reason(error, model), { begun, cause: error }) : new Error(reason(error, model), { cause: error })
  }
  // What the SDK throws when a reply ends too early or is no reply at all.
  if (error instanceof AnthropicError || error instanceof SyntaxError) return new PassingError(BROKE_OFF, { begun, cause: error })
  return error
}

// The docs list 402 for billing trouble. The wording is checked too, in case it comes back as a plain 400.
const outOfCredit = (error: APIError) => error.type === 'billing_error' || /credit balance/i.test(error.apiMessage ?? '')
// The first is the limit of the account, the second one that they set themselves.
const overLimit = (error: APIError) => error.errorCode === 'enforced_spend_limit_reached' || /reached your specified .*usage limits/i.test(error.apiMessage ?? '')
const cantPay = (error: APIError) => outOfCredit(error) || overLimit(error)

// Why Anthropic doesn't take a request the way it is. Null when it is about something else, like the account.
// Too many new schemas in a short time have an error of their own.
function refusalOf(error: unknown): string | null {
  if (error instanceof OutOfShape) return error.message
  const from = error instanceof Error && error.cause instanceof APIError ? error.cause : error
  if (!(from instanceof APIError) || cantPay(from)) return null
  return from.status === 400 || from.errorCode === 'schema_compilation_rate_limit_exceeded' ? (from.apiMessage ?? null) : null
}

// 511 is how some wifi asks people to sign in.
const isServers = (error: APIError) => ((error.status ?? 0) >= 500 && error.status !== 511) || error.type === 'api_error' || error.type === 'timeout_error'
const minutesToWait = (error: APIError) => Math.ceil(Number(error.headers?.get('retry-after') ?? 60) / 60)
const passes = (error: APIError) =>
  error instanceof APIConnectionError || isServers(error) || error.type === 'overloaded_error' || (error.type === 'rate_limit_error' && !overLimit(error) && minutesToWait(error) <= 1)

function reason(error: APIError, model: string): string {
  if (error instanceof APIConnectionError) return whyUnreachable('Anthropic', error)
  if (error.type === 'authentication_error') return 'Anthropic did not accept the API key. Check it in Settings.'
  if (outOfCredit(error)) return 'Your Anthropic account is out of credit. Add some at platform.claude.com, then try again.'
  if (overLimit(error)) return 'Your Anthropic account hit its spend limit. Raise it at platform.claude.com, then try again.'
  if (error.type === 'not_found_error') return `Your API key can't use ${model}. Pick another model in Settings.`
  if (error.type === 'rate_limit_error') {
    const minutes = minutesToWait(error)
    return `Anthropic is limiting how fast this key can send requests. Wait ${minutes > 1 ? `${minutes} minutes` : 'a minute'}, then try again.`
  }
  if (error.type === 'overloaded_error') return 'Anthropic is overloaded right now. Wait a minute, then try again.'
  if (error.status === 413) return 'That was more than Anthropic takes at once. Try again with less.'
  if (isServers(error)) return 'Anthropic had a problem on its side. Try again in a minute.'
  if (!error.apiMessage) return turnedAway('Anthropic', error.status)
  if (error.type === 'permission_error') return `Anthropic refused this API key for ${model}: ${error.apiMessage}`
  return `Anthropic rejected the request: ${error.apiMessage}`
}
