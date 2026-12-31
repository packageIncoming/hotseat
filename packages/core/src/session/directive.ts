const KINDS = ['silent', 'say', 'answered', 'done', 'skip', 'write'] as const
export type Kind = (typeof KINDS)[number]

export type Reply = {
  kind: Kind
  told: string[]
  note: string | null
  show: string | null
  // Nothing more can come from them, so there is no need to wait and see.
  now: boolean
  // They have already answered the question that ends the stage.
  asked: boolean
  words: AsyncIterable<string>
}

const LINE = new RegExp(`^(${KINDS.join('|')})((?:\\s+(?:(?:told|note|show)=[\\w,-]*|now|asked))*)$`, 'i')
const PART = new RegExp(`^(${KINDS.join('|')})(\\s+((told|note|show)=[\\w,-]*|now|asked))*(\\s+[a-z]{0,4})?$`, 'i')

// The first line says what to do, the rest is spoken. Anything else is silence.
export async function readReply(stream: AsyncIterable<string>, allowed: ReadonlySet<Kind>): Promise<Reply> {
  const source = stream[Symbol.asyncIterator]()
  let text = ''
  let ended = false
  while (!ended && !text.trimStart().includes('\n')) {
    const next = await source.next()
    if (next.done) ended = true
    else text += next.value
  }
  text = text.trimStart()
  const end = text.includes('\n') ? text.indexOf('\n') : text.length
  const parsed = LINE.exec(text.slice(0, end).replace(/,\s+/g, ',').trim())
  const kind = parsed?.[1]?.toLowerCase() as Kind | undefined
  if (!parsed || !kind || !allowed.has(kind)) return { kind: 'silent', told: [], note: null, show: null, now: false, asked: false, words: none() }

  const value = (name: string) => new RegExp(`${name}=(\\S+)`, 'i').exec(parsed[2] ?? '')?.[1]
  const flags = (parsed[2] ?? '').replace(/\w+=\S*/g, '')
  return {
    kind,
    told: value('told')?.split(',').filter(Boolean) ?? [],
    note: value('note') ?? null,
    show: value('show') ?? null,
    now: /\bnow\b/i.test(flags),
    asked: /\basked\b/i.test(flags),
    words: spoken(text.slice(end + 1), source, ended),
  }
}

async function* none(): AsyncGenerator<string> {}

// Drops any further directive line, so one can never be read out loud.
async function* spoken(rest: string, source: AsyncIterator<string>, ended: boolean): AsyncGenerator<string> {
  let held = rest
  let lineStart = true
  while (true) {
    while (held) {
      const end = held.indexOf('\n')
      const line = end < 0 ? held : held.slice(0, end)
      if (lineStart && LINE.test(line.trim())) {
        if (end < 0 && !ended) break
        held = end < 0 ? '' : held.slice(end + 1)
        continue
      }
      if (lineStart && end < 0 && !ended && couldBecomeDirective(line)) break
      yield end < 0 ? line : held.slice(0, end + 1)
      held = end < 0 ? '' : held.slice(end + 1)
      lineStart = end >= 0
    }
    if (ended) return
    const next = await source.next()
    if (next.done) ended = true
    else held += next.value
  }
}

function couldBecomeDirective(line: string): boolean {
  const start = line.trimStart().toLowerCase()
  return KINDS.some((kind) => kind.startsWith(start)) || PART.test(start)
}
