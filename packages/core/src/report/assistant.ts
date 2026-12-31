import { asDiff } from '../session/assistant-prompts.ts'
import type { SessionEvent } from '../session/types.ts'

export const WITH_ASSISTANT = `

They had an AI assistant
- It sat in the editor, they typed to it, and using it was allowed. How much they used it counts neither for nor against them, in any area. How they used it does. Someone who never used it has shown nothing in the areas about using it, and the levels say where that lands.
- It saw their files and what their last run printed. It did not see the problem or hear anything that was said. So a rule it got wrong because they never passed it on is their miss, and one they passed on is to their credit.
- Lines marked A came from the assistant, and the candidate let them in. They are not the candidate's code. In an area about how the candidate writes code, uses the language or solves the problem, only C lines and what they said count, and when there are few of them, say that there was little of their own to judge. An area about whether the program works is about all of it, whoever wrote it.
- The candidate answers for every A line they kept. A bug on one is listed like any other, and you say that the assistant wrote it and the candidate took it. It is "caught" only if they found it with no help.
- Reading what came back shows in the time between an answer and taking it, in what they said or asked about it, in what they changed or turned down, and in what they ran after. Taking a long change within a few seconds, without a word, is not reading it.
- Understanding a line shows only in what they say about it. That the assistant wrote it is not an answer.
- Two more kinds of entries have an id and can be quoted: what they typed to the assistant, like q1, and a change they took, like p1, as it went in. That is where to quote A lines from, and never as something the candidate wrote. What the assistant said, and changes they turned down, can't be quoted.
- The interviewer asking about the assistant's code is part of the round, not help.`

// Null when it isn't about the assistant.
export function assistantEntry(event: SessionEvent): string | null {
  if (event.type === 'asked') return `[${event.id}] Candidate typed to the assistant: ${event.text}`
  if (event.type === 'assistant') {
    const changes = event.changes.map((change) => `Change ${change.id} offered to ${change.path}, line ${change.line}${change.fits ? '' : ', which could not be placed'}:\n${asDiff(change)}`)
    return [`The assistant answered ${event.to}: ${event.text || 'nothing'}`, ...changes].join('\n')
  }
  if (event.type !== 'decided') return null
  if (event.how === 'rejected') return `The candidate turned down change ${event.id}`
  return `[${event.id}] The candidate took change ${event.id} ${event.how === 'accepted' ? 'as it was' : 'after changing it'}. What went into ${event.path}:\n${event.text || '(only lines taken out)'}`
}

// Counted here, so that the report says whose code it is even when the grader doesn't.
export function whoWrote(events: SessionEvent[]): string {
  const last = new Map(events.filter((e) => e.type === 'code').map((e) => [e.path, e]))
  const count = (who: string) => [...last.values()].reduce((sum, { text, authors }) => sum + text.split('\n').filter((line, i) => line.trim() && authors[i] === who).length, 0)
  const [yours, its] = [count('you'), count('assistant')]
  const lines = (n: number) => (n === 1 ? '1 line' : `${n} lines`)
  if (!its) return `The code you ended with has ${lines(yours)} by you and none by the assistant.`
  return `The code you ended with has ${lines(yours)} by you and ${its} by the assistant. The assistant's don't count as your code, but you answer for them.`
}
