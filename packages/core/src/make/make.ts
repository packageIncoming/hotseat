import { setTimeout as wait } from 'node:timers/promises'
import { parse } from 'yaml'
import { z } from 'zod'
import { type Models, PassingError, type Prompt } from '../models/types.ts'
import type { Shell } from '../run/types.ts'
import { check } from './check.ts'
import { allowed, inDraftFolder, writeDraft, type Draft } from './draft.ts'
import { toolchains } from './languages.ts'
import { doubted, failed, goOn, parts, READER, readAll, readGuide, writerSystem } from './prompt.ts'
import type { Made, MakingStep, PackRequest } from './types.ts'

// One pack takes three or four replies when nothing goes wrong. The rest are for corrections.
const MOST_REPLIES = 12
// About ten minutes without a connection.
const MOST_WAITS = 20

// `next` comes last because a list whose items end in long text tends to stop after the first one.
const Reply = z.object({
  files: z.array(z.object({ path: z.string(), content: z.string().nullable(), next: z.string().nullable() })),
})
const Findings = z.object({ findings: z.array(z.object({ finding: z.string(), file: z.string() })) })

export type MakeOptions = {
  request: PackRequest
  models: Models
  shell: Shell
  packsDir: string
  onStep: (step: MakingStep) => void
  signal: AbortSignal
}

export async function makePack(options: MakeOptions): Promise<Made> {
  const { request, shell, packsDir, onStep, signal } = options
  let rough = false
  const made = await inDraftFolder(packsDir, signal, async (dir) => {
    const writer = createWriter(options, writerSystem(await readGuide()), dir)
    const toolchain = request.language ? (await toolchains(shell)).get(request.language) : undefined
    for (const { step, ask } of parts(request, toolchain)) {
      onStep(step)
      await writer.send(ask)
    }
    await writer.correct()
    rough = !(await writer.polish())
    return writer.title()
  })
  return made.ok && rough ? { ...made, rough } : made
}

// One conversation with the model that writes a pack, and the files it has sent so far.
export function createWriter({ request, models, shell, onStep, signal }: MakeOptions, system: string, dir: string) {
  const draft: Draft = new Map()
  const messages: Prompt['messages'] = []
  const refused: string[] = []
  // Only the commands that make and remove the build folder have no folder of their own to run in.
  // Those still have to work after a stop.
  const stoppable: Shell = { exec: (command, how) => shell.exec(command, how?.cwd ? { ...how, signal } : how) }

  async function send(text: string): Promise<void> {
    if (messages.length / 2 >= MOST_REPLIES) {
      throw new Error(`It still had mistakes after ${MOST_REPLIES} rounds, so it was thrown away. Nothing was added. Try again, or ask for something smaller.`)
    }
    messages.push({ role: 'user', content: text })
    const { files } = await steady(() => models.json('writer', { system, messages: [...messages] }, Reply, signal))
    signal.throwIfAborted()
    messages.push({ role: 'assistant', content: JSON.stringify({ files }) })
    for (const { path, content } of files) {
      if (!allowed(path)) refused.push(`"${path}" is not a path that a pack can have, so that file was left out.`)
      else if (content === null) draft.delete(path)
      else draft.set(path, content)
    }
    const next = files.at(-1)?.next
    if (next) await send(goOn(next))
  }

  // Many minutes of paid work are behind every call but the first, so trouble that passes is waited out.
  async function steady<T>(call: () => Promise<T>): Promise<T> {
    for (let waits = 1; ; waits++) {
      try {
        return await call()
      } catch (error) {
        // A reply that broke off has had its second try by now, and each one is charged.
        if (messages.length === 1 || !(error instanceof PassingError) || error.begun || waits > MOST_WAITS) throw error
        await wait(20_000, undefined, { signal })
      }
    }
  }

  // Checks what is there and sends problems back until there are none.
  async function correct(): Promise<void> {
    for (;;) {
      onStep('testing')
      const problems = [...refused.splice(0), ...(await check(draft, dir, request, stoppable))]
      signal.throwIfAborted()
      if (problems.length === 0) return
      onStep('fixing')
      await send(failed(problems))
    }
  }

  // By now everything passes. When the last reading can't be finished, that version stays, since half
  // an hour and the money for it would be gone. False means that this is what happened.
  async function polish(): Promise<boolean> {
    const passed = [...draft]
    try {
      await readCold()
      return true
    } catch (error) {
      if (signal.aborted) throw error
      draft.clear()
      for (const [path, content] of passed) draft.set(path, content)
      await writeDraft(draft, dir)
      return false
    }
  }

  // The model reads the pack in a new conversation, where it knows nothing but what the files say.
  async function readCold(): Promise<void> {
    onStep('reading')
    const prompt: Prompt = { system: READER, messages: [{ role: 'user', content: readAll(draft, request) }] }
    const { findings } = await steady(() => models.json('writer', prompt, Findings, signal))
    signal.throwIfAborted()
    if (findings.length === 0) return
    onStep('fixing')
    await send(doubted(findings.map(({ file, finding }) => `${file}: ${finding}`)))
    await correct()
  }

  const title = () => (parse(draft.get('pack.yaml')!) as { title: string }).title

  return { send, correct, polish, title }
}
