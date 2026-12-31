import type { Files, Runner, RunResult, TestResult } from '../run/types.ts'
import type { Judged, LeetcodeClient } from './client.ts'
import type { LeetcodeRecord } from './types.ts'

// The file with what the Run button tries, one argument on each line like on LeetCode. Theirs to add to.
export const INPUTS = 'inputs.txt'
export const TOO_SLOW = 'Too slow'

const PASSED = 10
const COMPILE_ERROR = 20
// 16, an error inside LeetCode's judge, is left out, since it says nothing about the code.
const FAILURES: Record<number, string> = {
  11: 'Wrong answer',
  12: 'Too much memory',
  13: 'Printed too much',
  14: TOO_SLOW,
  15: 'Crashed',
}

// LeetCode builds and runs the code, so nothing has to be installed here. Run tries the inputs in the
// file, and the hidden tests are a submission from the person's account.
export function createJudge(client: LeetcodeClient, { problem, language, inputNames, pack }: LeetcodeRecord): Runner {
  const main = pack.meta.code!.open
  const handed = (files: Files) => ({ slug: problem.slug, questionId: problem.questionId, language, code: files[main] ?? '' })

  return {
    async run(files, onOutput, signal) {
      const input = (files[INPUTS] ?? '').trim()
      if (!input) return tell(onOutput, { ok: false, code: 1, output: `There is nothing in ${INPUTS} to run the code on.` })
      try {
        return tell(onOutput, described(await client.run(handed(files), input, signal), input, inputNames))
      } catch (error) {
        if (!signal?.aborted) throw error
        return tell(onOutput, { ok: false, code: null, output: '[stopped]' })
      }
    },

    async test(files, stageId): Promise<TestResult> {
      const judged = await client.submit(handed(files))
      const one = (status: 'pass' | 'fail', what: string, detail = '') => ({ name: 'leetcode', stage: stageId, try: what, status, detail })
      if (judged.status_code === COMPILE_ERROR) return { built: false, buildOutput: compileError(judged), cases: [one('fail', '', 'It did not compile.')] }
      const { total_correct: right, total_testcases: total } = judged
      if (judged.status_code === PASSED) return { built: true, buildOutput: '', cases: [one('pass', total ? `all ${total} of LeetCode's tests` : "LeetCode's tests")] }

      const input = judged.last_testcase ?? ''
      const detail = [
        `${failureOf(judged)}.`,
        input && `The input:\n${clip(input)}`,
        judged.expected_output && `Expected: ${clip(judged.expected_output)}\nGot: ${clip([judged.code_output ?? ''].flat().join('\n'))}`,
        runtimeError(judged),
      ]
      // LeetCode stops at the first one that fails.
      const before = right && total ? [{ ...one('pass', `${right} of LeetCode's ${total} tests`), name: 'leetcode-before' }] : []
      return { built: true, buildOutput: '', cases: [...before, one('fail', inWords(input, inputNames), detail.filter(Boolean).join('\n'))] }
    },

    async dispose() {},
  }
}

function tell(onOutput: (chunk: string) => void, result: Pick<RunResult, 'ok' | 'code' | 'output'> & Partial<RunResult>): RunResult {
  const output = `${result.output.trimEnd()}\n`
  onOutput(output)
  return { phase: 'run', timedOut: false, ...result, output }
}

function described(judged: Judged, input: string, names: string[]): Parameters<typeof tell>[1] {
  if (judged.status_code === COMPILE_ERROR) return { phase: 'build', ok: false, code: 1, output: compileError(judged) }
  if (judged.status_code !== PASSED) {
    const output = [`${failureOf(judged)}.`, runtimeError(judged), judged.last_testcase && `On:\n${clip(judged.last_testcase)}`]
    return { ok: false, code: 1, timedOut: judged.status_code === 14, output: output.filter(Boolean).join('\n') }
  }
  // Every list can have an empty entry at its end that belongs to no input.
  const answers = judged.code_answer ?? []
  const marks = judged.compare_result ?? ''
  const count = marks.length || judged.total_testcases || answers.length
  const lines = input.split('\n')
  const each = Number.isInteger(lines.length / count) ? lines.length / count : lines.length
  const cases = Array.from({ length: count }, (_, i) => {
    const wanted = judged.expected_code_answer?.[i]
    const right = marks[i] ? marks[i] === '1' : answers[i] === wanted
    const printed = judged.std_output_list?.[i]?.trimEnd()
    const text = [
      `Input ${i + 1}: ${right ? 'right' : 'wrong'}`,
      indented(withNames(lines.slice(i * each, (i + 1) * each), names)),
      `  Got: ${clip(answers[i] ?? '')}`,
      !right && `  Expected: ${clip(wanted ?? '')}`,
      printed && `  Printed:\n${indented(clip(printed))}`,
    ]
    return { right, text: text.filter(Boolean).join('\n') }
  })
  const ok = judged.correct_answer !== false && cases.every(({ right }) => right)
  return { ok, code: ok ? 0 : 1, output: cases.map(({ text }) => text).join('\n\n') }
}

function failureOf({ status_code: code }: Judged): string {
  const failure = FAILURES[code ?? 0]
  if (failure) return failure
  throw new Error(`LeetCode's judge had a problem of its own (code ${code}). Try again.`)
}

const compileError = (judged: Judged) => clip(judged.full_compile_error || judged.compile_error || 'It did not compile, and LeetCode gave no reason.')
const runtimeError = (judged: Judged) => clip(judged.full_runtime_error || judged.runtime_error || '')

const LONGEST = 3000
const clip = (text: string) => (text.length <= LONGEST ? text : `${text.slice(0, LONGEST / 2)}\n[...]\n${text.slice(-LONGEST / 2)}`)
const indented = (text: string) => text.replace(/^/gm, '  ')

const withNames = (values: string[], names: string[]) =>
  values.map((value, i) => (values.length === names.length ? `${names[i]} = ${clip(value)}` : clip(value))).join('\n')

// An interviewer reads this one out, and the report lists it.
function inWords(input: string, names: string[]): string {
  if (!input) return 'one of the less obvious inputs'
  const said = withNames(input.trim().split('\n'), names).replaceAll('\n', ', ')
  return said.length <= 160 ? said : 'a very large input, too long to read out'
}
