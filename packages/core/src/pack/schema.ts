import { z } from 'zod'

const id = z.string().regex(/^[a-z0-9][a-z0-9_-]*$/, 'use lowercase letters, digits, - and _')
const text = z.string().trim().min(1)

export const PackFile = z.strictObject({
  title: text,
  type: z.enum(['coding', 'technical', 'repo']),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  minutes: z.number().int().min(5).max(180),
  statement: z.enum(['shown', 'spoken']),
  pair: z.boolean(),
  // Multiplies every pause and gap in the interviewer style. 2 means twice as patient.
  pace: z.number().min(0.25).max(5).default(1),
  key_terms: z.array(text).max(100),
  opening: text,
  closing: text,
  stages: z.array(id).min(1),
  // Commands run with bash in the folder that holds the candidate's files. $CXXFLAGS is set.
  // Left out for technical rounds, required for the rest.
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
})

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

export const StyleFile = z.strictObject({
  name: text,
  blurb: text,
  // How this person talks and behaves. Goes into the prompt as is.
  manner: text,
  pause_seconds: z.number().positive(),
  gap_seconds: z.number().positive(),
  // Whether it may talk while the candidate is typing. It never types while they type.
  cuts_in: z.boolean(),
  encourages: z.boolean(),
  // What it does when the candidate says "done" and the hidden tests fail.
  broken_done: z.enum(['tell', 'nudge', 'accept']),
  // How many times it sends the candidate back on one stage before moving on anyway.
  send_backs: z.number().int().min(0).max(5),
})

export type Level = (typeof LEVELS)[number]
export type PackMeta = z.infer<typeof PackFile>
export type Stage = z.infer<typeof StageFile> & { id: string }
export type Case = Stage['cases'][number]
export type Rubric = z.infer<typeof RubricFile>
export type Style = z.infer<typeof StyleFile> & { id: string }

export type Pack = {
  id: string
  dir: string
  // Changes when any file in the pack changes.
  hash: string
  meta: PackMeta
  interviewer: string
  rubric: Rubric
  stages: Stage[]
  // Starter files by path relative to files/, with forward slashes.
  files: Record<string, string>
}

// All that the candidate may see before starting.
export type PackCard = {
  id: string
  title: string
  type: PackMeta['type']
  statement: PackMeta['statement']
  pair: boolean
  difficulty: PackMeta['difficulty']
  minutes: number
}
