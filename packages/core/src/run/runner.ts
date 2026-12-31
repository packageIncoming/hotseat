import { randomUUID } from 'node:crypto'
import { join, posix } from 'node:path'
import type { Case, Pack } from '../pack/schema.ts'
import { readTree } from '../pack/tree.ts'
import { quote } from './shell.ts'
import { tar } from './tar.ts'
import type { CaseResult, ExecResult, Files, Runner, RunResult, Shell, TestResult } from './types.ts'

const CXXFLAGS = '-std=c++20 -O1 -g -Wall -Wextra -fsanitize=address,undefined'
const BUILD_SECONDS = 120
const RUN_SECONDS = 30

const SIGNALS: Record<number, string> = {
  4: 'illegal instruction',
  6: 'aborted',
  [process.platform === 'darwin' ? 10 : 7]: 'bus error',
  8: 'arithmetic error, such as dividing by zero',
  9: 'killed',
  11: 'segmentation fault',
}

export function activeCases(pack: Pack, stageId: string): (Case & { stage: string })[] {
  const order = pack.stages.map((stage) => stage.id)
  const now = order.indexOf(stageId)
  return pack.stages
    .slice(0, now + 1)
    .flatMap((stage) => stage.cases.map((one) => ({ ...one, stage: stage.id })))
    .filter((one) => one.until === undefined || order.indexOf(one.until) >= now)
}

export async function createRunner(pack: Pack, shell: Shell): Promise<Runner> {
  const { code, tests } = pack.meta
  if (!code) throw new Error('This pack has no code to run.')
  const hidden = await readTree(join(pack.dir, 'tests'))
  // MallocNanoZone stops a warning that programs built with the address sanitizer print on a Mac.
  const env = { CXXFLAGS: code.cxxflags ?? CXXFLAGS, MallocNanoZone: '0' }

  const made = await shell.exec(
    'mkdir -p ~/.cache/hotseat && home=$(mktemp -d ~/.cache/hotseat/XXXXXXXX) && mkdir "$home/run" && echo "$home"',
  )
  const home = made.output.trim()
  if (made.code !== 0) throw new Error(`Could not make a folder to build in. ${home}`)

  // Only changed files are sent again, so make and cmake rebuild only what they need to.
  let sent: Files = {}

  return {
    async run(files, onOutput, signal) {
      const all = { ...pack.files, ...files }
      const changed = Object.entries(all).filter(([path, text]) => sent[path] !== text)
      sent = {}
      const step = async (phase: RunResult['phase'], command: string, seconds: number, stdin?: Buffer) => {
        const result = await shell.exec(command, {
          cwd: `${home}/run`,
          env,
          stdin,
          timeoutSeconds: seconds,
          signal,
          onOutput,
        })
        return finished(phase, result, seconds, signal, onOutput)
      }
      const built = await step('build', `tar -xmf - && {\n${code.build}\n}`, BUILD_SECONDS, tar(changed))
      if (!signal?.aborted) sent = all
      return built.ok ? step('run', code.run, RUN_SECONDS) : built
    },

    async test(files, stageId, told): Promise<TestResult> {
      const cases: CaseResult[] = activeCases(pack, stageId).map((one) => {
        const untold = one.needs.filter((key) => !told.has(key))
        return {
          name: one.name,
          stage: one.stage,
          try: one.try,
          status: untold.length > 0 ? 'skipped' : 'fail',
          detail: untold.length > 0 ? `depends on an answer that was never given: ${untold.join(', ')}` : '',
        }
      })
      const counted = cases.filter((one) => one.status !== 'skipped')
      if (!tests || counted.length === 0) return { built: true, buildOutput: '', cases }

      const mark = `hotseat-${randomUUID()}`
      const own = Object.entries({ ...pack.files, ...files }).filter(([path]) => !inTests(path))
      const theirs = [...hidden].map(([path, content]): [string, Buffer] => [`tests/${path}`, content])
      const runs = counted.map((one) => ({ name: one.name, command: tests.run.replaceAll('{case}', one.name) }))
      const { output } = await shell.exec(testScript(mark, tests.build, tests.timeout_seconds, runs), {
        cwd: home,
        env,
        stdin: tar([...own, ...theirs]),
        timeoutSeconds: BUILD_SECONDS + runs.length * (tests.timeout_seconds + 1) + 30,
      })

      const parts = new Map(
        output.split(`\n${mark} `).slice(1).map((part) => {
          const [name = '', status, late] = part.split('\n', 1)[0]!.split(' ')
          const said = part.slice(part.indexOf('\n') + 1).trim()
          return [name, { code: Number(status), late: late === 'late', said }]
        }),
      )
      const build = parts.get('+build')
      const built = build?.code === 0
      for (const one of counted) {
        const part = parts.get(one.name)
        if (!built) one.detail = 'the code did not build with the tests'
        else if (!part) one.detail = 'the case never finished'
        else if (part.code === 0) one.status = 'pass'
        else one.detail = `${ending(part.code, part.late, tests.timeout_seconds)}\n${part.said}`.trim()
      }
      const slow = build?.late ? `the build was stopped after ${BUILD_SECONDS} seconds\n` : ''
      return { built, buildOutput: slow + (build?.said ?? output.trim()), cases }
    },

    async dispose() {
      await shell.exec(`rm -rf ${quote(home)}`)
    },
  }
}

function inTests(path: string): boolean {
  const clean = posix.normalize(path.replaceAll('\\', '/')).replace(/^\/+/, '')
  return clean === 'tests' || clean.startsWith('tests/')
}

function ending(code: number, late: boolean, seconds: number): string {
  if (late) return `timed out after ${seconds} seconds`
  if (code > 128) return `crashed: ${SIGNALS[code - 128] ?? `signal ${code - 128}`}`
  return `exit code ${code}`
}

function finished(
  phase: RunResult['phase'],
  { code, output, timedOut }: ExecResult,
  seconds: number,
  signal: AbortSignal | undefined,
  onOutput: (chunk: string) => void,
): RunResult {
  let note = ''
  if (timedOut) note = `\n[stopped after ${seconds} seconds]\n`
  else if (signal?.aborted) note = '\n[stopped]\n'
  else if (code !== null && code > 128) note = `\n[${ending(code, false, seconds)}]\n`
  if (note) onOutput(note)
  return { phase, ok: code === 0, code, output: output + note, timedOut }
}

// One script for the build and every case, since each call into WSL is slow. Each case gets its
// own process group, its own time limit and its own output file, so none can affect another.
function testScript(mark: string, build: string, seconds: number, runs: { name: string; command: string }[]): string {
  const cases = runs.map((one) => `step ${one.name} ${seconds} 3000 ${quote(one.command)}`)
  return `
exec 2> /dev/null
dir=$(mktemp -d "$PWD/test.XXXXXX") && cd "$dir" || exit 1
out="$dir.out"
late="$dir.late"
trap 'rm -rf "$dir" "$out" "$late"' EXIT
tar -xmf - 2>&1 || exit 1
set -m
step() {
  local name=$1 seconds=$2 keep=$3 job watch code
  rm -f "$late"
  bash -c "ulimit -f 262144; $4" < /dev/null > "$out" 2>&1 &
  job=$!
  { sleep "$seconds"; touch "$late"; kill -9 -- -$job; } > /dev/null &
  watch=$!
  wait $job
  code=$?
  kill -9 -- -$watch -$job
  printf '\\n%s %s %s %s\\n' ${mark} "$name" "$code" "$([ -e "$late" ] && echo late)"
  if [ "$code" = 0 ] && [ "$name" != +build ]; then return 0; fi
  if [ "$(wc -c < "$out")" -gt "$keep" ]; then
    head -c $((keep / 2)) "$out"
    printf '\\n[...]\\n'
    tail -c $((keep / 2)) "$out"
  else
    cat "$out"
  fi
  return "$code"
}
step +build ${BUILD_SECONDS} 20000 ${quote(build)} || exit 0
${cases.join('\n')}
`
}
