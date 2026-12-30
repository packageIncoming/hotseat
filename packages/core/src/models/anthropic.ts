import Anthropic, { APIConnectionError, APIError, APIUserAbortError } from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import type { ZodType } from 'zod'
import type { ModelChoice, Models, Prompt, Role } from './types.ts'

type Message = Anthropic.Messages.MessageParam
type Options = Pick<Anthropic.Messages.MessageCreateParams, 'thinking'> & {
  effort?: 'low' | 'medium' | 'high'
}

// An hour, because five minutes of quiet typing would otherwise make the next answer a slow one.
const CACHE = { type: 'ephemeral', ttl: '1h' } as const

// Thinking counts toward these limits, so they leave room for more than the reply.
const STREAM_TOKENS = 8_000
const JSON_TOKENS = 64_000

const JSON_EFFORT = { speaker: 'low', background: 'medium', grader: 'high' } as const

export function createModels(apiKey: string, choice: ModelChoice): Models {
  const client = new Anthropic({ apiKey })
  const lookups = new Map<string, Promise<Anthropic.ModelInfo>>()

  // Models differ in which thinking and effort settings they reject. The API says which.
  function lookUp(model: string): Promise<Anthropic.ModelInfo> {
    let lookup = lookups.get(model)
    if (!lookup) {
      lookup = client.models.retrieve(model)
      lookup.catch(() => lookups.delete(model))
      lookups.set(model, lookup)
    }
    return lookup
  }

  // Asked for up front so the first spoken reply doesn't wait for it.
  for (const model of Object.values(choice)) lookUp(model)

  async function* stream(role: Role, prompt: Prompt, signal: AbortSignal): AsyncIterable<string> {
    const model = choice[role]
    try {
      const { thinking, effort } = quickest(await lookUp(model))
      if (signal.aborted) return
      const events = await client.messages.create(
        {
          model,
          max_tokens: STREAM_TOKENS,
          stream: true,
          system: [{ type: 'text', text: prompt.system, cache_control: CACHE }],
          messages: cached(prompt.messages),
          thinking,
          output_config: effort && { effort },
        },
        { signal },
      )
      for await (const event of events) {
        if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') yield event.delta.text
        if (event.type === 'message_delta' && event.delta.stop_reason === 'refusal') throw new Error(refused(model))
      }
    } catch (error) {
      // Being cut off is normal while talking, so an aborted stream just ends.
      if (signal.aborted) return
      throw explain(error, model)
    }
  }

  async function json<T>(role: Role, prompt: Prompt, schema: ZodType<T>, signal?: AbortSignal): Promise<T> {
    const model = choice[role]
    const { type, schema: shape } = zodOutputFormat(schema)

    async function ask(messages: Prompt['messages']): Promise<{ value: T } | { problem: string }> {
      const info = await lookUp(model)
      const { thinking, effort } = thorough(info, JSON_EFFORT[role])
      // Streamed because the SDK refuses to wait on a reply this long any other way.
      const reply = await client.messages
        .stream(
          {
            model,
            max_tokens: Math.min(JSON_TOKENS, info.max_tokens ?? JSON_TOKENS),
            system: [{ type: 'text', text: prompt.system, cache_control: CACHE }],
            messages: cached(messages),
            thinking,
            output_config: { effort, format: { type, schema: shape } },
          },
          { signal },
        )
        .finalMessage()

      if (reply.stop_reason === 'refusal') throw new Error(refused(model))
      if (reply.stop_reason !== 'end_turn') return { problem: `it stopped early (${reply.stop_reason})` }
      // An earlier text block can hold JSON that was started and dropped.
      const text = reply.content.findLast((block) => block.type === 'text')?.text ?? ''
      return read(text, schema)
    }

    try {
      const first = await ask(prompt.messages)
      if ('value' in first) return first.value
      const again = `Your last reply could not be used: ${first.problem}. Reply again.`
      const second = await ask([...prompt.messages, { role: 'user', content: again }])
      if ('value' in second) return second.value
      throw new Error(`${model} gave an unusable reply twice: ${second.problem}. Try again, or pick another model in Settings.`)
    } catch (error) {
      signal?.throwIfAborted()
      throw explain(error, model)
    }
  }

  return { stream, json }
}

export async function listModelIds(apiKey: string): Promise<string[]> {
  try {
    const ids: string[] = []
    for await (const model of new Anthropic({ apiKey }).models.list({ limit: 1000 })) ids.push(model.id)
    return ids
  } catch (error) {
    throw explain(error)
  }
}

// The last message differs on every call, so the part worth caching ends one message earlier.
function cached(messages: Prompt['messages']): Message[] {
  return messages.map((message, i) =>
    i === messages.length - 2
      ? { role: message.role, content: [{ type: 'text', text: message.content, cache_control: CACHE }] }
      : message,
  )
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

function read<T>(text: string, schema: ZodType<T>): { value: T } | { problem: string } {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { problem: 'it was not valid JSON' }
  }
  const result = schema.safeParse(data)
  if (result.success) return { value: result.data }
  return { problem: result.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') }
}

const refused = (model: string) => `${model} declined to reply. Try again, or pick another model in Settings.`

function explain(error: unknown, model = 'that model'): unknown {
  if (!(error instanceof APIError) || error instanceof APIUserAbortError) return error
  return new Error(reason(error, model), { cause: error })
}

function reason(error: APIError, model: string): string {
  const said = error.apiMessage ?? error.message
  if (error instanceof APIConnectionError) return 'Could not reach Anthropic. Check your internet connection.'
  if (error.type === 'authentication_error') return 'Anthropic did not accept the API key. Check it in Settings.'
  // The docs list 402 for billing trouble. The wording is checked too, in case it comes back as a plain 400.
  if (error.type === 'billing_error' || /credit balance/i.test(said))
    return 'Your Anthropic account is out of credit. Add some at platform.claude.com, then try again.'
  if (error.errorCode === 'enforced_spend_limit_reached')
    return 'Your Anthropic account hit its spend limit. Raise it at platform.claude.com, then try again.'
  if (error.type === 'not_found_error') return `Your API key can't use ${model}. Pick another model in Settings.`
  if (error.type === 'permission_error') return `Anthropic refused this API key for ${model}: ${said}`
  if (error.type === 'rate_limit_error') return 'Anthropic is limiting how fast this key can send requests. Wait a minute, then try again.'
  if (error.type === 'overloaded_error') return 'Anthropic is overloaded right now. Wait a minute, then try again.'
  if (error.type === 'api_error' || error.type === 'timeout_error') return 'Anthropic had a problem on its side. Try again in a minute.'
  return `Anthropic rejected the request: ${said}`
}
