import type { Lines } from '../repo/types.ts'
import type { RunResult, TestResult } from '../run/types.ts'

export type Who = 'you' | 'interviewer'

// One entry per line of a file. The grader gives no credit for the interviewer's lines.
// Lines that came with the pack count as the interviewer's.
export type Authors = Who[]

export type Clock = {
  now(): number
  after(ms: number, fn: () => void): () => void
}

// The whole session is this list, saved as it grows. The transcript, the timeline, the code
// history and the report are all read from it. `at` is milliseconds since the start.
export type SessionEvent = { at: number } & (
  | { type: 'started'; packId: string; packHash: string; personaId: string; date: string }
  // An interviewer's line is added when it ends, with `at` set to when it began, so the list is
  // not strictly in time order. When cutShort is true, `text` is the part that was likely heard.
  // waitedMs is on replies only: from the end of the candidate's words to the first sound. `waits`
  // counts from the same moment, to tell which part was slow: the model being asked (the last time,
  // if a try failed), its first word, and the first sound being ready to play.
  | {
      type: 'said'
      id: string
      who: Who
      text: string
      unprompted: boolean
      cutShort: boolean
      waitedMs?: number
      waits?: { asked: number; worded: number; voiced: number }
    }
  | { type: 'stage_started'; stageId: string }
  | { type: 'stage_done'; stageId: string; moved: 'passed' | 'broken' | 'untested' }
  | { type: 'sent_back'; stageId: string; how: 'tell' | 'nudge'; caseName: string }
  | { type: 'code'; id: string; path: string; text: string; authors: Authors }
  // Lines of their own code that the interviewer put on their screen.
  | { type: 'shown'; id: string; path: string; first: number; last: number; text: string }
  | { type: 'run'; result: RunResult }
  | { type: 'tests'; stageId: string; result: TestResult }
  | { type: 'told'; key: string }
  | { type: 'notes'; notes: Note[] }
  | { type: 'problem'; message: string }
  | { type: 'ended'; why: 'finished' | 'time' | 'stopped' }
)

// Private to the interviewer. Never shown to the candidate or the grader.
export type Note = {
  id: string
  kind: 'bug' | 'question' | 'strength'
  where: string
  what: string
  ask: string
  // Later is one that the half that talks doesn't get yet. Only used when the interviewer is after something.
  status: 'open' | 'later' | 'raised' | 'gone'
  // Where in their own code, when it is about that and the model has read it.
  lines?: Lines | null
}

// A change made in the editor. Lines and columns start at 1, as in Monaco.
export type Edit = {
  path: string
  who: Who
  startLine: number
  startColumn: number
  endLine: number
  endColumn: number
  text: string
}

// Code the interviewer wants typed. The screen types it and reports each change as an Edit.
export type Typing = {
  id: string
  path: string
  startLine: number
  startColumn: number
  endLine: number
  endColumn: number
  text: string
}

// What the screen is told.
export type SessionUpdate =
  | { type: 'started'; startedAt: number; minutes: number; files: Record<string, string>; open: string | null; own: Record<string, string> | null }
  // The interviewer talks about these lines of their own code now.
  | ({ type: 'shown' } & Lines)
  // One for each stage as it starts. What a stage is called comes with the report.
  | { type: 'statement'; markdown: string }
  | { type: 'hearing'; text: string }
  // Can come again with the same id and shorter text, when the interviewer was cut off.
  | { type: 'said'; id: string; who: Who; text: string; at: number }
  | { type: 'state'; state: 'listening' | 'thinking' | 'speaking' }
  | { type: 'audio'; utteranceId: string; pcm: Uint8Array }
  | { type: 'audio_end'; utteranceId: string }
  | { type: 'audio_stop' }
  | { type: 'typing'; typing: Typing }
  | { type: 'typing_stop' }
  | { type: 'run_started' }
  | { type: 'run_output'; chunk: string }
  | { type: 'run_done'; result: RunResult }
  | { type: 'problem'; message: string; fatal: boolean }
  | { type: 'ended'; why: 'finished' | 'time' | 'stopped' }

// What the screen can do.
export type SessionControls = {
  start(): Promise<void>
  hear(pcm: Uint8Array): void
  edit(edit: Edit): void
  addFile(path: string): void
  run(): void
  stopRun(): void
  // Playback of an utterance finished on the speakers.
  played(utteranceId: string): void
  // The interviewer's typing finished or was given up.
  typed(typingId: string): void
  end(): void
}
