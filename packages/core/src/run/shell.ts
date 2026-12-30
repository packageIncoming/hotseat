import { spawn } from 'node:child_process'
import type { ExecOptions, ExecResult, Shell } from './types.ts'

const OUTPUT_CAP = 200 * 1024
const START_LIMIT_MS = 60_000

const NO_WSL =
  'WSL is not installed. Open PowerShell as administrator, run "wsl --install", restart the computer, then try again.'
const NO_BASH =
  'Your default WSL distribution has no bash. The one Docker Desktop installs is like that. ' +
  'Run "wsl --list" to see what you have, then "wsl --set-default Ubuntu", or "wsl --install" if there is no Ubuntu.'

export const quote = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`

// bash reads this script from stdin, so nothing ever goes through Windows command line quoting.
// The command's own output is all on stdout. stderr carries only the hotseat- lines, and bash's
// messages about killed jobs are dropped because they repeat the text of this script.
// The braces make bash read the whole script before it starts, which leaves the rest of stdin
// for the command's input. After that stdin stays open: when it closes, because we cancelled or
// the app died, the command and everything it started is killed.
function script(command: string, options: ExecOptions, inputSize: number): string {
  const limit = options.timeoutSeconds === undefined ? null : Math.ceil(options.timeoutSeconds)
  const env = Object.entries(options.env ?? {}).map(([name, value]) => `export ${name}=${quote(value)}`)
  return `{
exec 3<&0 4>&2 2> /dev/null
echo hotseat-ready >&4
cd
in=/dev/null
${inputSize > 0 ? `in=$(mktemp) && head -c ${inputSize} <&3 > "$in"` : ''}
${env.join('\n')}
${options.cwd ? `cd ${quote(options.cwd)} 2>&1 || { echo hotseat-exit 1 >&4; exit; }` : ''}
set -m
bash -c ${quote(command)} < "$in" 2>&1 3<&- 4>&- &
job=$!
{
  began=$SECONDS
  read -r ${limit === null ? '' : `-t ${limit}`} _ <&3
  ${limit === null ? '' : `[ $((SECONDS - began)) -ge ${limit} ] && echo hotseat-timeout >&4`}
  kill -9 -- -$job
} &
watch=$!
wait $job
code=$?
kill -9 -- -$watch -$job
[ "$in" = /dev/null ] || rm -f "$in"
echo "hotseat-exit $code" >&4
exit
}
`
}

// wsl.exe prints its own errors as UTF-16 unless it is new enough to honor WSL_UTF8.
function decode(bytes: Buffer): string {
  return bytes.toString(bytes.includes(0) ? 'utf16le' : 'utf8').trim().replace(/\s*\r?\n\s*/g, ' ')
}

function exec(command: string, options: ExecOptions): Promise<ExecResult> {
  const { signal, onOutput } = options
  if (signal?.aborted) return Promise.resolve({ code: null, output: '', timedOut: false })
  const windows = process.platform === 'win32'
  const input = Buffer.from(options.stdin ?? '')

  return new Promise((resolve, reject) => {
    const child = windows
      ? spawn('wsl.exe', ['--exec', 'bash', '-s'], { env: { ...process.env, WSL_UTF8: '1' }, windowsHide: true })
      : spawn('bash', ['-s'], { detached: true })

    const decoder = new TextDecoder()
    let output = ''
    let firstBytes = Buffer.alloc(0)
    let control = ''
    let finishing: NodeJS.Timeout | undefined

    const name = windows ? 'WSL' : 'bash'
    const started = () => control.includes('hotseat-ready')
    const said = () => decode(firstBytes) || control.trim()
    const startLimit = setTimeout(() => {
      if (started()) return
      child.kill()
      settle(() => reject(new Error(`${name} did not start within a minute. ${said()}`.trim())))
    }, START_LIMIT_MS)

    // Closing stdin ends the command. The timer covers a process that escaped and still holds a pipe.
    const finish = () => {
      child.stdin.end()
      finishing ??= setTimeout(() => {
        child.kill()
        done()
      }, 2000)
    }

    const settle = (how: () => void) => {
      clearTimeout(startLimit)
      clearTimeout(finishing)
      signal?.removeEventListener('abort', finish)
      child.stdout.destroy()
      child.stderr.destroy()
      how()
    }

    const done = () => {
      const code = /^hotseat-exit (\d+)/m.exec(control)
      const timedOut = control.includes('hotseat-timeout')
      settle(() => {
        if (signal?.aborted || timedOut) resolve({ code: null, output, timedOut })
        else if (code) resolve({ code: Number(code[1]), output, timedOut })
        else if (started()) reject(new Error(`${name} stopped before the command finished.`))
        else if (windows && said().includes('execvpe')) reject(new Error(NO_BASH))
        else reject(new Error(`${name} could not start. ${said()}`.trim()))
      })
    }

    child.stdout.on('data', (chunk: Buffer) => {
      if (firstBytes.length < 4096) firstBytes = Buffer.concat([firstBytes, chunk])
      if (output.length >= OUTPUT_CAP) return
      let text = decoder.decode(chunk, { stream: true })
      if (output.length + text.length >= OUTPUT_CAP) {
        text = text.slice(0, OUTPUT_CAP - output.length) + '\n[output cut at 200 KB]\n'
      }
      output += text
      if (text) onOutput?.(text)
    })
    child.stderr.on('data', (chunk: Buffer) => {
      control += chunk.toString().replaceAll('\0', '')
      if (/^hotseat-exit \d+\n/m.test(control)) finish()
    })
    child.on('error', () => settle(() => reject(new Error(windows ? NO_WSL : 'bash was not found on this computer.'))))
    child.on('close', done)
    signal?.addEventListener('abort', finish)

    child.stdin.on('error', () => {})
    child.stdin.write(script(command, options, input.length))
    child.stdin.write(input)
  })
}

export function createShell(): Shell {
  return { exec: (command, options = {}) => exec(command, options) }
}

const CHECK = `
command -v g++ > /dev/null || { echo no-compiler; exit; }
dir=$(mktemp -d) && cd "$dir" && echo 'int main() {}' > a.cpp
g++ -std=c++20 -fsanitize=address,undefined a.cpp -o a && ./a && echo works
rm -rf "$dir"
`

export async function checkShell(shell: Shell): Promise<string[]> {
  const install =
    process.platform === 'darwin'
      ? 'Run: xcode-select --install'
      : `${process.platform === 'win32' ? 'Open your WSL terminal and run' : 'Run'}: sudo apt update && sudo apt install -y g++`
  try {
    const { output, timedOut } = await shell.exec(CHECK, { timeoutSeconds: 60 })
    if (output.includes('no-compiler')) return [`g++ is not installed. ${install}`]
    if (timedOut) return ['g++ took more than a minute to build an empty program.']
    if (!output.includes('works')) {
      return [`g++ is installed but cannot build and run an empty C++20 program with sanitizers on. It said: ${output.trim()}`]
    }
    return []
  } catch (error) {
    return [(error as Error).message]
  }
}
