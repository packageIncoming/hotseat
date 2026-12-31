import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Pack } from '../pack/schema.ts'
import { createRunner } from '../run/runner.ts'
import { checkShell } from '../run/shell.ts'
import type { RunResult, Shell } from '../run/types.ts'

const MAIN = '#include <cstdio>\n#include "sum.hpp"\nint main() { std::printf("two and two is %d\\n", sum(2, 2)); }\n'
const SUM = 'inline int sum(int a, int b) { return a + b; }\n'
const ENDLESS = '#include <cstdio>\nint main() {\n  std::puts("going");\n  std::fflush(stdout);\n  for (volatile int i = 0;; i = i + 1 & 7) {}\n}\n'
const CASES = '#include <cstring>\n#include "../sum.hpp"\nint main(int, char** argv) { return sum(2, 2) == (std::strcmp(argv[1], "right") == 0 ? 4 : 5) ? 0 : 1; }\n'
const STOP_LIMIT_MS = 10_000

const PACK: Pack = {
  id: 'check',
  dir: '',
  hash: 'check',
  meta: {
    title: 'Check',
    type: 'coding',
    difficulty: 'easy',
    minutes: 5,
    statement: 'shown',
    pair: false,
    pace: 1,
    key_terms: [],
    opening: 'Hello.',
    closing: 'Goodbye.',
    stages: ['sum'],
    code: { open: 'main.cpp', build: 'g++ $CXXFLAGS main.cpp -o main', run: './main' },
    tests: { build: 'g++ $CXXFLAGS tests/cases.cpp -o cases', run: './cases {case}', timeout_seconds: 10 },
  },
  interviewer: '',
  rubric: { areas: [] },
  stages: [
    {
      id: 'sum',
      title: 'Sum',
      target_minute: 5,
      say: 'Add them.',
      answers: [],
      check: { ask: 'Does it work?', expect: 'Yes.' },
      probes: [],
      cases: ['right', 'wrong'].map((name) => ({ name, try: name, needs: [] })),
    },
  ],
  files: { 'main.cpp': MAIN, 'sum.hpp': SUM },
}

// Builds, runs, stops and tests a few lines of C++ the way an interview does. Fails with what is wrong.
export async function tryCode(shell: Shell, signal: AbortSignal): Promise<void> {
  const missing = await checkShell(shell, PACK.meta)
  if (missing.length > 0) throw new Error(missing.join('\n'))

  const dir = await mkdtemp(join(tmpdir(), 'hotseat-check-'))
  try {
    await mkdir(join(dir, 'tests'))
    await writeFile(join(dir, 'tests', 'cases.cpp'), CASES)
    const runner = await createRunner({ ...PACK, dir }, shell)
    const quit = () => void runner.dispose()
    signal.addEventListener('abort', quit)
    try {
      const ran = await runner.run({}, () => {}, signal)
      signal.throwIfAborted()
      if (!ran.ok || !ran.output.includes('two and two is 4')) throw new Error(`A small C++ program didn't ${ran.phase}. It said: ${ran.output.trim() || 'nothing'}`)

      const stop = new AbortController()
      const stopped = await new Promise<RunResult>((resolve, reject) => {
        const onOutput = (chunk: string) => {
          if (!chunk.includes('going') || stop.signal.aborted) return
          stop.abort()
          setTimeout(() => reject(new Error("A program that never ends couldn't be stopped. Restart the computer and try again.")), STOP_LIMIT_MS).unref()
        }
        runner.run({ 'main.cpp': ENDLESS }, onOutput, AbortSignal.any([signal, stop.signal])).then(resolve, reject)
      })
      signal.throwIfAborted()
      if (!stop.signal.aborted) throw new Error(`A program that never ends didn't start. It said: ${stopped.output.trim() || 'nothing'}`)

      const { buildOutput, cases } = await runner.test({}, 'sum', new Set())
      const went = cases.map(({ status }) => status).join()
      if (went !== 'pass,fail') throw new Error(`The hidden tests don't work. One should pass and one should fail, and it was: ${went}. ${buildOutput.trim()}`.trim())
    } finally {
      signal.removeEventListener('abort', quit)
      await runner.dispose()
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
