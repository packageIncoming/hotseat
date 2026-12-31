import { createHash } from 'node:crypto'
import type { ModelChoice, Models } from './types.ts'

// Replies by what they answered. They are kept until the work they are for is done, so that when it breaks
// off, because the app was closed or the account is empty, starting it again goes on from there.
export type Paid = Record<string, unknown>

// What a crash prints has addresses and names of folders in it that are new every time, and nobody asked something
// else because of them.
const NEW_EVERY_TIME = /0x[\da-f]+|==\d+==|\b[\da-f]{8}-[\da-f]{4}-[\da-f-]{22}\b|\b[\da-f]{40}\b|\b(?:test|run)\.\w{6}\b/gi

// `brokeOff` tells whether it ended for want of a reply.
export function keepPaid(models: Models, choice: ModelChoice, paid: Paid, save: (paid: Paid) => void): { models: Models; brokeOff(): boolean } {
  let broken = false
  return {
    brokeOff: () => broken,
    models: {
      ...models,
      async json(role, prompt, schema, signal) {
        const { documents = [], ...words } = prompt
        const asked = createHash('sha256').update(JSON.stringify([choice[role], words]).replace(NEW_EVERY_TIME, ''))
        for (const { title, pdf } of documents) asked.update(title).update(pdf)
        const id = asked.digest('hex')
        if (!Object.hasOwn(paid, id)) {
          broken = true
          paid[id] = await models.json(role, prompt, schema, signal)
          broken = false
          save(paid)
        }
        return schema.parse(paid[id])
      },
    },
  }
}
