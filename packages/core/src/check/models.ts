import type { ZodType } from 'zod'
import { Notes } from '../leetcode/prepare.ts'
import { FilesReply, Findings } from '../make/make.ts'
import { Picked } from '../make/own-code.ts'
import { Written } from '../make/projects.ts'
import { createModels } from '../models/anthropic.ts'
import type { ModelChoice, Prompt, Role } from '../models/types.ts'
import { dayShape } from '../onsite/read.ts'
import { patternShape } from '../progress/read.ts'
import { foundShape } from '../rematch/judge.ts'
import { targetShape } from '../rematch/pick.ts'
import { replyShape } from '../report/grade.ts'
import { NoteList, NoteListOnCode, NoteListWithLater, withSketch } from '../session/notes.ts'
import { LineEdit } from '../session/placing.ts'

type Form = { shape: ZodType; pdf?: true; picture?: true }

// As long as they get: the most areas a rubric can have, and a day of five long reports.
const numbered = (letter: string, many: number) => Array.from({ length: many }, (_, i) => `${letter}${i + 1}`)
const MARKS = numbered('A', 40)
const DAY = numbered('', 5).flatMap((round) => MARKS.map((mark) => `${round}.${mark}`))
const NAMES = ['Empty input', 'Says "done" too early', 'Integer overflow']

// Every form that a model has to fill in somewhere in the app.
const FORMS: Partial<Record<Role, Form[]>> = {
  background: [
    { shape: NoteList },
    { shape: withSketch(NoteListWithLater), picture: true },
    { shape: NoteListOnCode },
    { shape: LineEdit },
    { shape: targetShape(NAMES) },
    { shape: Notes },
  ],
  grader: [{ shape: replyShape(numbered('area_', 10), true) }, { shape: foundShape(3) }, { shape: patternShape(MARKS, NAMES) }, { shape: dayShape(DAY) }],
  writer: [{ shape: FilesReply }, { shape: Findings }, { shape: Picked }, { shape: Written, pdf: true }],
}

const SYSTEM = 'You are part of a test that shows whether a program and a model can work together. What you write is thrown away.'
const FILL_IN = 'Send as little as fits: an empty list wherever a list can be empty, null wherever null is allowed, and one word for every other text.'

// The smallest there is: one white dot.
const PICTURE = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AwAI/AL+p5qgoAAAAABJRU5ErkJggg=='

// Asks the model of one role for all that it is ever asked for, with next to nothing to read. Returns what
// had to go in another way than it was meant to, or null.
export async function tryRole(apiKey: string, model: string, role: Role, signal: AbortSignal): Promise<string | null> {
  const detours: string[] = []
  const choice: ModelChoice = { background: model, speaker: model, grader: model, writer: model, assistant: model }
  const models = createModels(apiKey, choice, (why) => detours.push(why))
  const ask = (content: string, more: Partial<Prompt['messages'][number]> = {}): Prompt => ({ system: SYSTEM, messages: [{ role: 'user', content, ...more }], effort: 'low' })

  const forms = FORMS[role]
  if (forms) {
    await Promise.all(
      forms.map(({ shape, pdf, picture }) =>
        models.json(role, { ...ask(FILL_IN, picture && { picture: PICTURE }), documents: pdf && [{ title: 'resume.pdf', pdf: onePage() }] }, shape, signal),
      ),
    )
  } else {
    let said = ''
    for await (const words of models.stream(role, ask('Say hello, in one word.'), signal)) said += words
    if (!said.trim() && !signal.aborted) throw new Error(`${model} answered with nothing. Try again in a minute, or pick another model in Settings.`)
  }
  return detours.length > 0 ? detours.join(' ') : null
}

function onePage(): Uint8Array {
  const words = 'BT /F1 18 Tf 40 100 Td (Built a clock.) Tj ET'
  const parts = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${words.length} >>\nstream\n${words}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let text = '%PDF-1.4\n'
  const places = parts.map((part, i) => {
    const at = text.length
    text += `${i + 1} 0 obj\n${part}\nendobj\n`
    return `${String(at).padStart(10, '0')} 00000 n \n`
  })
  const count = parts.length + 1
  return Buffer.from(`${text}xref\n0 ${count}\n0000000000 65535 f \n${places.join('')}trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${text.length}\n%%EOF\n`)
}
