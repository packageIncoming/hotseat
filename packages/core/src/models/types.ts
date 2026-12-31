export type Role = 'background' | 'speaker' | 'grader' | 'writer'

export type ModelChoice = Record<Role, string>

export const DEFAULT_MODELS: ModelChoice = {
  background: 'claude-opus-5-6',
  speaker: 'claude-sonnet-5-6',
  grader: 'claude-opus-5-6',
  writer: 'claude-opus-5-6',
}

export type Prompt = {
  // Never changes during a session, so it is cached.
  system: string
  // Grows by appending where possible, so earlier parts stay cached.
  messages: { role: 'user' | 'assistant'; content: string }[]
  // PDFs, read before the first message. For `json` only.
  documents?: { title: string; pdf: Uint8Array }[]
  // How hard to think, when the role's own setting takes too long for someone who is waiting.
  effort?: 'low' | 'medium' | 'high'
}

export type Models = {
  // Fast, no thinking, streamed. Used for everything that is spoken.
  stream(role: Role, prompt: Prompt, signal: AbortSignal): AsyncIterable<string>
  // Slower, may think. The reply is forced into the JSON schema and parsed.
  json<T>(role: Role, prompt: Prompt, schema: import('zod').ZodType<T>, signal?: AbortSignal): Promise<T>
}
