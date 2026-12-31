import { spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { LANGUAGES, languagesOf, NO_COMPILER } from '../make/languages.ts'
import type { Pack } from '../pack/schema.ts'
import type { ExecOptions, ExecResult, Shell } from './types.ts'

const OUTPUT_CAP = 200 * 1024
const START_LIMIT_MS = 60_000

// A line that starts with "$ " is a command to run. The window shows it with a button to copy it.
const NO_WSL =
  "Code runs in WSL, which is Linux inside Windows, and that isn't set up on this computer. " +
  'Open PowerShell as administrator, run this, restart the computer and try again.\n$ wsl --install'
const NO_BASH =
  'The Linux that WSL uses by default has no bash. The one from Docker Desktop is like that. ' +
  'Open PowerShell, run these two one after the other and try again.\n$ wsl --install -d Ubuntu\n$ wsl --set-default Ubuntu'

export const quote = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`

// bash reads this script from stdin, so nothing ever goes through Windows command line quoting.
// The command's own output is all on stdout. stderr carries only the hotseat- lines, and bash's
// messages about killed jobs are dropped because they repeat the text of this script.
// The braces make bash read the whole script before it starts, which leaves the rest of stdin
// for the command's input. After that stdin stays open: when it closes, because we cancelled or
// the app died, the command and everything it started is killed.
// Go and Rust are put on the PATH by a profile, which only a login shell reads. WSL and an app that
// was started from an icon don't.
// The command runs in a box where Linux allows one: its own numbering of processes, which ends with
// everything in it, or else a cgroup, which Ubuntu 24.04 lets an app have that was started from the
// desktop. On a Mac what moved out of the command's group is found by a mark in its environment, or
// by the folder it's in, since a program can write over the first. It is frozen before it's killed,
// so that it can't go on making more of itself, and it runs out of room for that, because the
// command may have fewer processes than this script.
// bash prints things before it starts, such as that LC_ALL is a locale it doesn't have, so stderr
// only joins the output after that. The bash around it stays, since a program that is the first
// process of its box doesn't get its own signals.
// fds 3 and 4 are closed inside. As redirections on its bash they make bash 3.2, the one on every
// Mac, free the same buffer twice and crash.
// The limit of processes doesn't hold for root, whom some use WSL as. The highest number that a box
// gives out does. Before 6.14 Linux had one for the whole computer, so there it's left alone.
// When wsl.exe is killed, bash can be told to go too, and then it still has to clean up.
// If the memory runs out, Linux ends what has 1000 there before anything else, such as this app.
function script(command: string, options: ExecOptions, inputSize: number): string {
  const limit = options.timeoutSeconds === undefined ? null : Math.ceil(options.timeoutSeconds)
  const env = Object.entries(options.env ?? {}).map(([name, value]) => `export ${name}=${quote(value)}`)
  return `{
exec 3<&0 4>&2 2> /dev/null
trap : HUP TERM PIPE
echo hotseat-ready >&4
cd
more=$(bash -lc 'echo; echo "$PATH"' < /dev/null | tail -n 1)
[ "$more" ] && PATH=$PATH:$more
${options.cwd ? `{ mkdir -p ${quote(options.cwd)} && cd ${quote(options.cwd)}; } 2>&1 || { echo hotseat-exit 1 >&4; exit; }` : ''}
in=/dev/null
${inputSize > 0 ? `in=$(mktemp) && head -c ${inputSize} <&3 > "$in"` : ''}
${env.join('\n')}
box=(unshare --user --map-current-user --pid --mount-proc --fork --kill-child)
group=
if ! "\${box[@]}" true; then
  box=()
  group=/sys/fs/cgroup$(sed -n 's/^0:://p' /proc/self/cgroup)/hotseat-$$
  [ -w "\${group%/*}/cgroup.kill" ] && mkdir "$group" || group=
fi
mark=${randomUUID()}
most=$(( $( { ls -d /proc/[0-9]*/task/* || ps -axo pid=; } | wc -l) + 1000 ))
${options.cwd ? 'work=$PWD' : ''}
strays() {
  if [ -d /proc/self ]; then
    grep -lzxF "HOTSEAT_RUN=$mark" /proc/[0-9]*/environ
    [ "$work" ] && find /proc/[0-9]*/cwd -maxdepth 0 '(' -lname "$work" -o -lname "$work/*" ')'
  else
    ps -axEwwo pid=,command= | grep "[H]OTSEAT_RUN=$mark"
    [ "$work" ] && lsof -a -u "$UID" -d cwd -Fpn | awk -v work="n$work/" '/^p/ { pid = $0 } index($0 "/", work) == 1 { print pid }'
  fi | sed 's/^[^0-9]*\\([0-9]*\\).*/\\1/'
}
stop() {
  [ "$group" ] && echo 1 > "$group/cgroup.kill"
  kill -9 -- -$job
  if [ "\${#box[@]}" = 0 ] && [ ! "$group" ]; then
    for how in STOP STOP STOP STOP STOP KILL KILL; do
      rest=$(strays)
      [ "$rest" ] || break
      kill -$how $rest
    done
  fi
}
clean() {
  [ "$group" ] && { sleep 0.1; rmdir "$group"; }
  [ "$in" = /dev/null ] || rm -f "$in"
  ${options.lastly ?? ''}
}
set -m
HOTSEAT_RUN=$mark "\${box[@]}" bash -c ${quote(`exec 3<&- 4>&-
[ "$2" ] && echo 0 > "$2/cgroup.procs"
echo 1000 > /proc/self/oom_score_adj
ulimit -u "$1" || ulimit -u $(( $(ulimit -u) - 100 ))
[ $$ = 1 ] && { echo 6.14; uname -r; } | sort -VC && echo "$1" > /proc/sys/kernel/pid_max
bash -c "$0"
exit $?`)} ${quote(`exec 2>&1\n${command}`)} "$most" "$group" < "$in" &
job=$!
cd /
{
  began=$SECONDS
  read -r ${limit === null ? '' : `-t ${limit}`} _ <&3
  ${limit === null ? '' : `[ $((SECONDS - began)) -ge ${limit} ] && echo hotseat-timeout >&4`}
  stop
  kill -0 $$ || clean
} &
watch=$!
wait $job
code=$?
kill -9 -- -$watch
stop
clean
echo "hotseat-exit $code" >&4
exit
}
`
}

// wsl.exe prints its own errors as UTF-16 unless it is new enough to honor WSL_UTF8.
function decode(bytes: Buffer): string {
  return bytes.toString(bytes.includes(0) ? 'utf16le' : 'utf8').trim().replace(/\s*\r?\n\s*/g, ' ')
}

// What WSL says when there is no Linux in it comes in the language of the computer, so it isn't read.
function hasLinux(): boolean {
  const { status, stdout } = spawnSync('wsl.exe', ['--list', '--quiet'], { windowsHide: true })
  return status === 0 && decode(stdout) !== ''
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

    // Closing stdin ends the command. Nobody has to wait while the script is still cleaning up after it.
    const finish = () => {
      child.stdin.end()
      finishing ??= setTimeout(() => {
        setTimeout(() => child.kill(), 30_000).unref()
        done()
      }, 2000)
    }

    // For when even the script can't go on, such as when Linux has no memory left.
    const { timeoutSeconds } = options
    const overdue = timeoutSeconds && setTimeout(finish, START_LIMIT_MS + timeoutSeconds * 1000)

    const settle = (how: () => void) => {
      clearTimeout(startLimit)
      clearTimeout(overdue)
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
        else if (windows && !hasLinux()) reject(new Error(NO_WSL))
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

// A Mac has a g++ before it has a compiler. That one only offers to install it.
const CHECK = `
command -v g++ > /dev/null || { echo no-compiler; exit; }
[ "$(uname)" != Darwin ] || xcode-select -p > /dev/null 2>&1 || { echo no-compiler; exit; }
dir=$(mktemp -d) && cd "$dir" && echo 'int main() {}' > a.cpp
g++ -std=c++20 -fsanitize=address,undefined a.cpp -o a && ./a && echo works
rm -rf "$dir"
`

// Only asks for what this pack is built and run with.
export async function checkShell(shell: Shell, pack: Pick<Pack, 'meta' | 'files'>): Promise<string[]> {
  const problems: string[] = []
  for (const language of languagesOf(pack)) {
    const { name, version } = LANGUAGES[language]
    if (language === 'cpp') problems.push(...(await checkCompiler(shell)))
    else if ((await shell.exec(version, { timeoutSeconds: 60 })).code !== 0) {
      const where = process.platform === 'win32' ? ' in WSL' : ''
      problems.push(`This interview is in ${name}, and ${version.split(' ')[0]} is missing or doesn't work${where}. Install it and try again.`)
    }
  }
  return problems
}

async function checkCompiler(shell: Shell): Promise<string[]> {
  try {
    const { output, timedOut } = await shell.exec(CHECK, { timeoutSeconds: 60 })
    if (output.includes('no-compiler')) return [NO_COMPILER]
    if (timedOut) return ['g++ took more than a minute to build an empty program.']
    if (!output.includes('works')) {
      return [`g++ is installed but cannot build and run an empty C++20 program with sanitizers on. It said: ${output.trim()}`]
    }
    return []
  } catch (error) {
    return [(error as Error).message]
  }
}
