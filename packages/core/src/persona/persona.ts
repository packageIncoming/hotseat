import { parseDocument } from 'yaml'
import { z } from 'zod'
import { explain, inOneLine, textOf } from '../pack/load.ts'

const text = z.string().trim().min(1)

// Both are on the wall with everybody else's.
const LONGEST_NAME = 80
const LONGEST_BLURB = 500

// What can stand at the top of the file. Every line can be left out.
const Settings = z.strictObject({
  name: text.max(LONGEST_NAME),
  // Empty means the first sentence of the text. See blurbOf.
  blurb: z.string().trim().max(LONGEST_BLURB).default(''),
  // What they do when the candidate says "done" and the hidden tests fail.
  broken_done: z.enum(['tell', 'nudge', 'accept']).default('tell'),
  // Whether they may talk while the candidate is typing. They never type while the candidate types.
  cuts_in: z.boolean().default(false),
  // The lower limits keep someone else's file from asking the models something every second.
  pause_seconds: z.number().min(2).max(120).default(10),
  gap_seconds: z.number().min(15).max(900).default(90),
  encourages: z.boolean().default(true),
  // How many times they send the candidate back on one stage before moving on anyway.
  send_backs: z.number().int().min(0).max(5).default(2),
})

export type Persona = z.infer<typeof Settings> & {
  id: string
  // Who they are and how they talk, in markdown.
  manner: string
}

const KEYS = Object.keys(Settings.shape) as (keyof typeof Settings.shape)[]
// Written out even when they are at their default, so that they are there to be changed by hand.
const ALWAYS_WRITTEN = ['name', 'broken_done', 'cuts_in', 'pause_seconds']
// All of it goes to the model with every reply.
const MOST_CHARACTERS = 30_000

// Gives back what could be read even when there are problems, so that it can be put right.
export function readPersona(id: string, bytes: Buffer): { persona: Persona; problems: string[] } {
  const file = `${id}.md`
  const problems: string[] = []
  const { front, manner } = split(textOf(file, bytes, problems))
  if (front === null) problems.push(`${file}: the settings at the top never end. Put a line with only --- below them.`)
  if (problems.length === 0 && !manner) problems.push(`${file} doesn't say who this person is. Write that below the settings.`)
  if (manner.length > MOST_CHARACTERS) {
    problems.push(`${file} is too long, at ${manner.length} characters. The most allowed is ${MOST_CHARACTERS}, because the interviewer reads all of it before every reply. Shorten it.`)
  }

  const defaults = { name: nameFrom(id) }
  const written = settingsIn(file, front ?? '', problems)
  const checked = Settings.safeParse({ ...defaults, ...written })
  if (checked.success) return { persona: { id, ...checked.data, manner }, problems }

  problems.push(...checked.error.issues.flatMap((issue) => explain(file, issue, written)).map(inOneLine))
  if (Object.keys(written).some((key) => !isSetting(key))) problems.push(`${file}: the settings are ${KEYS.join(', ')}.`)
  const usable = Object.entries(written).filter(([key, value]) => isSetting(key) && Settings.shape[key].safeParse(value).success)
  return { persona: { id, ...Settings.parse({ ...defaults, ...Object.fromEntries(usable) }), manner }, problems }
}

// `before` is the file as it was. Its comments, order and other settings stay.
export function writePersona({ id, manner, ...settings }: Persona, before = ''): string {
  const old = parseDocument(split(before).front ?? '')
  const known = fieldsOf(old)
  const front = known ? old : parseDocument('')
  for (const key of Object.keys(known ?? {})) if (!isSetting(key)) front.delete(key)

  const defaults: Record<string, unknown> = Settings.parse({ name: '-' })
  for (const key of KEYS) {
    if (key === 'blurb' && !settings.blurb.trim()) front.delete(key)
    else if (front.has(key) || ALWAYS_WRITTEN.includes(key) || settings[key] !== defaults[key]) front.set(key, settings[key])
  }
  return `---\n${front.toString({ lineWidth: 0 })}---\n\n${manner.trim()}\n`
}

// Like "Grumpy staff engineer", from grumpy-staff-engineer.
export function nameFrom(id: string): string {
  const words = (id.replace(/[-_\s]+/g, ' ').trim() || id.trim() || 'Interviewer').slice(0, LONGEST_NAME)
  return words[0]!.toUpperCase() + words.slice(1)
}

// The settings are null when they start and never end.
function split(file: string): { front: string | null; manner: string } {
  const lines = file.trim().split('\n')
  if (lines[0]!.trimEnd() !== '---') return { front: '', manner: file.trim() }
  const end = lines.findIndex((line, i) => i > 0 && line.trimEnd() === '---')
  if (end < 0) return { front: null, manner: file.trim() }
  return { front: lines.slice(1, end).join('\n'), manner: lines.slice(end + 1).join('\n').trim() }
}

function settingsIn(file: string, front: string, problems: string[]): Record<string, unknown> {
  if (front.length > MOST_CHARACTERS) {
    problems.push(`${file}: the settings at the top are too long. Shorten them.`)
    return {}
  }
  const document = parseDocument(front)
  const found = fieldsOf(document)
  if (found) return Object.fromEntries(Object.entries(found).filter(([, value]) => value !== null))
  // The first line of the file is the --- above the settings.
  const at = document.errors[0]?.linePos?.[0].line
  const where = at ? ` The trouble is at line ${at + 1}.` : ''
  problems.push(`${file}: the settings at the top can't be read.${where} Each one is a line like "pause_seconds: 10". Put quotes around text that has a colon, a # or a * in it.`)
  return {}
}

// Null when it isn't a list of settings.
function fieldsOf(document: ReturnType<typeof parseDocument>): Record<string, unknown> | null {
  if (document.errors.length > 0) return null
  try {
    const found: unknown = document.toJS() ?? {}
    return typeof found === 'object' && !Array.isArray(found) ? (found as Record<string, unknown>) : null
  } catch {
    // A name with a * in front of it means something else in YAML.
    return null
  }
}

// What a list shows under the name.
export function blurbOf({ blurb, manner }: Pick<Persona, 'blurb' | 'manner'>): string {
  if (blurb) return blurb
  const paragraphs = manner.replace(/^#.*$/gm, '').split(/\n\s*\n/)
  const first = paragraphs.find((one) => one.trim())?.replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim() ?? ''
  const sentence = /^.*?[.!?](?=\s|$)/.exec(first)?.[0] ?? first
  return sentence.length <= 160 ? sentence : ''
}

const isSetting = (key: string): key is (typeof KEYS)[number] => Object.hasOwn(Settings.shape, key)
