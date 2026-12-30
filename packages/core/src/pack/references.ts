import { join } from 'node:path'
import { activeCases, createRunner } from '../run/runner.ts'
import type { Files, Shell } from '../run/types.ts'
import { textOf } from './load.ts'
import type { Pack } from './schema.ts'
import { readTree } from './tree.ts'

export async function checkReferences(pack: Pack, shell: Shell): Promise<string[]> {
  return (await runReferences(pack, shell)).problems
}

// Runs every hidden case against the pack's own solution for each stage, then the Run button's
// commands on the last one.
export async function runReferences(pack: Pack, shell: Shell) {
  const problems: string[] = []
  const ran: Record<string, number> = {}
  const stages = pack.stages.filter((stage) => activeCases(pack, stage.id).length > 0)
  if (!pack.meta.code) return { problems, ran }

  const told = new Set(pack.stages.flatMap((stage) => stage.answers.map((answer) => answer.key)))
  const runner = await createRunner(pack, shell)
  try {
    let files: Files = {}
    for (const { id } of stages) {
      const solution = await readTree(join(pack.dir, 'reference', id))
      files = Object.fromEntries([...solution].map(([path, bytes]) => [path, textOf(path, bytes, problems)]))
      const result = await runner.test(files, id, told)
      ran[id] = result.built ? result.cases.length : 0
      if (!result.built) problems.push(`tests.build fails on reference/${id}:\n${result.buildOutput}`)
      else {
        for (const one of result.cases) {
          if (one.status !== 'pass') problems.push(`reference/${id} does not pass the case "${one.name}": ${one.detail}`)
        }
      }
    }
    const last = stages.at(-1)!.id
    const result = await runner.run(files, () => {})
    if (!result.ok) problems.push(`code.${result.phase} fails on reference/${last}:\n${result.output.trim()}`)
  } finally {
    await runner.dispose()
  }
  return { problems, ran }
}
