import { resolve } from 'node:path'
import { checkShell, createShell } from '../run/shell.ts'
import { loadPack } from './load.ts'
import { runReferences } from './references.ts'

async function main(dir: string | undefined): Promise<string[]> {
  if (!dir) return ['Say which pack to check: npm run check-pack -- <folder>']
  // npm moves to the repo root first, so a relative path has to start from where it was typed.
  const loaded = await loadPack(resolve(process.env.INIT_CWD ?? '.', dir))
  if (!loaded.ok) return loaded.problems
  const { pack } = loaded

  const lines: string[] = []
  if (pack.meta.code) {
    const shell = createShell()
    const missing = await checkShell(shell, pack.meta)
    if (missing.length > 0) return missing
    const { problems, ran } = await runReferences(pack, shell)
    for (const { id } of pack.stages) console.log(`${id}: ${ran[id] ?? 0} cases ran`)
    if (problems.length > 0) return problems
  }
  const count = (of: 'answers' | 'probes' | 'cases') => pack.stages.reduce((sum, stage) => sum + stage[of].length, 0)
  console.log(
    `ok: ${pack.meta.type}, ${pack.stages.length} stages, ${count('cases')} cases, ${count('answers')} answers, ` +
      `${count('probes')} probes, ${pack.rubric.areas.length} rubric areas, ${Object.keys(pack.files).length} files`,
  )
  return []
}

const problems = await main(process.argv[2]).catch((error: Error) => [error.message])
if (problems.length > 0) {
  console.error(problems.join('\n'))
  console.error(`\n${problems.length} ${problems.length === 1 ? 'problem' : 'problems'}. The pack is not ready.`)
  process.exitCode = 1
}
