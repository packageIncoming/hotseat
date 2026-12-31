// Windows and macOS see Direct.md and direct.md as one file.
export const plain = (words: string) => words.normalize('NFC').toLowerCase()

// The name of the file for someone with this name, without .md. Their chair comes from it too.
export const idFrom = (name: string) => plain(name).replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').slice(0, 60).replace(/^-|-$/g, '') || 'interviewer'
