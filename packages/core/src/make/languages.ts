import type { Pack } from '../pack/schema.ts'
import type { Shell } from '../run/types.ts'
import type { Language } from './types.ts'

export const LANGUAGES: Record<Language, { name: string; files: RegExp; version: string }> = {
  cpp: { name: 'C++', files: /\.(cpp|cc|hpp|h)$/, version: 'g++ --version' },
  python: { name: 'Python', files: /\.py$/, version: 'python3 --version' },
  java: { name: 'Java', files: /\.java$/, version: 'java -version > /dev/null 2>&1 && javac -version 2> /dev/null' },
  go: { name: 'Go', files: /\.go$/, version: 'go version' },
  // rustc can't link a program without a C compiler.
  rust: { name: 'Rust', files: /\.rs$/, version: 'rustc --version && cc --version' },
  javascript: { name: 'JavaScript', files: /\.m?js$/, version: 'node --version' },
}

// A line that starts with "$ " is a command to run. The window shows it with a button to copy it.
export const NO_COMPILER =
  process.platform === 'win32'
    ? `The C++ compiler, g++, isn't installed in WSL. Open PowerShell, run this and try again.\n$ wsl -u root -- sh -c "apt update && apt install -y g++"`
    : process.platform === 'darwin'
      ? "The C++ compiler isn't installed. Open Terminal, run this, press Install in the window that opens, and try again when it's done.\n$ xcode-select --install"
      : "The C++ compiler, g++, isn't installed. Open a terminal, run this and try again. If your system has no apt, install g++ its own way.\n$ sudo apt update && sudo apt install -y g++"

// What a pack's code is written in and run with. The language of the file it opens on comes first.
export function languagesOf({ meta: { code, tests }, files }: Pick<Pack, 'meta' | 'files'>): Language[] {
  if (!code) return []
  const words = [code.build, code.run, tests?.build, tests?.run].join(' ').split(/[\s;&|()]+/)
  const all = Object.keys(LANGUAGES) as Language[]
  // A build through make or cmake doesn't name the compiler, so the commands alone aren't enough.
  const opens = all.filter((one) => LANGUAGES[one].files.test(code.open))
  const found = [...new Set([...opens, ...all.filter((one) => words.includes(LANGUAGES[one].version.split(' ')[0]!))])]
  if (found.length > 0) return found
  // A repo can open on its README and build through a script of its own.
  return all.filter((one) => Object.keys(files).some((path) => LANGUAGES[one].files.test(path)))
}

// Asked for its version instead of looked up by name, because macOS has stand-ins for tools that
// aren't installed.
export async function toolchains(shell: Shell): Promise<Map<Language, string>> {
  const asks = Object.entries(LANGUAGES).map(
    ([language, { version }]) => `said=$( { ${version}; } 2>&1 ) && echo "${language} $(head -n 1 <<< "$said")"`,
  )
  const { output } = await shell.exec(asks.join('\n'), { timeoutSeconds: 60 })
  const found = output.split('\n').map((line) => /^(\w+) (.*)$/.exec(line)).filter((match) => match !== null)
  return new Map(found.map(([, language, version]) => [language as Language, version!]))
}

export async function languagesIn(shell: Shell): Promise<Language[]> {
  const found = [...(await toolchains(shell)).keys()]
  if (found.length === 0) throw new Error(NO_COMPILER)
  return found
}
