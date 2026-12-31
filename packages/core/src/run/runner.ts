import { randomUUID } from 'node:crypto'
import { join, posix } from 'node:path'
import { languagesOf } from '../make/languages.ts'
import type { Case, Pack } from '../pack/schema.ts'
import { readTree } from '../pack/tree.ts'
import { markEnds } from './ending.ts'
import { quote } from './shell.ts'
import { tar } from './tar.ts'
import type { CaseResult, ExecResult, Files, Runner, RunResult, Shell, TestResult } from './types.ts'

type Tests = NonNullable<Pack['meta']['tests']>

const CXXFLAGS = '-std=c++20 -O1 -g -Wall -Wextra -fsanitize=address,undefined'
const BUILD_SECONDS = 120
const RUN_SECONDS = 30

// More than any answer to an interview needs. Without it, an endless loop fills the memory or the
// disk of the whole computer. C++ is held to the first one by its sanitizer, which needs far more
// room than it uses, and the other languages by a limit on each process.
const MEMORY_MB = 2048
const FILE_KB = 256 * 1024

const SIGNALS: Record<number, string> = {
  4: 'illegal instruction',
  5: 'stopped by a check in the program',
  6: 'aborted',
  [process.platform === 'darwin' ? 10 : 7]: 'bus error',
  8: 'arithmetic error, such as dividing by zero',
  9: 'killed, most likely because it used up the memory',
  11: 'segmentation fault',
  13: 'wrote to something that was already closed',
  25: 'wrote too much',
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

  // Whatever happens to the app, its folder goes away with this command. Only the computer going down
  // leaves one, which nobody touches any more, so it goes here.
  const closing = new AbortController()
  const going = new Set<Promise<unknown>>()
  const folder = `.cache/hotseat/${randomUUID()}`
  const home = await new Promise<string>((resolve, reject) => {
    const keeper = shell.exec('pwd; find .. -mindepth 1 -maxdepth 1 -mmin +3 -exec rm -rf {} + 2> /dev/null\nwhile :; do touch .; sleep 60; done', {
      cwd: folder,
      signal: closing.signal,
      lastly: `cd; for _ in 1 2 3 4 5; do rm -rf ${folder} && break; sleep 0.5; done`,
      onOutput: (chunk) => resolve(chunk.trim()),
    })
    going.add(keeper)
    keeper.then(({ output }) => reject(new Error(`Could not make a folder to build in. ${output.trim()}`)), reject)
  })

  const env = {
    CXXFLAGS: code.cxxflags ?? CXXFLAGS,
    // What a compiler leaves behind when it's stopped goes away with the folder.
    TMPDIR: `${home}/tmp`,
    ASAN_OPTIONS: `hard_rss_limit_mb=${MEMORY_MB}`,
    // Stops a warning that programs built with the address sanitizer print on a Mac.
    MallocNanoZone: '0',
  }

  const limits = `ulimit -f ${FILE_KB}${languagesOf(pack.meta).includes('cpp') ? '' : `; ulimit -d ${MEMORY_MB * 1024}`}`
  const exec: Shell['exec'] = (command, options) => {
    const signal = options?.signal ? AbortSignal.any([options.signal, closing.signal]) : closing.signal
    const one = shell.exec(`mkdir -p "$TMPDIR"; { ${limits}; } 2> /dev/null\n${command}`, { ...options, env, signal }).finally(() => going.delete(one))
    going.add(one)
    return one
  }

  // Builds the hidden tests with these files and runs the named cases. Returns how each one went,
  // and how the build went as +build. Only a test that came to its own end has ended.
  async function attempt(files: Record<string, string | Buffer>, { build, run, timeout_seconds }: Tests, names: string[]) {
    const mark = `hotseat-${randomUUID()}`
    const own = Object.entries({ ...pack.files, ...files }).filter(([path]) => !inTests(path))
    const end = `${home}/${randomUUID()}`
    const theirs = markEnds(hidden, end).map(([path, content]): [string, string | Buffer] => [`tests/${path}`, content])
    const runs = names.map((name) => ({ name, command: run.replaceAll('{case}', name) }))
    const { output } = await exec(testScript(mark, end, build, timeout_seconds, runs), {
      cwd: `${home}/test`,
      stdin: tar([...own, ...theirs]),
      timeoutSeconds: BUILD_SECONDS + runs.length * (timeout_seconds + 1) + 30,
    })
    const parts = new Map(
      output.split(`\n${mark} `).slice(1).map((part) => {
        const [name = '', status, ...more] = part.split('\n', 1)[0]!.split(' ')
        const said = part.slice(part.indexOf('\n') + 1).trim()
        return [name, { code: Number(status), late: more.includes('late'), ended: more.includes('ended'), said }]
      }),
    )
    // Not their code's fault, so it must not count as code that doesn't build.
    if (!parts.has('+build')) throw new Error(`The hidden tests could not be started. ${output.trim()}`.trim())
    return parts
  }

  // Whether the end of this pack's tests can be seen at all. The pack's own solution comes to it.
  let visible: Promise<boolean> | undefined
  const endIsVisible = (tests: Tests, stageId: string, name: string) =>
    (visible ??= readTree(join(pack.dir, 'reference', stageId)).then(
      async (solution) => (await attempt(Object.fromEntries(solution), tests, [name])).get(name)?.ended ?? false,
    ))

  return {
    async run(files, onOutput, signal) {
      const step = async (phase: RunResult['phase'], command: string, seconds: number, stdin?: Buffer) => {
        const result = await exec(command, { cwd: `${home}/run`, stdin, timeoutSeconds: seconds, signal, onOutput })
        return finished(phase, result, seconds, signal, onOutput)
      }
      const all = tar(Object.entries({ ...pack.files, ...files }))
      const built = await step('build', `${UNPACK} && {\n${code.build}\n}`, BUILD_SECONDS, all)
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

      const parts = await attempt(files, tests, counted.map((one) => one.name))
      const build = parts.get('+build')!
      const built = build.code === 0
      for (const one of counted) {
        const part = parts.get(one.name)
        if (!built) one.detail = 'the code did not build with the tests'
        else if (!part) one.detail = 'the case never finished'
        else if (part.code === 0 && !part.ended && (await endIsVisible(tests, stageId, one.name))) one.detail = 'the code ended the program before the test was over'
        else if (part.code === 0) one.status = 'pass'
        else one.detail = `${ending(part.code, part.late, tests.timeout_seconds)}\n${part.said}`.trim()
      }
      const slow = build.late ? `the build was stopped after ${BUILD_SECONDS} seconds\n` : ''
      return { built, buildOutput: slow + build.said, cases }
    },

    async dispose() {
      closing.abort()
      await Promise.allSettled(going)
    },
  }
}

function inTests(path: string): boolean {
  const clean = posix.normalize(path.replaceAll('\\', '/')).replace(/^\/+/, '')
  return clean === 'tests' || clean.startsWith('tests/')
}

function ending(code: number, late: boolean, seconds: number): string {
  if (late) return `timed out after ${seconds} seconds`
  // Returning -1 is exit code 255, which isn't a crash.
  const crash = SIGNALS[code - 128]
  return crash ? `crashed: ${crash}` : `exit code ${code}`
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
  // The sanitizer says so too, but above a long map of the memory.
  else if (output.includes('hard rss limit exhausted')) note = `\n[stopped because it used more than ${MEMORY_MB / 1024} GB of memory]\n`
  else if (code !== null && SIGNALS[code - 128]) note = `\n[${ending(code, false, seconds)}]\n`
  if (note) onOutput(note)
  return { phase, ok: code === 0, code, output: output + note, timedOut }
}

// Only files that differ are replaced, so make and cmake rebuild only what they need to. They are
// compared with what is there, because a program can write over its own files.
const UNPACK = `new=$(mktemp -d ../new.XXXXXX) && tar -xmf - -C "$new" && (cd "$new" && find . -type f) | while IFS= read -r file; do
  cmp -s "$new/$file" "$file" || { mkdir -p "$(dirname "$file")" && mv -f "$new/$file" "$file"; } || exit 1
done && rm -rf "$new"`

// One script for the build and every case, since each call into WSL is slow. Each case gets its
// own process group, its own time limit and its own output file, so none can affect another.
function testScript(mark: string, end: string, build: string, seconds: number, runs: { name: string; command: string }[]): string {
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
  rm -rf "$late" ${quote(end)}
  bash -c "$4" < /dev/null > "$out" 2>&1 &
  job=$!
  { sleep "$seconds"; : > "$late"; kill -9 -- -$job; } > /dev/null &
  watch=$!
  wait $job
  code=$?
  kill -9 -- -$watch -$job
  printf '\\n%s %s %s %s\\n' ${mark} "$name" "$code" "$([ -e "$late" ] && printf 'late '; [ -e ${quote(end)} ] && echo ended)"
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
