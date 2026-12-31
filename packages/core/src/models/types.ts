export type Role = 'background' | 'speaker' | 'grader' | 'writer' | 'assistant'

export type ModelChoice = Record<Role, string>

export const DEFAULT_MODELS: ModelChoice = {
  background: 'claude-opus-5-6',
  speaker: 'claude-sonnet-5-6',
  grader: 'claude-opus-5-6',
  writer: 'claude-opus-5-6',
  assistant: 'claude-opus-5-6',
}

export type Prompt = {
  // Never changes during a session, so it is cached.
  system: string
  // Grows by appending where possible, so earlier parts stay cached.
  // A picture is a PNG in base64, and only the last one can have it.
  messages: { role: 'user' | 'assistant'; content: string; picture?: string }[]
  // PDFs, read before the first message. For `json` only.
  documents?: { title: string; pdf: Uint8Array }[]
  // How hard to think, when the role's own setting takes too long for someone who is waiting.
  effort?: 'low' | 'medium' | 'high'
}

export type Models = {
  // Streamed. Fast and without thinking for everything that is spoken. The assistant in the editor thinks.
  stream(role: Role, prompt: Prompt, signal: AbortSignal): AsyncIterable<string>
  // Slower, may think. The reply is forced into the JSON schema and parsed. In a list of objects, the last
  // key is a short one, since a list whose items end in long text tends to stop after the first item.
  json<T>(role: Role, prompt: Prompt, schema: import('zod').ZodType<T>, signal?: AbortSignal): Promise<T>
}

// The network or the service was at fault, so the same request may well work a little later.
export class PassingError extends Error {
  // Part of a reply had come, and that part is charged.
  begun: boolean
  constructor(message: string, { begun = false, cause }: { begun?: boolean; cause?: unknown } = {}) {
    super(message, { cause })
    this.begun = begun
  }
}
