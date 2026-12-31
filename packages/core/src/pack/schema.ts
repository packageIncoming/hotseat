import { z } from 'zod'
import type { Language } from '../make/types.ts'

const id = z.string().regex(/^[a-z0-9][a-z0-9_-]*$/, 'use lowercase letters, digits, - and _')
const text = z.string().trim().min(1)

export const PackFile = z.strictObject({
  title: text,
  type: z.enum(['coding', 'technical', 'repo', 'behavioral', 'design']),
  // Behavioral only. It is about what the person built, from their own resume and files.
  projects: z.boolean().optional(),
  // Only with code.json. Each stage is one piece of their code, on the screen from its start.
  walk: z.boolean().optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  minutes: z.number().int().min(5).max(180),
  statement: z.enum(['shown', 'spoken']),
  pair: z.boolean(),
  // With code only. They may type to an AI assistant that sees their files and last run, and nothing else.
  assistant: z.boolean().optional(),
  // Multiplies every pause and gap of the interviewer. 2 means twice as patient.
  pace: z.number().min(0.25).max(5).default(1),
  key_terms: z.array(text).max(100),
  opening: text,
  closing: text,
  stages: z.array(id).min(1),
  // Commands run with bash in the folder that holds the candidate's files. $CXXFLAGS is set.
  // Left out when there is only talking, required for the rest. See hasCode.
  code: z
    .strictObject({
      open: text,
      build: text,
      run: text,
      cxxflags: text.optional(),
    })
    .optional(),
  // Runs in the same folder with tests/ copied in. {case} is replaced by the case name.
  // Exit code 0 is a pass. Anything else, a crash or a timeout is a fail.
  tests: z
    .strictObject({
      build: text,
      run: text.refine((s) => s.includes('{case}'), 'must contain {case}'),
      timeout_seconds: z.number().min(1).max(60).default(10),
    })
    .optional(),
})

// A piece of the person's own code that a stage can put on their screen. Only with code.json.
const Chunk = z.strictObject({
  id,
  path: text,
  first: z.number().int().positive(),
  last: z.number().int().positive(),
  why: text,
  // What explaining it has to have in it.
  covers: text,
  asks: z.array(text),
  // Words from their resume that this code shows something else for.
  mismatch: z.strictObject({ claim: text, shows: text }).optional(),
})

export const StageFile = z.strictObject({
  title: text,
  // Minutes from the start of the session by which this stage should be finished.
  target_minute: z.number().positive(),
  // Spoken word for word when the stage starts.
  say: text,
  // Markdown. Shown on the left once the stage starts, only when the pack's statement is "shown".
  statement: text.optional(),
  // Given only when asked. Keys never given are listed in the report.
  answers: z.array(z.strictObject({ key: id, about: text, answer: text })),
  // Asked word for word when the candidate says the stage is done.
  check: z.strictObject({ ask: text, expect: text }),
  probes: z.array(text),
  // Hidden test cases that start applying at this stage.
  cases: z
    .array(
      z.strictObject({
        name: id,
        // How to say the input out loud, as in "try it with an empty book".
        try: text,
        // Answer keys the candidate must have been told. If one wasn't given, the case is skipped.
        needs: z.array(id).default([]),
        // Last stage where the case still applies, for when a later stage changes the rule.
        until: id.optional(),
      }),
    )
    .default([]),
  chunks: z.array(Chunk).optional(),
})

// The person's own code, as it was when the interview was made.
export const CodeFile = z.strictObject({
  repos: z.array(z.strictObject({ name: text, commit: z.string().nullable() })),
  files: z.record(z.string(), z.string()),
})

// What an interview with an assistant is graded on, next to the areas of its own.
export const ASSISTANT_AREAS = ['prompting', 'reviewing', 'owning', 'catching', 'steering'] as const

export const LEVELS = ['miss', 'thin', 'solid', 'strong'] as const

export const RubricFile = z.strictObject({
  areas: z
    .array(
      z.strictObject({
        id,
        name: text,
        weight: z.number().positive(),
        levels: z.strictObject({ miss: text, thin: text, solid: text, strong: text }),
      }),
    )
    .min(3)
    .max(10),
})

export type Level = (typeof LEVELS)[number]
export type PackMeta = z.infer<typeof PackFile>
export type Stage = z.infer<typeof StageFile> & { id: string }
export type Chunk = z.infer<typeof Chunk>
export type Case = Stage['cases'][number]
export type Rubric = z.infer<typeof RubricFile>

// The other types are only talking.
export const hasCode = (type: PackMeta['type']) => type === 'coding' || type === 'repo'

export type Tree = ReadonlyMap<string, Buffer>

export type Pack = {
  id: string
  // Where it was read from. The copy that a session keeps, and one of LeetCode's, has no folder.
  dir?: string
  // Every file in it, by path. One of LeetCode's has none.
  tree?: Tree
  // Changes when any file in the pack changes.
  hash: string
  meta: PackMeta
  interviewer: string
  rubric: Rubric
  stages: Stage[]
  // Starter files by path relative to files/, with forward slashes.
  files: Record<string, string>
  // Their own code, for a round about their projects. They read it on the screen and can't change it.
  own?: z.infer<typeof CodeFile>
}

// All that the candidate may see before the report. The title comes with the report.
export type PackCard = {
  id: string
  type: PackMeta['type']
  // About the person's own projects.
  projects: boolean
  // Their own code can come up on the screen.
  own: boolean
  // The one it opens on. Null without code.
  language: Language | null
  statement: PackMeta['statement']
  pair: boolean
  assistant: boolean
  difficulty: PackMeta['difficulty']
  minutes: number
}
