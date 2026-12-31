// Monaco ships these without types.
declare module 'monaco-editor/languages/definitions/*' {
  export const language: { tokenizer: { root: unknown[] } }
}
