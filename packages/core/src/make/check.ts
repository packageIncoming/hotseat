import { loadPack } from '../pack/load.ts'
import { checkReferences } from '../pack/references.ts'
import type { Pack } from '../pack/schema.ts'
import { createRunner } from '../run/runner.ts'
import type { Files, Shell } from '../run/types.ts'
import { writeDraft, type Draft } from './draft.ts'
import { LANGUAGES } from './languages.ts'
import type { PackRequest } from './types.ts'

// Everything about a draft that code can decide. Returns what is wrong with it.
export async function check(draft: Draft, dir: string, request: PackRequest, shell: Shell): Promise<string[]> {
  const paths = [...draft.keys()]
  const twice = paths.filter((path) => paths.some((other) => other.startsWith(`${path}/`)))
  if (twice.length > 0) return twice.map((path) => `${path} is both a file and a folder. Take one of them away.`)
  await writeDraft(draft, dir)
  const loaded = await loadPack(dir)
  if (!loaded.ok) return loaded.problems
  const { pack } = loaded
  const problems = [...asAsked(pack, request), ...unspeakable(pack), ...unshowable(pack)]
  if (!pack.meta.code) return problems
  return [...problems, ...(await checkCode(draft, pack, shell))]
}

function asAsked({ meta, files }: Pack, request: PackRequest): string[] {
  const problems = (['type', 'statement', 'pair', 'assistant', 'minutes', 'difficulty'] as const)
    .filter((field) => (meta[field] ?? false) !== (request[field] ?? false))
    .map((field) => `pack.yaml: ${field} is ${meta[field] ?? false}, but ${request[field] ?? false} was asked for.`)
  const language = request.language && LANGUAGES[request.language]
  if (language && !Object.keys(files).some((path) => language.files.test(path))) {
    problems.push(`files/ has nothing written in ${language.name}, which is what was asked for.`)
  }
  return problems
}

const NOT_SPEECH = /[`<>{}[\]()_=*#|\\]|::|->|(^|\s)-\d/

// Of a question that is heard once.
const MOST_WORDS = 40

function unspeakable({ meta, stages }: Pack): string[] {
  const spoken = [
    ['pack.yaml: opening', meta.opening],
    ['pack.yaml: closing', meta.closing],
    ...stages.flatMap(({ id, say, check, answers, cases }) => [
      [`stages/${id}.yaml: say`, say],
      [`stages/${id}.yaml: check.ask`, check.ask],
      ...answers.map(({ key, answer }) => [`stages/${id}.yaml: the answer "${key}"`, answer]),
      ...cases.map((one) => [`stages/${id}.yaml: try of the case "${one.name}"`, one.try]),
    ]),
  ] as [string, string][]
  const long = stages.filter(({ check }) => check.ask.split(/\s+/).length > MOST_WORDS)
  return [
    ...spoken.flatMap(([where, text]) => {
      const found = NOT_SPEECH.exec(text)
      return found ? [`${where} is read out loud, but it has "${found[0].trim()}" in it. Write it the way a person says it.`] : []
    }),
    ...long.map(({ id }) => `stages/${id}.yaml: check.ask is only heard, and nobody can follow that many words. Make it one situation and one question, in under ${MOST_WORDS} words.`),
  ]
}

// The screen would show the signs these are made of, all on one line.
function unshowable({ stages }: Pack): string[] {
  return stages
    .filter(({ statement = '' }) => /^[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*\|/m.test(statement))
    .map(({ id }) => `stages/${id}.yaml: statement has a table in it, which the screen can't show. Use a list.`)
}

// During an interview the computer is busy with more than the tests. A right solution that is only just
// in time here would be called wrong there.
function inHalfTheTime(pack: Pack): Pack {
  const { tests } = pack.meta
  return tests ? { ...pack, meta: { ...pack.meta, tests: { ...tests, timeout_seconds: tests.timeout_seconds / 2 } } } : pack
}

async function checkCode(draft: Draft, pack: Pack, shell: Shell): Promise<string[]> {
  const problems = await checkReferences(inHalfTheTime(pack), shell)
  const solved = problems.length === 0
  const told = new Set(pack.stages.flatMap((stage) => stage.answers.map((answer) => answer.key)))
  const wrong = wrongSolutions(draft)
  if (wrong.size < 2) problems.push('There must be at least two wrong solutions, each in its own folder, wrong/<stage-id>/<name>/.')

  const runner = await createRunner(pack, shell)
  try {
    const start = await runner.run({}, () => {})
    if (start.phase === 'build') problems.push(`code.build fails on the starter files:\n${start.output.trim()}`)
    const untouched = await runner.test({}, pack.stages[0]!.id, told)
    if (solved && !untouched.built) problems.push(`tests.build fails on the starter files:\n${untouched.buildOutput}`)
    if (untouched.cases.length > 0 && untouched.cases.every((one) => one.status === 'pass')) {
      problems.push('The starter files already pass every case of the first stage, so there is nothing to do in it.')
    }

    const unasked = new Set(pack.stages.flatMap((stage) => stage.cases.filter((one) => one.needs.length === 0).map((one) => one.name)))
    let failsUnasked = false
    for (const [folder, files] of wrong) {
      const stage = folder.split('/')[1]!
      if (!pack.stages.some(({ id }) => id === stage)) {
        problems.push(`${folder}/ is not in a folder named after a stage.`)
        continue
      }
      const { built, buildOutput, cases } = await runner.test({ ...under(draft, `reference/${stage}`), ...files }, stage, told)
      failsUnasked ||= built && cases.some((one) => one.status === 'fail' && unasked.has(one.name))
      // With a broken reference or test this would only say the same thing again.
      if (!built) {
        if (solved) problems.push(`${folder}/ does not build with the tests:\n${buildOutput}`)
      } else if (cases.every((one) => one.status === 'pass')) {
        problems.push(`${folder}/ passes every case at the stage "${stage}". Either no case checks what it gets wrong, or it isn't wrong.`)
      }
    }
    if (pack.meta.assistant && !failsUnasked) {
      problems.push('With an assistant, one of the wrong solutions has to be what it writes without the rules that are only said out loud, and that has to fail a case with no needs. None of them fails one.')
    }
  } finally {
    await runner.dispose()
  }
  return problems
}

function under(draft: Draft, folder: string): Files {
  return Object.fromEntries([...draft].filter(([path]) => path.startsWith(`${folder}/`)).map(([path, text]) => [path.slice(folder.length + 1), text]))
}

function wrongSolutions(draft: Draft): Map<string, Files> {
  const folders = new Set([...draft.keys()].flatMap((path) => /^wrong\/[^/]+\/[^/]+(?=\/)/.exec(path)?.[0] ?? []))
  return new Map([...folders].map((folder) => [folder, under(draft, folder)]))
}
