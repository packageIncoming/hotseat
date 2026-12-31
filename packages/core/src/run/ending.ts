import { LANGUAGES } from '../make/languages.ts'
import type { Language } from '../make/types.ts'

// Exit code 0 also comes from an exit(0) in the candidate's own code, before the test has checked
// anything. So a test has to make a folder as well, and only its own end does: main running out, or
// an exit written in the test itself. Lines keep their numbers, since compile errors name them.
const RULES: Record<Language, (text: string, folder: string, files: string[]) => string> = {
  // Leaving main destroys what is in it. Exiting from somewhere else doesn't.
  cpp: (text, folder) =>
    inMain(text, /\b(?:int|auto)\s+main\s*\([^)]*\)[^{;]*\{/, ' HotseatEnd hotseat_end;', (rest) =>
      [
        '#include <cstdlib>',
        '#include <sys/stat.h>',
        `struct HotseatEnd { ~HotseatEnd() { ::mkdir(${folder}, 0700); }`,
        `  [[noreturn]] static void exit(int code) { if (code == 0) ::mkdir(${folder}, 0700); std::exit(code); } };`,
        '#line 1',
        rest.replace(/(?<![\w.:>])(?:std::|::)?exit\s*\(/g, 'HotseatEnd::exit('),
      ].join('\n'),
    ),
  python: (text, folder) => {
    const end = `__import__("os").makedirs(${folder}, exist_ok=True)`
    const exits = /(?<![\w.])(?<!def )(?:(?:sys\.)?exit|quit|SystemExit)\(/g
    return `${text.replace(exits, () => `(lambda code=None: (code or ${end}, __import__("sys").exit(code)))(`)}\nif __name__ == "__main__": ${end}\n`
  },
  // An exit doesn't come by beforeExit.
  javascript: (text, folder) => {
    const from = /^\s*(?:import\s*[\w{*'"]|export\s)/m.test(text) ? "import * as hotseat from 'node:fs'" : "const hotseat = require('node:fs')"
    const end = `hotseat.mkdirSync(${folder}, { recursive: true })`
    const rest = text.replace(/\bprocess\.exit\(/g, () => `((code) => { if (!(code ?? process.exitCode)) ${end}; process.exit(code) })(`)
    return `${from}; process.once('beforeExit', () => ${end}); ${rest}`
  },
  // Nothing in main runs after an exit, so what runs at the very end looks for who called it.
  java: (text, folder, files) =>
    inMain(
      text,
      /\bvoid\s+main\s*\([^)]*\)[^{;]*\{/,
      ` Runtime.getRuntime().addShutdownHook(new Thread(() -> { for (var frames : Thread.getAllStackTraces().values()) { boolean exits = false; for (var frame : frames) {` +
        ` if (frame.getClassName().startsWith("java.lang.") && frame.getMethodName().equals("exit")) exits = true;` +
        ` else if (exits) { if (!java.util.List.of(${files.map((name) => JSON.stringify(name)).join(', ')}).contains(frame.getFileName())) return; break; } } }` +
        ` new java.io.File(${folder}).mkdir(); }));`,
    ),
  go: (text, folder) =>
    inMain(text, /\bfunc\s+main\s*\(\s*\)\s*\{/, ` defer hotseat.Mkdir(${folder}, 0o700);`, (rest) => {
      const exits = rest.replace(/\bos\.Exit\(/g, 'hotseatExit(').replace(/^package\s+main\b/m, '$&; import hotseat "os"')
      if (!rest.includes('os.Exit(')) return exits
      return `${exits}\nfunc hotseatExit(code int) { if code == 0 { hotseat.Mkdir(${folder}, 0o700) }; hotseat.Exit(code) }\nvar _ = os.Exit\n`
    }),
  rust: (text, folder) =>
    inMain(
      text,
      /\bfn\s+main\s*\(\s*\)[^{;]*\{/,
      ` struct HotseatEnd; impl Drop for HotseatEnd { fn drop(&mut self) { let _ = std::fs::create_dir(${folder}); } } let _hotseat_end = HotseatEnd;`,
      (rest) =>
        `${rest.replace(/\b(?:std::)?process::exit\(/g, 'crate::hotseat_exit(')}\n` +
        `#[allow(dead_code)] fn hotseat_exit(code: i32) -> ! { if code == 0 { let _ = std::fs::create_dir(${folder}); } std::process::exit(code) }\n`,
    ),
}

function inMain(text: string, main: RegExp, start: string, around = (rest: string) => rest): string {
  return main.test(text) ? around(text.replace(main, (found) => found + start)) : text
}

export function markEnds(tests: Map<string, Buffer>, folder: string): [path: string, content: string | Buffer][] {
  const names = [...tests.keys()].map((path) => path.split('/').at(-1)!)
  return [...tests].map(([path, content]) => {
    const language = (Object.keys(RULES) as Language[]).find((one) => LANGUAGES[one].files.test(path))
    return [path, language ? RULES[language](content.toString(), JSON.stringify(folder), names) : content]
  })
}
