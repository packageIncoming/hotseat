import { language as cpp } from 'monaco-editor/languages/definitions/cpp/cpp'
import { language as csharp } from 'monaco-editor/languages/definitions/csharp/csharp'
import { language as go } from 'monaco-editor/languages/definitions/go/go'
import { language as java } from 'monaco-editor/languages/definitions/java/java'
import { language as python } from 'monaco-editor/languages/definitions/python/python'
import { language as rust } from 'monaco-editor/languages/definitions/rust/rust'
import { language as typescript } from 'monaco-editor/languages/definitions/typescript/typescript'

// Monaco leaves the names of functions and types in the plain text color, and themes have a color
// for each. Goes by how they are written: a name before a bracket, and a capital or _t for a type.
const NAMES = [
  [/[a-zA-Z_]\w*(?=\s*\()/, { cases: { '@keywords': 'keyword', '@default': 'function' } }],
  [/[A-Z]\w*[a-z]\w*|[a-z]\w*_t\b/, { cases: { '@keywords': 'keyword', '@default': 'type' } }],
]

export function colorNames() {
  // JavaScript has the same rules as TypeScript, and they are one object.
  for (const { tokenizer } of [cpp, csharp, go, java, python, rust, typescript]) tokenizer.root.unshift(...NAMES)
}
