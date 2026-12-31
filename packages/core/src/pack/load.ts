import { createHash } from 'node:crypto'
import { stat } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { parseDocument } from 'yaml'
import type { z } from 'zod'
import { unreadable } from '../files.ts'
import { languagesOf } from '../make/languages.ts'
import { isThere } from '../repo/lines.ts'
import { ASSISTANT_AREAS, CodeFile, PackFile, RubricFile, StageFile } from './schema.ts'
import type { Pack, PackCard, Tree } from './schema.ts'
import { inside, readTree } from './tree.ts'

const FILES_CAP = 600 * 1024
// Reading YAML takes longer with the square of its length, and the list of interviews waits for all of them.
const YAML_CAP = 100 * 1024
const TOP_LEVEL = new Set(['pack.yaml', 'interviewer.md', 'rubric.yaml', 'stages', 'files', 'tests', 'reference', 'code.json'])

export type LoadedPack = { ok: true; pack: Pack } | { ok: false; problems: string[] }

export const loadPack = (dir: string) => inWords(() => load(resolve(dir)))

// From files that were read before.
export const packFrom = (tree: Tree, id: string) => inWords(async () => read(tree, id))

async function inWords(load: () => Promise<LoadedPack>): Promise<LoadedPack> {
  try {
    const loaded = await load()
    return loaded.ok ? loaded : { ok: false, problems: loaded.problems.map(inOneLine) }
  } catch (error) {
    return { ok: false, problems: [`The pack could not be read. ${unreadable(error)}`] }
  }
}

// Somebody else's file must not start a line in here. The window shows one that starts with "$ " as a
// command from Hotseat, with a button to copy it.
export const inOneLine = (problem: string) => problem.replace(/\s*[\r\n]\s*/g, ' ')

export function cardOf(pack: Pack): PackCard {
  const { type, projects = false, statement, pair, assistant = false, difficulty, minutes } = pack.meta
  return { id: pack.id, type, projects, own: Boolean(pack.own), language: languagesOf(pack.meta)[0] ?? null, statement, pair, assistant, difficulty, minutes }
}

async function load(dir: string): Promise<LoadedPack> {
  const found = await stat(dir).catch(() => null)
  if (!found?.isDirectory()) return { ok: false, problems: [`There is no pack folder at ${dir}.`] }
  // Said before the rest is even read, since then it is most likely something else, or a pack in one folder too many.
  const top = await stat(join(dir, 'pack.yaml')).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
  })
  if (!top?.isFile()) {
    return { ok: false, problems: ['pack.yaml is missing. It has to be right in this folder, not in a folder inside it.'] }
  }

  // Dotfiles beside pack.yaml belong to git or an editor, not to the pack.
  const loaded = read(await readTree(dir, (path) => !path.startsWith('.')), basename(dir))
  return loaded.ok ? { ok: true, pack: { ...loaded.pack, dir } } : loaded
}

function read(tree: Tree, id: string): LoadedPack {
  const problems: string[] = []
  const top = new Set([...tree.keys()].map((path) => path.split('/')[0]!))
  for (const name of top) if (!TOP_LEVEL.has(name)) problems.push(`${name} does not belong at the top of a pack.`)

  const under = (folder: string) => inside(tree, folder)
  const file = <T>(path: string, schema: z.ZodType<T>) => {
    const bytes = tree.get(path)
    if (bytes) return parse(path, bytes, schema, problems)
    problems.push(`${path} is missing.`)
    return { value: undefined, raw: undefined }
  }

  const meta = file('pack.yaml', PackFile)
  const rubric = file('rubric.yaml', RubricFile)
  const interviewer = tree.get('interviewer.md')?.toString('utf8').trim() ?? ''
  if (!tree.has('interviewer.md')) problems.push('interviewer.md is missing.')
  else if (!interviewer) problems.push('interviewer.md is empty.')
  for (const id of repeated(list(get(rubric.raw, 'areas')).map((area) => get(area, 'id')))) {
    problems.push(`rubric.yaml: the area id "${id}" is used more than once.`)
  }
  if (get(meta.raw, 'assistant') === true && rubric.raw) {
    const areas = texts(list(get(rubric.raw, 'areas')).map((area) => get(area, 'id')))
    const without = ASSISTANT_AREAS.filter((id) => !areas.includes(id))
    if (without.length > 0) problems.push(`rubric.yaml: a pack with assistant: true also needs the areas ${without.join(', ')}.`)
  }

  // The checks below read what was written, not what passed the schema, so that one bad field
  // doesn't hide the other problems.
  const listed = texts(get(meta.raw, 'stages'))
  for (const id of repeated(listed)) problems.push(`pack.yaml: the stage "${id}" is listed more than once.`)
  const order = [...new Set(listed)]
  const stageFiles = under('stages')
  for (const path of stageFiles.keys()) {
    if (!/^[^/]+\.yaml$/.test(path)) problems.push(`stages/${path} is not a stage file. Stage files are named stages/<id>.yaml.`)
    else if (!order.includes(path.slice(0, -5))) problems.push(`stages/${path} is not listed under stages in pack.yaml.`)
  }
  const stages = order.map((id) => {
    if (stageFiles.has(`${id}.yaml`)) return { id, ...file(`stages/${id}.yaml`, StageFile) }
    problems.push(`stages/${id}.yaml is missing, but pack.yaml lists the stage "${id}".`)
    return { id, value: undefined, raw: undefined }
  })

  checkStages(meta.raw, stages, problems)
  const files = checkCode(meta.raw, stages, under, problems)
  const own = ownCode(tree.get('code.json'), meta.raw, stages, problems)

  if (problems.length > 0 || !meta.value || !rubric.value) return { ok: false, problems }
  const hash = createHash('sha256')
  for (const [path, bytes] of tree) hash.update(`${path}\0${bytes.length}\0`).update(bytes)
  return {
    ok: true,
    pack: {
      id,
      tree,
      hash: hash.digest('hex'),
      meta: meta.value,
      interviewer,
      rubric: rubric.value,
      stages: stages.map((stage) => ({ ...stage.value!, id: stage.id })),
      files,
      ...(own && { own }),
    },
  }
}

function ownCode(bytes: Buffer | undefined, meta: unknown, stages: RawStage[], problems: string[]): Pack['own'] {
  const read = bytes ? parse('code.json', bytes, CodeFile, problems).value : undefined
  if (bytes && get(meta, 'projects') !== true) problems.push('code.json can only be in a pack with projects: true.')
  if (!bytes && get(meta, 'walk') === true) problems.push('pack.yaml: walk needs their code in code.json.')
  const ids = stages.flatMap(({ id, raw }) =>
    list(get(raw, 'chunks')).map((chunk) => {
      const at = { path: String(get(chunk, 'path')), first: Number(get(chunk, 'first')), last: Number(get(chunk, 'last')) }
      if (!isThere(read?.files ?? {}, at)) problems.push(`stages/${id}.yaml: there is no ${at.path}, lines ${at.first} to ${at.last}, in code.json.`)
      return get(chunk, 'id')
    }),
  )
  for (const id of repeated(ids)) problems.push(`The chunk "${id}" is in the pack more than once.`)
  return read
}

type RawStage = { id: string; raw: unknown }

function checkStages(meta: unknown, stages: RawStage[], problems: string[]) {
  const order = stages.map((stage) => stage.id)
  const statement = get(meta, 'statement')
  const minutes = get(meta, 'minutes')
  const keys = stages.flatMap((stage, at) =>
    list(get(stage.raw, 'answers')).map((answer) => ({ key: get(answer, 'key'), at })),
  )
  for (const key of repeated(keys.map((one) => one.key))) {
    problems.push(`The answer key "${key}" is used more than once in the pack.`)
  }
  for (const name of repeated(stages.flatMap((stage) => casesOf(stage).map((one) => one.name)))) {
    problems.push(`The case name "${name}" is used more than once in the pack.`)
  }

  let last = 0
  stages.forEach((stage, at) => {
    if (!stage.raw) return
    const file = `stages/${stage.id}.yaml`
    const has = get(stage.raw, 'statement') !== undefined
    if (statement === 'shown' && !has) problems.push(`${file}: statement is missing, and pack.yaml says the statement is shown.`)
    if (statement === 'spoken' && has) problems.push(`${file}: statement must be left out, because pack.yaml says the statement is spoken.`)

    const target = get(stage.raw, 'target_minute')
    if (typeof target === 'number') {
      if (at > 0 && target <= last) problems.push(`${file}: target_minute must be later than the stage before it (${last}).`)
      if (typeof minutes === 'number' && target > minutes) {
        problems.push(`${file}: target_minute is ${target}, past the end of the interview (${minutes} minutes).`)
      }
      last = target
    }

    for (const { name, needs, until } of casesOf(stage)) {
      const one = typeof name === 'string' ? `case "${name}"` : 'a case with no name'
      for (const need of needs) {
        const from = keys.find(({ key }) => key === need)
        if (!from) problems.push(`${file}: ${one} needs the answer "${need}", which no stage has.`)
        else if (from.at > at) {
          problems.push(`${file}: ${one} needs the answer "${need}", which belongs to a later stage (${order[from.at]}).`)
        }
      }
      if (until === undefined) continue
      if (!order.includes(until)) problems.push(`${file}: ${one} has until: ${until}, which is not a stage.`)
      else if (order.indexOf(until) < at) problems.push(`${file}: ${one} has until: ${until}, a stage before its own.`)
    }
  })
}

function checkCode(
  meta: unknown,
  stages: RawStage[],
  under: (folder: string) => Map<string, Buffer>,
  problems: string[],
): Record<string, string> {
  const type = get(meta, 'type')
  const files = under('files')
  const tests = under('tests')
  const reference = under('reference')
  const cases = stages.flatMap((stage, at) => casesOf(stage).map((one) => ({ ...one, at })))

  if (get(meta, 'projects') === true && type !== 'behavioral') problems.push('pack.yaml: projects can only be true in a behavioral pack.')
  if (type === 'technical' || type === 'behavioral' || type === 'design') {
    for (const field of ['code', 'tests']) {
      if (get(meta, field) !== undefined) problems.push(`pack.yaml: a ${type} pack has no ${field}. Remove it.`)
    }
    for (const [folder, inside] of Object.entries({ files, tests, reference })) {
      if (inside.size > 0) problems.push(`A ${type} pack has no ${folder}/ folder. Remove it.`)
    }
    if (cases.length > 0) problems.push(`A ${type} pack has no test cases. Remove cases from its stages.`)
    if (get(meta, 'pair') === true) problems.push(`pack.yaml: pair must be false in a ${type} pack, since there is no code.`)
    if (get(meta, 'assistant') === true) problems.push(`pack.yaml: assistant can't be true in a ${type} pack, since there is no code.`)
    if (type === 'behavioral' && get(meta, 'statement') === 'shown') {
      problems.push('pack.yaml: statement must be spoken in a behavioral pack. Its questions are only ever asked out loud.')
    }
    return {}
  }

  if (type === 'coding' || type === 'repo') {
    if (get(meta, 'code') === undefined) problems.push(`pack.yaml: code is missing. A ${type} pack needs it.`)
    if (cases.length === 0) problems.push(`A ${type} pack needs at least one test case in its stages.`)
    else {
      if (get(meta, 'tests') === undefined) problems.push('pack.yaml: tests is missing, but the stages have cases.')
      if (tests.size === 0) problems.push('The tests/ folder is missing or empty, but the stages have cases.')
    }
  }

  const open = get(get(meta, 'code'), 'open')
  if (typeof open === 'string' && !files.has(open)) problems.push(`pack.yaml: code.open is ${open}, which is not in files/.`)
  if ([...files.keys()].some((path) => path.startsWith('tests/'))) {
    problems.push('files/tests/ is not allowed, because the hidden tests are copied to tests/.')
  }
  const total = [...files.values()].reduce((sum, bytes) => sum + bytes.length, 0)
  if (total > FILES_CAP) {
    problems.push(`files/ holds ${Math.ceil(total / 1024)} KB. The most allowed is 600 KB, because the interviewer reads all of it. Take out what the interview can do without.`)
  }

  const order = stages.map((stage) => stage.id)
  const solved = new Set<string>()
  for (const path of reference.keys()) {
    const id = path.split('/')[0]!
    if (path.includes('/') && order.includes(id)) solved.add(id)
    else problems.push(`reference/${path} is not in a folder named after a stage.`)
  }
  order.forEach((id, now) => {
    const active = cases.some((one) => one.at <= now && (one.until === undefined || order.indexOf(one.until) >= now))
    if (active && !solved.has(id)) problems.push(`reference/${id}/ is missing. It must solve everything up to the stage "${id}".`)
  })
  for (const [path, bytes] of reference) textOf(`reference/${path}`, bytes, problems)

  return Object.fromEntries([...files].map(([path, bytes]) => [path, textOf(`files/${path}`, bytes, problems)]))
}

export function textOf(path: string, bytes: Buffer, problems: string[]): string {
  try {
    if (bytes.includes(0)) throw new Error()
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replaceAll('\r\n', '\n')
  } catch {
    problems.push(`${path} is not a text file. Only UTF-8 text is allowed there.`)
    return ''
  }
}

function casesOf(stage: RawStage) {
  return list(get(stage.raw, 'cases')).map((one) => {
    const until = get(one, 'until')
    return {
      name: get(one, 'name'),
      needs: texts(get(one, 'needs')),
      until: typeof until === 'string' ? until : undefined,
    }
  })
}

function get(value: unknown, name: string | number): unknown {
  return typeof value === 'object' && value !== null ? (value as Record<string | number, unknown>)[name] : undefined
}

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const texts = (value: unknown): string[] => list(value).filter((one) => typeof one === 'string')
const repeated = (values: unknown[]) =>
  new Set(values.filter((one, at) => typeof one === 'string' && values.indexOf(one) !== at))

function parse<T>(path: string, bytes: Buffer, schema: z.ZodType<T>, problems: string[]) {
  const text = textOf(path, bytes, problems)
  const raw = path.endsWith('.json') ? fromJson(path, text, problems) : fromYaml(path, text, problems)
  if (raw === undefined) return { value: undefined, raw }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    problems.push(`${path} ${raw === null ? 'is empty' : 'must be a set of fields'}.`)
    return { value: undefined, raw: undefined }
  }
  const result = schema.safeParse(raw)
  if (result.success) return { value: result.data, raw }
  for (const issue of result.error.issues) problems.push(...explain(path, issue, raw))
  return { value: undefined, raw }
}

function fromJson(path: string, text: string, problems: string[]): unknown {
  try {
    return JSON.parse(text)
  } catch {
    problems.push(`${path} is not valid JSON.`)
  }
}

function fromYaml(path: string, text: string, problems: string[]): unknown {
  if (text.length > YAML_CAP) return void problems.push(`${path} is too long. The most allowed is 100 KB. Shorten it.`)
  // The first line of a YAML error has the reason and the place. The rest is a picture of the text.
  const invalid = (error: Error) => problems.push(`${path} is not valid YAML. ${error.message.split('\n')[0]}`)
  const document = parseDocument(text)
  // The ones after that mostly come from the first.
  document.errors.slice(0, 3).forEach(invalid)
  if (document.errors.length > 0) return
  try {
    return document.toJS()
  } catch (error) {
    invalid(error as Error)
  }
}

const KINDS: Record<string, string> = {
  string: 'text',
  number: 'a number',
  int: 'a whole number',
  boolean: 'true or false',
  array: 'a list',
  object: 'a set of fields',
}

export function explain(path: string, issue: z.core.$ZodIssue, raw: unknown): string[] {
  const where = issue.path.reduce<string>(
    (name, part) => (typeof part === 'number' ? `${name}[${part}]` : name ? `${name}.${String(part)}` : String(part)),
    '',
  )
  const value = issue.path.reduce<unknown>((inside, part) => get(inside, part as string | number), raw)
  if (issue.code === 'unrecognized_keys') {
    return issue.keys.map((key) => `${path}: ${where ? `${where}.` : ''}${key} is not a known field.`)
  }
  const say = (what: string) => [`${path}: ${where} ${what}`]
  if (value === undefined) return say('is missing.')
  if (value === null) return say('is empty.')
  if (issue.code === 'invalid_value') return say(`must be one of: ${issue.values.join(', ')}.`)
  if (issue.code === 'invalid_type') return say(`must be ${KINDS[issue.expected] ?? issue.expected}.`)
  if (issue.code === 'too_small') {
    if (issue.origin === 'string') return say('is empty.')
    if (issue.origin === 'array') return say(`needs at least ${issue.minimum}.`)
    return say(`must be ${issue.inclusive ? 'at least' : 'more than'} ${issue.minimum}.`)
  }
  if (issue.code === 'too_big') {
    if (issue.origin === 'string') return say(`is longer than ${issue.maximum} characters. Shorten it.`)
    return say(issue.origin === 'array' ? `has more than ${issue.maximum}.` : `must be at most ${issue.maximum}.`)
  }
  return say(`is not right: ${issue.message}.`)
}
