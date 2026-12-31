import type { Lines } from '../repo/types.ts'
import type { RunResult, TestResult } from '../run/types.ts'
import type { BoardChange, Drawing } from './board.ts'
import type { Spoken } from './spoken.ts'

export type Who = 'you' | 'interviewer'

// The assistant is the one in the editor that they type to, in packs that allow it.
export type Author = Who | 'assistant'

// One entry per line of a file. The grader only gives credit for the candidate's own lines.
// Lines that came with the pack count as the interviewer's.
export type Authors = Author[]

// One piece of code that the assistant wants to change. They take it or leave it by itself.
export type Change = {
  id: string
  path: string
  // The first line it replaces, or the line it goes in front of when `was` is empty.
  line: number
  was: string[]
  now: string[]
  // False when the lines it wanted to replace aren't in the file.
  fits: boolean
}

export type Decision = 'accepted' | 'edited' | 'rejected'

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
  // spoken is on the candidate's lines only, whose `at` is when they had finished.
  | {
      type: 'said'
      id: string
      who: Who
      text: string
      unprompted: boolean
      cutShort: boolean
      waitedMs?: number
      waits?: { asked: number; worded: number; voiced: number }
      spoken?: Spoken
    }
  | { type: 'stage_started'; stageId: string }
  | { type: 'stage_done'; stageId: string; moved: 'passed' | 'broken' | 'untested' | 'skipped' }
  | { type: 'sent_back'; stageId: string; how: 'tell' | 'nudge'; caseName: string }
  | { type: 'code'; id: string; path: string; text: string; authors: Authors }
  // Lines of their own code that the interviewer put on their screen.
  | { type: 'shown'; id: string; path: string; first: number; last: number; text: string }
  // What is different on the whiteboard since the last one. boardsIn puts them together.
  | ({ type: 'board'; id: string } & BoardChange)
  // What a model that saw the picture made of the drawing by hand.
  | { type: 'sketch'; text: string }
  | { type: 'run'; result: RunResult }
  | { type: 'tests'; stageId: string; result: TestResult }
  | { type: 'told'; key: string }
  | { type: 'notes'; notes: Note[] }
  // What they typed to the assistant.
  | { type: 'asked'; id: string; text: string }
  // All that it answered, with [p1] where the change p1 was.
  | { type: 'assistant'; to: string; text: string; changes: Change[] }
  // `text` is what went into the file, with what they changed about it first.
  | { type: 'decided'; id: string; how: Decision; path: string; text: string }
  | { type: 'problem'; message: string }
  | { type: 'ended'; why: 'finished' | 'time' | 'stopped' }
)

// What was still to be heard when the interview ended, with `from` in milliseconds since the start. `lost`
// when nothing of it is known. `said` is the event that has the part that is known.
export type Unheard = { pcm: Uint8Array; from: number; lost: boolean; said: string | null }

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
  who: Author
  startLine: number
  startColumn: number
  endLine: number
  endColumn: number
  text: string
  // For undo and redo, which bring lines back: who wrote each of the lines in the text.
  authors?: Authors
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
  | { type: 'started'; minutes: number; files: Record<string, string>; open: string | null; own: Record<string, string> | null }
  // The interviewer talks about these lines of their own code now.
  | ({ type: 'shown' } & Lines)
  // One for each stage as it starts. What a stage is called comes with the report.
  | { type: 'statement'; markdown: string }
  | { type: 'hearing'; text: string }
  // Can come again with the same id and shorter text, or none, when the interviewer was cut off.
  | { type: 'said'; id: string; who: Who; text: string; at: number }
  | { type: 'state'; state: 'listening' | 'thinking' | 'speaking' }
  | { type: 'audio'; utteranceId: string; pcm: Uint8Array }
  | { type: 'audio_end'; utteranceId: string }
  | { type: 'audio_stop' }
  | { type: 'typing'; typing: Typing }
  | { type: 'typing_stop' }
  | { type: 'asked'; id: string; text: string }
  // One after the other. A change comes when all of it is there.
  | { type: 'assistant'; to: string; part: string | Change }
  // `code` is the lines of code in it that are in no file yet. Pasted in, they are still the assistant's.
  | { type: 'assistant_done'; to: string; problem: string | null; code: string[] }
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
  // The whole whiteboard, after every change, and now and then while something is being drawn.
  draw(drawing: Drawing): void
  run(): void
  stopRun(): void
  // Playback of an utterance finished on the speakers.
  played(utteranceId: string): void
  // The interviewer's typing is over. It gets nothing in when the candidate changed the lines it was
  // meant for, and only a part when they did that while it was typing.
  typed(typing: { id: string; got: 'all' | 'part' | 'nothing' }): void
  // Sends the assistant what they typed. One at a time, and it does nothing in a pack without one.
  ask(text: string): void
  stopAssistant(): void
  // They are typing to the assistant.
  drafting(): void
  // The screen has already changed the file, and reported that with `edit`.
  decide(about: { id: string; how: Decision; text: string }): void
  // Waits a moment for their last words, and for the interviewer to finish a line it is typing.
  end(): void
  // Ends it too, when there is no window anymore to finish anything.
  leave(): void
}
