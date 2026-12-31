// The part of somebody's code that an interview may use, as it was when it was read.
export type Repo = {
  name: string
  // The commit it was read at. Null without git.
  commit: string | null
  // By path from the top of the repo, with forward slashes.
  files: Record<string, string>
  // Left out because there may be a secret in them.
  secrets: string[]
  // Left out because nobody could read all of them.
  tooLong: string[]
  // Who changed each file most often, by path.
  by: Record<string, string>
}

export type Lines = { path: string; first: number; last: number }
