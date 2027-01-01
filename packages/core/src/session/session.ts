import type { ZodType } from 'zod'
import type { Models, Prompt } from '../models/types.ts'
import { hasCode, type Pack, type Stage } from '../pack/schema.ts'
import type { Persona } from '../persona/persona.ts'
import type { Target } from '../rematch/types.ts'
import { activeCases } from '../run/runner.ts'
import type { Files, Runner, RunResult, TestResult } from '../run/types.ts'
import type { Ears, LateLine, Mouth } from '../speech/types.ts'
import { Assistant } from './assistant.ts'
import { usablePath } from './changes.ts'
import { type Board, changeOf, changesIn, describeBoard, type Drawing, strokesOf, throughNameless } from './board.ts'
import { applyEdit, type CodeFile, textOf, toFile } from './code.ts'
import type { SeenBoard } from './design.ts'
import { type Kind, readReply } from './directive.ts'
import { mayInterject, mayType, TYPING_MS } from './gate.ts'
import { codeAt, isThere, lookUp } from '../repo/lines.ts'
import type { Lines } from '../repo/types.ts'
import { backedByCode, type Found, mergeNotes, NoteList, NoteListOnCode, NoteListWithLater, withSketch } from './notes.ts'
import { LineEdit, placeEdit } from './placing.ts'
import * as prompts from './prompts.ts'
import { hearMore, type Spoken } from './spoken.ts'
import { steady, within } from './stream.ts'
import type { Clock, Decision, Edit, Note, SessionControls, SessionEvent, SessionUpdate, Typing, Unheard } from './types.ts'
import { messageOf, MS_PER_CHARACTER, type Outcome, Utterance } from './utterance.ts'

const TICK_MS = 250
const HOLD_MS = 100
// A crash takes no more than this with it.
const SAVE_MS = 2_000
// Characters of a file. One of 40,000 is saved that often, and one ten times as long every 20 seconds.
const SAVED_PER_MS = 20
// Of sound that nobody could hear yet. That can be many megabytes.
const KEEP_SOUND_MS = 10_000
// Until something else happens, or for this long, what is saved goes on the same entry of the record.
const ENTRY_MS = 30_000
// Speech recognition went quiet in the middle of an utterance and never finished it. It finishes
// real words within 1.5 s of silence, so what is left is a noise it took for a word, or words that a
// steady sound such as a fan keeps it from finishing.
const LOST_WORDS_MS = 2_000
const UNFINISHED_WORDS_MS = 3_000
// Only said to show that they are listening, so the interviewer talks on.
const LISTENING = /^((yeah|yes|yep|yup|ok|okay|right|sure|cool|nice|great|good|true|exactly|alright|got|it|gotcha|oh|ah|a?ha|u[hm]+|h?mm+|mhm|huh|makes|sense|i|see)([\s,.!-]+|$))+$/i
// One word is enough to stop it.
const STOPS = /^\W*(wait|stop|hold|hang|pause|sorry|excuse)\b/i
const ASKS_TO_WAIT = /\b(wait|stop|pause|hold on|hang on|(one|a|just a) (sec|second|minute|moment))\b(?!.*\?)/i
const WAITS_MS = 15_000
// How long talk that never stops, such as a television, keeps it from saying hello, from saying or
// deciding anything else, and from that when it was in the way not long ago. In a conversation it can
// also be a long answer.
const KEPT_OUT_MS = { hello: 3_000, inCode: 30_000, inTalk: 60_000, again: 8_000 }
const NOT_LONG_AGO_MS = 180_000
const LAST_WORDS_MS = 700
const LONGEST_LAST_WORDS_MS = 3_000
// This much typing after a question means they went back to work instead of answering.
const BACK_TO_WORK_MS = 15_000
// A question left hanging this long no longer keeps the interviewer quiet.
const STALE_QUESTION_MS = 90_000
// People stop in the middle of an answer all the time, longest while they think at a whiteboard. What
// sounds like the end only counts as that after this much silence.
const ROOM_MS: Record<Pack['meta']['type'], number> = { coding: 2_500, repo: 2_500, technical: 2_800, behavioral: 3_500, design: 4_500 }
// It gets longer for someone whose own pauses are longer, up to this much.
const MORE_ROOM_MS = 2_500
// A longer one is somebody thinking, which says nothing about how they talk.
const LONGEST_PAUSE_MS = 8_000
const PAUSES_KEPT = 8
// Whoever goes on this soon after it started wasn't finished. Later, they have something against what it says.
const CAME_IN_MS = 3_000
// A yes, a number, "I don't know". Longer than this it can always go on.
const SMALL_ANSWER_WORDS = 8
// Not a word after a question. Then it checks on them, twice, before it lets the question go.
const NO_WORD_MS = 20_000
// On top of that where it would leave the topic for good.
const ROOM_AT_THE_END_MS = 1_000
// After its own last words, or the next question lands on their "yeah".
const BREATH_MS = 1_500
// No end of anything: a sentence that hangs, a noise, or something they ask themselves.
const HANGS = /(^|[\s,])(u[hm]+|h+m+|er+m*|so|and|but|or|because|like|then|the|an?|to|is|it|that|with|for|of)[.,…]*$|[?,…]$/i
// In a behavioral round. A story should be over by then, or by half of the time for its stage. Someone
// who cuts in doesn't wait for it.
const LONG_STORY_MS = 240_000
const SHORT_STORY_MS = 120_000
const LONG_FOR_IMPATIENT_MS = 90_000
// How often someone who goes on talking is gone over, so that there is something to ask when they stop.
const LONG_TALK_LOOK_MS: Partial<Record<Pack['meta']['type'], number>> = { behavioral: 45_000, design: 90_000 }
// Twice as long the second time, or a slow connection would never get an answer through.
const MODEL_STALL_MS = 10_000
const LOOK_LIMIT_MS = 120_000
// Doubles each time up to the longest, because one that comes to nothing can be charged all the same.
const LOOK_RETRY_MS = 15_000
const LONGEST_LOOK_RETRY_MS = 120_000
const WRITE_LIMIT_MS = 60_000
const WRITE_TRIES = 3
const LOOK_UPS_IN_A_ROW = 2
// Characters of their code. All of it stays in every request to the half that reads.
const MOST_LOOKED_UP = 1_000_000
// Lines around a piece of their code that come with it, to make sense of it.
const AROUND = 15
const TYPING_LIMIT_MS = 120_000
const REPEAT_PROBLEM_MS = 60_000
// Characters of code that a request gets at most. Only what somebody pastes in is longer than that. What goes
// along once stays cached, the rest is paid for each time.
const MOST_CODE = { once: 600_000, toTalk: 50_000, toRead: 100_000, toWrite: 200_000 }
// Things said, by either of them, that say which part of it matters now.
const LATELY = 10

const TIME_LINE = "We're at time, so let's stop there. Thank you. Your report will be ready in a minute."
const NO_ROOM_LINE = "There isn't enough time left for another part, so let's stop there. Thank you. Your report will be ready in a minute."
const EARLY_LINE = "We're done a little early."
// Not enough for anything new.
const LAST_MINUTE_MS = 60_000
// This much time left at the end is worth a word.
const EARLY_MS = 180_000
// Between two stages with code, where there is more to do, and everywhere else.
const EXTRA = { inCode: 1, else: 3 }

const NOT_TYPED = '(You did not get to type the code you meant to.)'

type Parts = {
  pack: Pack
  persona: Persona
  runner: Runner | null
  ears: Ears
  mouth: Mouth
  models: Models
  // Weak points to go after, without letting on.
  targets?: Target[]
  clock?: Clock
  onUpdate(update: SessionUpdate): void
  onEvent(event: SessionEvent): void
  // To be kept until somebody has listened to it. Null when all of it was heard after all.
  onUnheard(sound: Unheard | null): void
}

// Things the app has decided to do next, in order.
type Step =
  // A rest is what they missed of something, because of a sound that came to nothing.
  | { kind: 'line'; text: string; from: 'opening' | 'stage' | 'check' | 'goodbye' | 'rest' }
  | { kind: 'stage'; index: number }
  | { kind: 'send_back'; how: 'tell' | 'nudge'; built: boolean; tryIt: string; detail: string }
  | { kind: 'end'; why: 'finished' | 'time' | 'stopped' }

// `again` is set on the one further question that an answer to the stage's last question may get.
type Question = { text: string; askedAt: number; typedMs: number; endsStage: boolean; again: boolean }

// From "I'm done" until the stage is settled.
type Check = { answered: boolean; tests: TestResult | 'none' | null; version: number; rerun: boolean; skipped: false | 'unfinished' | 'finished' }

type Writing = {
  abort: AbortController
  promised: string
  tries: number
  // Checked, and waiting for a moment when they aren't typing.
  ready: { typing: Typing; basedOn: string } | null
  // On its way into the editor.
  typing: Typing | null
  since: number
  // The file as it was before that.
  before: Pick<CodeFile, 'lines' | 'authors'> | null
}

type Answer =
  | { kind: Kind; words: boolean; line: string; told: string[]; note: string | null; now: boolean; asked: boolean }
  | { kind: 'failed'; words: false; reason: string }

const ASKS_FOR_A_NAME = /\b(names?|named|call(ed)?|which (box|one|store|service|queue)|what('s| is) (that|this|the)\b.*\b(box|one|store|service|queue))\b/i
const SILENT: Answer = { kind: 'silent', words: false, line: 'silent', told: [], note: null, now: false, asked: false }

// The computer can set its clock in the middle, when it checks the time online. This one can't be set, or an
// hour ahead would end the interview and an hour back would keep it from saving and speaking up.
function systemClock(): Clock {
  const began = Date.now() - performance.now()
  return {
    now: () => began + performance.now(),
    after(ms, fn) {
      const timer = setTimeout(fn, ms)
      return () => clearTimeout(timer)
    },
  }
}

export const createSession = (parts: Parts): SessionControls => new Session(parts)

class Session implements SessionControls {
  #pack: Pack
  #persona: Persona
  #runner: Runner | null
  #ears: Ears
  #mouth: Mouth
  #models: Models
  #clock: Clock
  #onUpdate: (update: SessionUpdate) => void
  #onEvent: (event: SessionEvent) => void
  #onUnheard: (sound: Unheard | null) => void

  #startedAt = 0
  #ended = false
  #stopTick = () => {}
  #ids = { said: 0, code: 0, board: 0, note: 0, typing: 0, shown: 0 }
  #state: 'listening' | 'thinking' | 'speaking' = 'listening'
  #problems = new Map<string, number>()

  // The conversation
  #deaf = false
  #hasUnheard = false
  #keptAt = 0
  #partial = ''
  #spoken: Spoken = []
  #lastHeardAt = 0
  // When their newest word came in, which is well before speech recognition calls it finished.
  #lastWordAt = 0
  #lastTypedAt = -Infinity
  #lastSpokeAt = 0
  // What they said that nobody has dealt with yet.
  #waiting: string[] = []
  // What they said since the interviewer last spoke that got nothing back.
  #unanswered: string[] = []
  #lately: string[] = []
  // How often the model has been asked whether the silence after it means that they are finished.
  #wondered = 0
  // It asked something, and nothing they said since was an answer. Nothing new starts on top of that.
  #owed = false
  #checkedOnThem = 0
  // How long they stopped in the middle of an answer, the latest last.
  #pauses: number[] = []
  // The one they have just ended.
  #pause: number | null = null
  #question: Question | null = null
  // There is never more than one.
  #utterance: Utterance | null = null
  // The start of the sentence they are in, when it was dealt with before it was finished.
  #taken = ''
  // Until when it holds back the rest of its line, because they asked it to.
  #waitsUntil = 0
  // Since when there is something to say or to decide, and when it last had to talk over somebody for that.
  #pendingSince: number | null = null
  #talkedOverAt = -Infinity
  // Whether its own voice came back through the speakers before.
  #hearsItself = false
  // What they talked over before it was all out, until they have been heard out.
  #brokenOff: string | null = null
  // The last two that made a sound.
  #aloud: Utterance[] = []
  #speakerSystem: string
  #speakerHistory: Prompt['messages'] = []

  // Where the interview is
  #steps: Step[] = []
  #stageIndex = 0
  #stageOpen = false
  #stageDueAt = 0
  #overdue: 'no' | 'yes' | 'said' = 'no'
  #check: Check | null = null
  #checkAnswered = false
  #sentBack = 0
  // Questions asked in the time that was left once they were through with the stage.
  #extra = 0
  // The code as it was then.
  #sentBackAt = -1
  #closing = false
  #told = new Set<string>()
  // Broken stages it accepted without a word.
  #letGo: { stage: string; failures: string[] }[] = []

  // The code
  #files = new Map<string, CodeFile>()
  #given = new Map<string, string>()
  // Their own code: what is on the screen, and what the half that thinks has read of it.
  #onScreen: Lines | null = null
  #readLines: Lines[] = []
  #lookedUp = 0
  #saved = new Map<string, { text: string; at: number }>()
  #savedAt = 0
  #version = 0
  #running: AbortController | null = null
  #runEndedAt = 0
  #lastRun: RunResult | null = null
  #lastTests: TestResult | null = null
  // For this stage, so that the same code isn't built again.
  #tested: { version: number; tests: TestResult } | null = null
  #writing: Writing | null = null
  // What the screen was given to type and hasn't answered for yet.
  #typing: Typing | null = null
  #leaving = false
  #assistant: Assistant | null = null

  // The whiteboard
  #board: Board = []
  #savedBoard: Board = []
  // The whiteboard before its open entry, and as it was when the half that reads last heard of it.
  #boardBefore: Board = []
  #toldBoard: Board = []
  // The entries that can still change, by the path of the file. The whiteboard has none.
  #entries = new Map<string, { id: string; since: number }>()
  // As it was when the interviewer last said something.
  #spokenBoard: Board = []
  #picture: string | null = null
  // What the drawing by hand shows, and the strokes that this was said about.
  // Boxes without a name that they were asked about.
  #askedToName = new Set<string>()
  #sketch = { text: '', of: '[]' }

  // The half that reads and thinks
  #readerSystem: string
  #noteList: typeof NoteList | typeof NoteListWithLater
  #readerHistory: Prompt['messages'] = []
  #readerBacklog: string[] = []
  #notes: Note[] = []
  // Goes up with every edit, utterance, run and test. A look is worth it when it moved.
  #news = 0
  #seenNews = 0
  #seenVersion = 0
  #looking: AbortController | null = null
  #lookAgain = false
  #failedLooks = 0
  #justLooked = false
  #lastLookAt = 0
  #nextLookAt = 0
  #nextChanceAt = 0

  constructor(parts: Parts) {
    this.#pack = parts.pack
    this.#persona = parts.persona
    this.#runner = parts.runner
    this.#ears = parts.ears
    this.#mouth = parts.mouth
    this.#models = parts.models
    this.#clock = parts.clock ?? systemClock()
    this.#onUpdate = parts.onUpdate
    this.#onEvent = parts.onEvent
    this.#onUnheard = parts.onUnheard
    this.#speakerSystem = prompts.speakerSystem(parts.pack, parts.persona, Boolean(parts.targets?.length))
    this.#readerSystem = prompts.readerSystem(parts.pack, parts.targets)
    this.#noteList = parts.pack.own ? NoteListOnCode : parts.targets?.length ? NoteListWithLater : NoteList
    for (const [path, text] of Object.entries(parts.pack.files)) {
      const file = toFile(text, 'interviewer')
      this.#files.set(path, file)
      this.#given.set(path, textOf(file))
      this.#saved.set(path, { text: textOf(file), at: 0 })
    }
    if (parts.pack.meta.assistant)
      this.#assistant = new Assistant({
        models: this.#models,
        clock: this.#clock,
        files: this.#files,
        lastRun: () => this.#lastRun,
        onUpdate: (update) => this.#update(update),
        onEvent: (event) => this.#event(event),
        onSeen: (short, full) => {
          this.#tellSpeaker(short)
          this.#readerBacklog.push(full)
          this.#news++
        },
        onTaken: () => this.#look(),
      })
  }

  // ---- Controls

  async start(): Promise<void> {
    const { id, hash, meta } = this.#pack
    const now = this.#clock.now()
    this.#startedAt = this.#lastHeardAt = this.#lastSpokeAt = this.#savedAt = this.#lastLookAt = now
    this.#event({ type: 'started', packId: id, packHash: hash, personaId: this.#persona.id, date: new Date().toISOString() })
    this.#update({ type: 'started', minutes: meta.minutes, files: this.#texts(), open: meta.code?.open ?? null, own: this.#pack.own?.files ?? null })
    this.#speakerHistory.push({ role: 'user', content: '(The interview begins.)' })
    this.#readerHistory.push({
      role: 'user',
      content: this.#files.size ? `The files they were given:\n\n${prompts.describeFiles(this.#files, MOST_CODE.once)}` : this.#ownCode() ?? 'The interview begins.',
    })
    this.#steps = [{ kind: 'line', text: meta.opening, from: 'opening' }, { kind: 'stage', index: 0 }]
    this.#background(() => this.#listen())
    this.#tick()
  }

  hear(pcm: Uint8Array): void {
    if (!this.#ended) this.#ears.hear(pcm)
  }

  edit(edit: Edit): void {
    if (this.#ended) return
    let file = this.#files.get(edit.path)
    if (!file) this.#files.set(edit.path, (file = toFile('', edit.who)))
    file.offered = this.#assistant?.offered
    applyEdit(file, edit)
    this.#version++
    this.#news++
    if (edit.who !== 'interviewer') this.drafting()
  }

  // Typing, in the code or to the assistant.
  drafting(): void {
    if (this.#ended) return
    const now = this.#clock.now()
    const question = this.#question
    if (question) {
      question.typedMs += Math.min(now - Math.max(this.#lastTypedAt, question.askedAt), TYPING_MS)
      if (question.typedMs >= BACK_TO_WORK_MS) {
        this.#question = null
        this.#owed = false
        if (question.endsStage) {
          this.#check = null
          this.#tellBoth('(They went back to work instead of answering, so the stage is not finished.)')
        }
      }
    }
    this.#lastTypedAt = now
  }

  addFile(path: string): void {
    if (this.#ended || this.#files.has(path)) return
    if (!usablePath(path)) {
      this.#problem(`"${path}" can't be used as a file name. Use a plain name like book.hpp or src/book.hpp.`)
      return
    }
    this.#files.set(path, toFile('', 'you'))
  }

  draw({ board, picture }: Drawing): void {
    if (this.#ended) return
    this.#picture = picture
    this.#lastTypedAt = this.#clock.now()
    const changed = changesIn(this.#board, board).length > 0
    this.#board = board
    if (!changed) return
    this.#version++
    this.#news++
  }

  run(): void {
    const runner = this.#runner
    if (!runner || this.#ended || this.#running) return
    const quit = new AbortController()
    this.#running = quit
    this.#snapshot()
    // Trying it is an answer too.
    this.#owed = false
    this.#update({ type: 'run_started' })
    this.#background(async () => {
      let result: RunResult
      try {
        result = await runner.run(this.#texts(), (chunk) => this.#update({ type: 'run_output', chunk }), quit.signal)
        this.#event({ type: 'run', result })
        this.#lastRun = result
        this.#news++
      } catch (error) {
        this.#problem(`Your code could not be run. ${messageOf(error)}`)
        result = { phase: 'run', ok: false, code: null, output: messageOf(error), timedOut: false }
      }
      this.#running = null
      this.#runEndedAt = this.#clock.now()
      this.#update({ type: 'run_done', result })
      this.#look()
    })
  }

  stopRun(): void {
    this.#running?.abort()
  }

  played(utteranceId: string): void {
    if (this.#utterance?.id === utteranceId) this.#utterance.played()
  }

  typed({ id, got }: Parameters<SessionControls['typed']>[0]): void {
    const typing = this.#typing
    if (typing?.id !== id) return
    this.#typing = null
    if (this.#leaving) return
    const writing = this.#writing?.typing === typing ? this.#writing : null
    if (got === 'nothing' && writing) {
      writing.typing = null
      this.#background(() => this.#compose(writing, 'they changed those lines before you got to type.'))
      return
    }
    if (writing) this.#writing = null
    const code = typing.text.trim()
    if (got === 'nothing') this.#tellBoth(NOT_TYPED)
    else if (got === 'all') this.#tellBoth(`(You typed this into ${typing.path}:\n${code})`)
    else this.#tellBoth(`(You were typing this into ${typing.path}, but they changed it while you were at it. Not all of it is there, and the code shows what is:\n${code})`)
  }

  ask(text: string): void {
    if (this.#ended || !this.#assistant) return
    // The code as it was when they asked.
    this.#snapshot()
    this.#background(() => this.#assistant!.ask(text))
  }

  stopAssistant(): void {
    this.#assistant?.stop()
  }

  decide({ id, how, text }: { id: string; how: Decision; text: string }): void {
    if (this.#ended || !this.#assistant) return
    this.drafting()
    this.#assistant.decide(id, how, text)
    this.#snapshot()
  }

  // What they said right before it is still on its way, and half of what the interviewer is typing
  // wouldn't build, so there is a moment for both.
  end(): void {
    if (this.#leaving || this.#ended) return this.leave()
    this.#leaving = true
    this.#stopWriting()
    this.#closing = true
    this.#check = null
    this.#pendingSince = null
    this.#steps = [{ kind: 'end', why: 'stopped' }]
    this.#utterance?.interrupt()
  }

  leave(): void {
    this.#finish('stopped')
  }

  // ---- The loop. Everything that starts by itself starts here.

  #tick(): void {
    if (this.#ended) return
    this.#stopTick = this.#clock.after(TICK_MS, () => this.#tick())
    const now = this.#clock.now()
    const { minutes, pace } = this.#pack.meta

    // Without a connection, the rest of it comes with everything else they say until it is back.
    if (this.#partial && !this.#deaf && !this.#talking()) this.#leaveUnfinished(now - this.#lastWordAt >= UNFINISHED_WORDS_MS)
    if (!this.#waiting.length && !this.#steps.length && !this.#check?.answered) this.#pendingSince = null
    else this.#pendingSince ??= now
    if (this.#question && !this.#question.endsStage) {
      const quietMs = now - Math.max(this.#question.askedAt, this.#lastHeardAt)
      if (quietMs >= STALE_QUESTION_MS * pace) this.#question = null
    }
    if (now - this.#savedAt >= SAVE_MS) this.#save()
    if ((this.#deaf || this.#hasUnheard) && now - this.#keptAt >= KEEP_SOUND_MS) this.#keepUnheard()

    if (!this.#closing && now - this.#startedAt >= minutes * 60_000) {
      this.#runOut()
      if (this.#utterance?.audioAt === null) this.#utterance.interrupt()
    }
    if (this.#stageOpen && !this.#closing) {
      if (this.#overdue === 'no' && now >= this.#stageDueAt) {
        this.#overdue = 'yes'
        this.#look()
      }
      const typing = now - this.#lastTypedAt < TYPING_MS
      if (this.#persona.cuts_in && typing && this.#changed() && now - this.#lastLookAt >= this.#gapMs()) this.#look()
    }
    this.#pump()
  }

  // Decides the one next thing to do. Called whenever something changed.
  #pump(): void {
    if (this.#ended) return
    this.#typeWhenQuiet()
    if (this.#utterance) return
    if (!this.#closing) {
      if (this.#talking() && !this.#keptOut()) return
      // Hello comes before anything else.
      if (this.#waiting.length && this.#aloud.length) return this.#background(() => this.#reply())
      if (this.#steps.length && this.#clock.now() < this.#waitsUntil) return
    }
    if (this.#steps[0]?.kind === 'end' && !this.#lastWordsAreIn()) return
    const step = this.#steps.shift()
    if (step?.kind === 'line') this.#background(() => this.#sayLine(step))
    else if (step?.kind === 'stage') this.#startStage(step.index)
    else if (step?.kind === 'send_back') this.#background(() => this.#sendBack(step))
    else if (step?.kind === 'end') this.#finish(step.why)
    else if (this.#check?.answered) {
      // Not on the heels of something they just added.
      const room = this.#roomMs(!hasCode(this.#pack.meta.type))
      const now = this.#clock.now()
      if (this.#owed && this.#leftHanging()) this.#background(() => this.#reply(true))
      else if (!this.#owed && (now - this.#lastWordAt >= room || this.#keptOut()) && now - this.#lastSpokeAt >= BREATH_MS) this.#settle(this.#check)
    }
    // They may well be talking right now.
    else if (this.#deaf) return
    else if (this.#leftHanging()) this.#background(() => this.#reply(true))
    else if (!this.#check) this.#maybeSpeakUp()
  }

  // What they said right before the end is still on its way from speech recognition.
  #lastWordsAreIn(): boolean {
    const ms = this.#pendingSince === null ? 0 : this.#clock.now() - this.#pendingSince
    return ms >= LAST_WORDS_MS && ((!this.#partial && !(this.#leaving && this.#typing)) || ms >= LONGEST_LAST_WORDS_MS)
  }

  // In a conversation, and after the question that ends a stage, it is the interviewer's turn once
  // they stop. If their answer was taken for thinking out loud, both would wait for each other.
  #leftHanging(): boolean {
    const pause = this.#pauseMs()
    if (!this.#saidToIt().length)
      return this.#owed && !this.#deaf && !this.#running && this.#idleMs() >= Math.max(NO_WORD_MS, pause * (hasCode(this.#pack.meta.type) ? 4 : 3))
    // Soon, in case that was all, then again for someone who trailed off, and now and then for someone lost in thought.
    // Next to an editor they stop to look at what they have, too.
    const soon = Math.max(4_000, pause / 3) * (hasCode(this.#pack.meta.type) ? 1.5 : 1)
    const after = [soon, Math.max(soon * 1.5, (pause * 2) / 3)][this.#wondered] ?? Math.max(pause, soon) * 2 * (this.#wondered - 1)
    return this.#idleMs() >= after
  }

  // What they said that may have been for the interviewer. In the middle of their code they talk to
  // themselves, unless it has asked them something.
  #saidToIt(): string[] {
    return hasCode(this.#pack.meta.type) && !this.#question?.endsStage && !this.#extra && !this.#owed ? [] : [...this.#unanswered]
  }

  #maybeSpeakUp(): void {
    const now = this.#clock.now()
    const idle = !this.#running && !this.#writing && this.#idleMs() >= this.#pauseMs()
    if (idle && this.#changed() && !this.#looking && now >= this.#nextLookAt) this.#look()

    // A look can take longer than the pause, so something already noted doesn't wait for it.
    const ready = !this.#looking || this.#notes.some((note) => note.status === 'open')
    const mayTry = ready && now >= this.#nextChanceAt
    const why = this.#overdue === 'yes' && mayTry ? 'over' : this.#justLooked ? 'look' : idle && mayTry ? 'pause' : null
    const allowed = this.#mayInterject()
    // Only someone who cuts in holds on to a thought until it can say it.
    if (allowed || !this.#persona.cuts_in) this.#justLooked = false
    if (why && allowed) this.#background(() => this.#speakUp(why))
  }

  // ---- Stages

  #startStage(index: number): void {
    const stage = this.#pack.stages[index]!
    this.#stageIndex = index
    this.#stageOpen = true
    this.#checkAnswered = false
    this.#sentBack = 0
    this.#extra = 0
    this.#checkedOnThem = 0
    this.#tested = null
    this.#sentBackAt = -1
    this.#overdue = 'no'
    // A stage that starts after its own target still gets the time that was planned for it.
    const now = this.#clock.now()
    const target = this.#startedAt + stage.target_minute * 60_000
    const planned = stage.target_minute - (this.#pack.stages[index - 1]?.target_minute ?? 0)
    this.#stageDueAt = target > now ? target : now + Math.max(planned, 1) * 60_000

    this.#event({ type: 'stage_started', stageId: stage.id })
    if (this.#pack.meta.statement === 'shown' && stage.statement)
      this.#update({ type: 'statement', markdown: stage.statement })
    this.#tellBoth(prompts.stageBrief(this.#pack, stage, index))
    this.#steps.unshift({ kind: 'line', text: stage.say, from: 'stage' })
    if (this.#pack.meta.walk && stage.chunks?.[0]) this.#show(stage.chunks[0].id)
    this.#pump()
  }

  // They say they're done. The stage's question is asked while the hidden cases run.
  #startCheck(asked = false): void {
    // They haven't heard yet what the stage is, what ends it or what is wrong with it. That comes first.
    if (this.#steps.length) return
    this.#question = null
    if (this.#check) {
      this.#check.answered = this.#checkAnswered = true
      return
    }
    if (!this.#stageOpen || this.#closing) return
    this.#stopWriting()
    if (asked) this.#checkAnswered = true
    // Nobody gets asked the same thing again, after being sent back or when it came up before.
    if (!this.#checkAnswered) this.#steps.unshift({ kind: 'line', text: this.#stage().check.ask, from: 'check' })
    this.#check = { answered: this.#checkAnswered, tests: null, version: this.#version, rerun: false, skipped: false }
    if (this.#tested?.version === this.#version) this.#check.tests = this.#tested.tests
    else this.#test(this.#check)
  }

  // They asked to leave the rest of it out. Asking once is enough, so nothing more is asked about it and it
  // isn't sent back. Its hidden cases still run, because the report counts it. Only who said they were done
  // before waits for them.
  #skip(): void {
    if (!this.#stageOpen || this.#closing) return
    // Also when they ask twice.
    const skipped = this.#check ? this.#check.skipped || 'finished' : 'unfinished'
    this.#steps = []
    this.#startCheck()
    this.#steps = []
    Object.assign(this.#check!, { answered: true, skipped })
  }

  #test(check: Check): void {
    const stage = this.#stage()
    const runner = this.#runner
    this.#snapshot()
    check.version = this.#version
    check.tests = null
    if (!runner || !activeCases(this.#pack, stage.id).length) {
      check.tests = 'none'
      this.#look()
      return
    }
    this.#background(async () => {
      const files = this.#texts()
      const told = new Set(this.#told)
      try {
        const result = await runner.test(files, stage.id, told).catch(() => runner.test(files, stage.id, told))
        this.#event({ type: 'tests', stageId: stage.id, result })
        this.#lastTests = result
        this.#tested = { version: check.version, tests: result }
        this.#news++
        check.tests = result
        // They skipped it and are past it by now.
        if (check.skipped && !(this.#stageOpen && stage === this.#stage())) this.#letGoOf(stage, result)
      } catch (error) {
        // Only in the log, because the candidate is never told that hidden cases exist.
        this.#event({ type: 'problem', message: `The hidden cases for "${stage.title}" could not run. ${messageOf(error)}` })
        check.tests = 'none'
      }
      this.#look()
    })
  }

  #settle(check: Check): void {
    const { tests } = check
    if (tests === null && check.skipped === 'unfinished') return this.#completeStage('untested')
    if (tests === null) return this.#setState('thinking')
    this.#setState('listening')
    if (tests === 'none') return this.#moreToAsk() ? this.#background(() => this.#askMore(check)) : this.#completeStage('untested')
    if (check.version !== this.#version && !check.rerun) {
      check.rerun = true
      return this.#test(check)
    }
    const counted = tests.cases.filter((c) => c.status !== 'skipped')
    const failed = counted.filter((c) => c.status === 'fail')
    if (tests.built && !failed.length)
      return this.#moreToAsk() ? this.#background(() => this.#askMore(check)) : this.#completeStage(counted.length ? 'passed' : 'untested')

    const how = this.#persona.broken_done
    if (how === 'accept' || check.skipped) {
      this.#letGoOf(this.#stage(), tests)
      // It was accepted without a word, so nothing already known about it may slip out later.
      // The next look gets told, and only writes it down again if it shows by itself.
      this.#notes = this.#notes.filter((note) => note.kind !== 'bug')
      if (this.#looking) {
        this.#looking.abort()
        this.#lookAgain = true
      }
      return this.#completeStage('broken')
    }
    // Being told the same thing about the same code again helps nobody who has given up on it.
    if (this.#sentBack >= this.#persona.send_backs || this.#sentBackAt === this.#version) return this.#completeStage('broken')

    this.#sentBack++
    this.#sentBackAt = this.#version
    this.#check = null
    this.#question = null
    const first = tests.built ? failed[0] : undefined
    this.#event({ type: 'sent_back', stageId: this.#stage().id, how, caseName: first?.name ?? 'build' })
    this.#steps.push({
      kind: 'send_back',
      how,
      built: tests.built,
      tryIt: first?.try ?? '',
      detail: first?.detail ?? tests.buildOutput,
    })
    this.#pump()
  }

  #msLeft = () => this.#startedAt + this.#pack.meta.minutes * 60_000 - this.#clock.now()

  // A stage counts in the report as soon as it starts, so it needs time to do something in it.
  #roomForNext(): boolean {
    const next = this.#pack.stages[this.#stageIndex + 1]
    if (!next) return false
    const planned = (next.target_minute - this.#stage().target_minute) * 60_000
    return this.#msLeft() >= Math.max(planned / 3, LAST_MINUTE_MS)
  }

  // Someone quick has time left that was planned for this stage, and it isn't over with things still open.
  #moreToAsk(): boolean {
    const goesOn = this.#roomForNext()
    const left = goesOn ? this.#stageDueAt - this.#clock.now() : this.#msLeft()
    const most = hasCode(this.#pack.meta.type) && goesOn ? EXTRA.inCode : EXTRA.else
    return !this.#check?.skipped && this.#extra < most && this.#checkedOnThem < 2 && left >= LAST_MINUTE_MS && this.#notes.some((note) => note.status === 'open' && note.kind !== 'strength')
  }

  // The stage stays open until they have answered, and is settled again then.
  async #askMore(check: Check): Promise<void> {
    const utterance = this.#begin()
    const answer = await this.#consult(utterance, { kind: 'chance', why: 'spare', idleSeconds: 0 })
    const spoken = answer?.words ? await this.#speak(utterance) : null
    if (answer && answer.kind !== 'failed' && spoken?.heard) {
      this.#extra++
      if (this.#check === check) this.#check = null
      this.#remember('(They were through with this stage, and there was time left.)', answer.line, spoken.heard)
      this.#follow(answer, spoken)
    // Without a word because they talked, it is tried again after what they say.
    } else if (!utterance.signal.aborted) this.#extra = Infinity
    this.#release(utterance)
  }

  #letGoOf({ title }: Stage, { built, cases }: TestResult): void {
    const failures = built ? cases.filter((c) => c.status === 'fail').map((c) => c.try) : ['It does not compile.']
    if (failures.length) this.#letGo.push({ stage: title, failures })
  }

  #completeStage(moved: 'passed' | 'broken' | 'untested'): void {
    const { id, title } = this.#stage()
    const skipped = this.#check?.skipped
    this.#event({ type: 'stage_done', stageId: id, moved: skipped && moved !== 'passed' ? 'skipped' : moved })
    this.#tellBoth(`(The stage "${title}" is over.${skipped ? " They asked to skip it, so don't come back to it." : ''})`)
    this.#check = null
    this.#question = null
    this.#stageOpen = false
    if (this.#stageIndex + 1 < this.#pack.stages.length) {
      if (this.#roomForNext()) this.#steps.push({ kind: 'stage', index: this.#stageIndex + 1 })
      else this.#runOut(this.#msLeft() < LAST_MINUTE_MS ? TIME_LINE : NO_ROOM_LINE)
    } else {
      this.#closing = true
      this.#steps.push({ kind: 'line', text: this.#msLeft() < EARLY_MS ? this.#pack.meta.closing : `${EARLY_LINE} ${this.#pack.meta.closing}`, from: 'goodbye' }, { kind: 'end', why: 'finished' })
    }
    this.#pump()
  }

  #runOut(line = TIME_LINE): void {
    this.#closing = true
    this.#check = null
    this.#steps = [{ kind: 'line', text: line, from: 'goodbye' }, { kind: 'end', why: 'time' }]
  }

  #finish(why: 'finished' | 'time' | 'stopped'): void {
    if (this.#ended) return
    if (this.#utterance) {
      this.#utterance.interrupt()
      this.#recordUtterance(this.#utterance)
    }
    const said = this.#partial ? this.#recordCandidate(this.#partial, true) : null
    // When the window is gone, nobody types the rest of a line, and half of it would fail their hidden tests.
    const { typing, before, since } = this.#writing ?? {}
    if (typing && before && this.#lastTypedAt < since!) Object.assign(this.#files.get(typing.path)!, before)
    this.#stopWriting()
    this.#looking?.abort()
    this.#running?.abort()
    this.#assistant?.stop()
    this.#snapshot()
    this.#keepUnheard(said, true)
    this.#event({ type: 'ended', why })
    this.#update({ type: 'ended', why })
    this.#ended = true
    this.#stopTick()
    this.#ears.stop().catch(() => {})
  }

  // ---- Listening

  #listen(): Promise<void> {
    return this.#ears.start(this.#pack.meta.key_terms, {
      onPartial: (text) => this.#hearing(text),
      onFinal: (text) => this.#heard(text),
      onLate: (lines) => this.#heardLate(lines),
      onTrouble: (message) => {
        const news = this.#deaf !== (message !== null)
        this.#deaf = message !== null
        this.#problem(message ? `The interviewer can't hear you right now. ${message} It keeps trying, and then it hears what it missed.` : 'The interviewer can hear you again.', news)
      },
    })
  }

  // What they said while the connection was gone, all at once.
  #heardLate(lines: LateLine[]): void {
    if (this.#ended) return
    const now = this.#clock.now() - this.#startedAt
    // It starts with what they were in the middle of saying.
    if (lines[0]) lines = [{ ...lines[0], text: after(this.#taken, lines[0].text) }, ...lines.slice(1)].filter(({ text }) => text)
    this.#taken = this.#partial = ''
    this.#update({ type: 'hearing', text: '' })
    this.#tellSpeaker('(The connection was gone for a while. What they said in that time comes now, all at once.)')
    // Its own voice is only in there from while it was still talking.
    const isEcho = ({ text, ago, spoken }: LateLine) => {
      const began = now - (spoken[0]?.[0] ?? ago)
      return this.#aloud.some(({ at, words }) => began >= at && began < at + words.text.length * 100) && this.#isEcho(text, true, began)
    }
    for (const { text, ago, spoken } of lines.filter((line) => !isEcho(line))) {
      this.#recordCandidate(text, false, now - ago, spoken.map(([was, letters]) => [now - was, letters]))
      this.#waiting.push(text)
    }
    this.#lastHeardAt = this.#lastWordAt = this.#clock.now()
    this.#news++
    if (this.#hasUnheard) this.#keepUnheard()
    this.#pump()
  }

  // Also now and then while the connection is gone, in case the app crashes. `said` is the last thing they
  // said, when only a part of it was heard.
  #keepUnheard(said: string | null = null, atEnd = false): void {
    this.#keptAt = this.#clock.now()
    const left = this.#ears.unheard()
    const sound = left && (left.lost || (atEnd && said)) ? { pcm: left.pcm, from: this.#clock.now() - this.#startedAt - left.ago, lost: left.lost, said } : null
    if (sound || this.#hasUnheard) this.#onUnheard(sound)
    this.#hasUnheard = sound !== null
  }

  #hearing(whole: string): void {
    if (this.#ended) return
    if (!whole.trim()) this.#taken = ''
    const text = after(this.#taken, whole)
    this.#spoken = text.trim() ? hearMore(this.#spoken, this.#clock.now() - this.#startedAt, text) : []
    const words = this.#isEcho(text) ? '' : text.trim()
    if (words && !this.#partial) this.#learnPause()
    if (words) this.#lastHeardAt = this.#clock.now()
    if (words && words !== this.#partial) this.#newWord()
    this.#partial = words
    this.#update({ type: 'hearing', text: words })
    this.#makeRoom(this.#partial, false)
  }

  #heard(whole: string): void {
    if (this.#ended) return
    const text = after(this.#taken, whole)
    this.#taken = ''
    const words = this.#isEcho(text, true) ? '' : text.trim()
    if (!words) this.#spoken = []
    if (words) {
      this.#lastHeardAt = this.#clock.now()
      if (!this.#partial) this.#newWord()
    }
    this.#partial = ''
    this.#update({ type: 'hearing', text: '' })
    if (words) {
      this.#steps = this.#steps.filter((step) => step.kind !== 'line' || step.from !== 'rest')
      this.#checkedOnThem = 0
      this.#makeRoom(words, true)
      this.#waitsUntil = words.split(/\s+/).length <= 6 && ASKS_TO_WAIT.test(words) ? this.#clock.now() + WAITS_MS : 0
      this.#news++
      const listening = this.#isListening(words)
      this.#recordCandidate(words, false)
      if (this.#hasUnheard) this.#keepUnheard()
      if (listening) this.#tellSpeaker(`(While you were talking, they said: "${words}")`)
      else this.#waiting.push(words)
      const unread = this.#clock.now() - this.#lastLookAt
      if (!this.#looking && unread >= (LONG_TALK_LOOK_MS[this.#pack.meta.type] ?? Infinity)) this.#look()
    }
    this.#pump()
  }

  // A "right" in the middle of what it says is somebody listening. Taken for an answer, it would get the
  // question again that it came before. After a question mark it can be one.
  #isListening(words: string): boolean {
    const utterance = this.#utterance
    const began = this.#spoken[0]?.[0]
    if (!LISTENING.test(words) || !utterance || utterance.audioAt === null || began === undefined) return false
    return !utterance.words.text.slice(0, Math.max(0, this.#startedAt + began + BREATH_MS - utterance.audioAt) / MS_PER_CHARACTER).includes('?')
  }

  // Words after a pause are somebody who cuts in, also while the interviewer talks over a television.
  #newWord(): void {
    const now = this.#clock.now()
    if (this.#utterance && now - this.#lastWordAt >= BREATH_MS) this.#utterance.options.keptOut = false
    this.#lastWordAt = now
  }

  // One or two words that cut the interviewer off were a noise, and it goes on. The rest of a sentence
  // that is dealt with now can still come later.
  #leaveUnfinished(long: boolean): void {
    const words = this.#partial
    if (words.split(/\s+/).length <= 2 && this.#steps.some((step) => step.kind === 'line' && step.from === 'rest')) {
      this.#partial = ''
      this.#update({ type: 'hearing', text: '' })
    } else if (long) {
      const taken = `${this.#taken} ${words}`.trim()
      this.#heard(`${this.#taken} ${words}`)
      this.#taken = taken
    }
  }

  // Its own voice can come back through the speakers, most of all at the start of a line. That is a run
  // of the words it was saying, that began while it said them. Two words that are only finished after
  // it stopped can just as well be the answer, as in "a vector" to "a map or a vector?".
  #isEcho(text: string, finished = false, began = this.#spoken[0]?.[0] ?? this.#clock.now() - this.#startedAt): boolean {
    const heard = wordsIn(text)
    // Speech recognition can hear two lines as one.
    const [first, last = first] = this.#aloud
    if (!first || !last || !heard.length) return false
    const over = last.outcome !== null
    if (began < first.at || (over && began > this.#lastSpokeAt - this.#startedAt)) return false
    // Whoever answers over its last words uses the same ones. Without speakers those are always theirs.
    if (over && !this.#hearsItself) return false
    if (finished && heard.length < (over ? 3 : 2)) return false
    // The last word may have come through only in part. Another word there makes it theirs, as in "an
    // empty book crashes" to "what happens with an empty book?".
    const own = ` ${this.#aloud.flatMap(({ words }) => wordsIn(words.text)).join(' ')}`.includes(` ${heard.join(' ')}`)
    if (own && finished && !over) this.#hearsItself = true
    return own
  }

  // Stops talking when they talk. Most single words are a noise that comes to nothing. Before the first
  // sound one only holds the reply back, and the reply is worked out again if it turns out to be
  // something they said.
  #makeRoom(words: string, finished: boolean): void {
    const utterance = this.#utterance
    if (!words || !utterance || utterance.options.uninterruptible || utterance.options.keptOut) return
    const means = !LISTENING.test(words) && (words.split(/\s+/).length >= 2 || STOPS.test(words))
    if (!means && !(finished && utterance.audioAt === null)) return
    // It came in on them, and they went on. That counts twice, so that they get more time from now on.
    if (this.#pause && utterance.audioAt !== null && this.#clock.now() - utterance.audioAt < CAME_IN_MS)
      this.#pauses = [...this.#pauses, this.#pause, this.#pause].slice(-PAUSES_KEPT)
    this.#pause = null
    utterance.interrupt()
  }

  // ---- Speaking

  #begin({ unprompted = false, uninterruptible = false, answers = null as number | null } = {}): Utterance {
    const keptOut = this.#keptOut()
    const utterance = new Utterance(
      `s${++this.#ids.said}`,
      { unprompted, uninterruptible, keptOut, answers },
      {
        mouth: this.#mouth,
        clock: this.#clock,
        startedAt: this.#startedAt,
        update: (update) => this.#update(update),
        // Every time, since what they would have heard is now only on screen.
        problem: (message) => this.#problem(message, true),
        onSound: () => {
          this.#aloud = [...this.#aloud.slice(-1), utterance]
          this.#setState('speaking')
          if (keptOut && this.#clock.now() - this.#lastWordAt < BREATH_MS) this.#talkedOver()
        },
        talking: () => this.#talking(),
      },
    )
    this.#utterance = utterance
    return utterance
  }

  async #speak(utterance: Utterance): Promise<Outcome> {
    this.#setState('thinking')
    await utterance.speak()
    return this.#recordUtterance(utterance)
  }

  #recordUtterance(utterance: Utterance): Outcome {
    const outcome = utterance.conclude()
    if (utterance.recorded) return outcome
    utterance.recorded = true
    const { id, at, audioAt, options, askedAt, wordedAt, voicedAt } = utterance
    if (outcome.heard) {
      this.#snapshotBoard()
      this.#spokenBoard = this.#board
      this.#event({
        at,
        type: 'said',
        id,
        who: 'interviewer',
        text: outcome.heard,
        unprompted: options.unprompted,
        cutShort: outcome.cut,
        ...(options.answers !== null &&
          audioAt !== null && {
            waitedMs: audioAt - options.answers,
            waits: { asked: askedAt - options.answers, worded: wordedAt - options.answers, voiced: voicedAt - options.answers },
          }),
      })
      this.#lastSpokeAt = this.#clock.now()
      this.#pendingSince = null
      this.#unanswered = []
      this.#owed = questionIn(outcome) !== undefined
      if (this.#owed && ASKS_FOR_A_NAME.test(outcome.heard)) for (const id of throughNameless(this.#board, this.#askedToName).boxes) this.#askedToName.add(id)
      this.#brokenOff = null
      this.#readerBacklog.push(`Interviewer: "${outcome.heard}"`)
      this.#lately = [...this.#lately, outcome.heard].slice(-LATELY)
    }
    return outcome
  }

  #release(utterance: Utterance): void {
    utterance.interrupt()
    if (this.#utterance === utterance) this.#utterance = null
    this.#setState('listening')
    this.#pump()
  }

  // Puts a step back that never got to make a sound.
  #postpone(step: Step): void {
    if (!this.#closing) this.#steps.unshift(step)
  }

  // A line from the pack, word for word.
  async #sayLine(step: Extract<Step, { kind: 'line' }>): Promise<void> {
    const utterance = this.#begin({ uninterruptible: step.from === 'goodbye' })
    utterance.words.add(step.text)
    utterance.words.end()
    const { heard, rest, cut } = await this.#speak(utterance)
    if (!heard) this.#postpone(step)
    else {
      this.#remember(step.from === 'rest' ? '(It was only a noise, so you go on, word for word.)' : '(You say this next, word for word.)', 'say', heard)
      if (cut) this.#tellSpeaker('(They spoke over you there, so you stopped.)')
      // What they missed of an introduction still gets said, from the start of the broken sentence.
      if (rest && !this.#gotIt(step, heard, rest) && (step.from === 'opening' || step.from === 'stage'))
        this.#postpone({ ...step, text: step.text.trim().slice(startOfLastSentence(heard)) })
      else this.#finishLater({ heard, rest, cut })
      // What a program has to do can sound like a question, and isn't one.
      if (hasCode(this.#pack.meta.type) && (step.from === 'opening' || step.from === 'stage')) this.#owed = false
      if (step.from === 'check') this.#ask(step.text, true)
      else if (step.from === 'stage' && !hasCode(this.#pack.meta.type)) this.#ask(step.text)
      // The rest of the question that ends the stage is still that question.
      else if (step.from !== 'rest' || !this.#question?.endsStage) this.#askIfQuestion({ heard, rest, cut })
    }
    this.#release(utterance)
  }

  // People start on their answer over the last words of a question. Asked again, it would come at
  // every pause in what they are telling. What a program has to do is only complete with every word.
  #gotIt({ from }: Extract<Step, { kind: 'line' }>, heard: string, rest: string): boolean {
    if (from === 'stage' && hasCode(this.#pack.meta.type)) return false
    return rest.length < heard.length - startOfLastSentence(heard) && !/[.!?]\s/.test(rest)
  }

  // They said something. The model decides whether it was for the interviewer.
  async #reply(quiet = false): Promise<void> {
    const lines = quiet ? this.#saidToIt() : [...this.#waiting]
    const quietSeconds = quiet ? Math.round(this.#idleMs() / 1000) : null
    // Whoever goes on for too long doesn't leave a gap to speak in.
    const utterance = this.#begin({ answers: quiet ? null : this.#lastWordAt, uninterruptible: this.#goesOn() })
    utterance.warmUp()
    // Deciding whether that was meant for it is thinking too, not listening.
    if (!quiet) this.#setState('thinking')
    let answer = await this.#consult(utterance, { kind: 'heard', lines, quietSeconds, soon: this.#wondered === 0, letGo: this.#checkedOnThem >= 2 })
    const leaves = answer !== null && this.#leavesTopic(answer)
    // They are asked about it again if nothing more comes.
    if (leaves && !quiet && HANGS.test(lines.at(-1)!)) answer = SILENT
    const trailsOff = answer?.kind === 'say' && HANGS.test(lines.at(-1)!) && !lines.at(-1)!.endsWith('?')
    if (answer && !quiet && (leaves || trailsOff || this.#mayGoOn(answer, lines))) await this.#leaveRoom(utterance, this.#roomMs(leaves))
    if (!answer || utterance.signal.aborted) return this.#release(utterance)

    if (answer.kind === 'write') this.#startWriting(utterance)
    const spoken = answer.words ? await this.#speak(utterance) : null
    // Cut off before a sound came out, so it is decided again with whatever they say next.
    if (spoken && !spoken.heard) {
      if (answer.kind === 'write') this.#stopWriting(false)
      return this.#release(utterance)
    }

    this.#brokenOff = null
    if (!this.#steps.length) this.#pendingSince = null
    if (!quiet) this.#waiting.splice(0, lines.length)
    if (!quiet && !spoken) {
      this.#unanswered.push(...lines)
      this.#wondered = 0
    } else if (quiet && answer.kind === 'silent') this.#wondered++
    else this.#unanswered = []
    // With words, it owes what they ask for. See #recordUtterance.
    if (answer.kind !== 'silent' && answer.kind !== 'failed' && !spoken) this.#owed = false
    if (quiet && !lines.length) {
      this.#checkedOnThem++
      // Until it lets the question go, it checks again after the same time.
      if (answer.kind === 'say') this.#owed = true
      this.#lastSpokeAt = this.#clock.now()
    }
    const said = quiet ? `(They said nothing more for ${quietSeconds} seconds.)` : `They said:\n${lines.map((line) => `"${line}"`).join('\n')}`
    if (answer.kind === 'failed') {
      this.#tellSpeaker(`${said}\n(You did not get to answer.)`)
      this.#problem(`The interviewer could not answer. ${answer.reason} If you asked something, ask again.`, true)
    } else {
      this.#remember(said, answer.line, spoken?.heard)
      this.#follow(answer, spoken)
    }
    this.#release(utterance)
  }

  // In code, "I'm done" leaves no doubt. A question that comes with the answer keeps the topic open.
  #leavesTopic(answer: Answer): boolean {
    if (this.#goesOn()) return false
    if (answer.kind === 'done') return !hasCode(this.#pack.meta.type)
    return answer.kind === 'answered' && Boolean(this.#question?.endsStage)
  }

  // It took what they said for all they had to say.
  #mayGoOn(answer: Answer, lines: string[]): boolean {
    if (answer.kind !== 'answered' || this.#goesOn()) return false
    const small = lines.join(' ').split(/\s+/).length <= SMALL_ANSWER_WORDS && !HANGS.test(lines.at(-1)!)
    return !(answer.now && small)
  }

  // Only while they answer something, since people who write code stop all the time.
  #learnPause(): void {
    this.#pause = null
    const { askedAt = Infinity } = this.#question ?? {}
    if (this.#lastWordAt < askedAt || this.#lastSpokeAt > this.#lastWordAt) return
    const ms = this.#clock.now() - this.#lastWordAt
    if (ms > LONGEST_PAUSE_MS) return
    this.#pause = ms
    if (!this.#utterance?.audioAt) this.#pauses = [...this.#pauses, ms].slice(-PAUSES_KEPT)
  }

  // The reply is thought up and spoken in the meantime, so that this costs less than it is long.
  async #leaveRoom({ signal }: Utterance, roomMs: number): Promise<void> {
    this.#setState('listening')
    const goesOn = () => {
      const now = this.#clock.now()
      const drawing = this.#pack.meta.type === 'design' && now - this.#lastTypedAt < TYPING_MS
      return this.#talking() || drawing || now - this.#lastWordAt < roomMs
    }
    while (!signal.aborted && !this.#closing && goesOn() && !this.#keptOut())
      await new Promise<void>((resolve) => this.#clock.after(HOLD_MS, resolve))
  }

  // Somebody talks on and on, and has kept it from what it has to do for too long.
  #keptOut(): boolean {
    if (this.#pendingSince === null) return false
    const now = this.#clock.now()
    const { hello, again, inCode, inTalk } = KEPT_OUT_MS
    const patience = !this.#aloud.length ? hello : now - this.#talkedOverAt < NOT_LONG_AGO_MS ? again : hasCode(this.#pack.meta.type) ? inCode : inTalk
    return now - this.#pendingSince >= patience
  }

  #talkedOver(): void {
    const now = this.#clock.now()
    if (this.#aloud.length === 1 || now - this.#talkedOverAt < NOT_LONG_AGO_MS)
      this.#problem("Somebody talks without a pause, so the interviewer can't tell when you're done and may talk over you. If it's a TV or someone else in the room, turn it off or move away from it.")
    this.#talkedOverAt = now
  }

  // Nobody asked, but this may be a moment to say something.
  async #speakUp(why: 'look' | 'pause' | 'over'): Promise<void> {
    this.#nextChanceAt = this.#clock.now() + this.#gapMs()
    const utterance = this.#begin({ unprompted: true })
    const answer = await this.#consult(utterance, { kind: 'chance', why, idleSeconds: Math.round(this.#idleMs() / 1000) })
    if (answer?.kind === 'failed') this.#problem(`The interviewer model is not answering. ${answer.reason}`)
    else if (answer?.kind === 'done') this.#startCheck(answer.asked)
    // The moment may have passed while the model was at it.
    else if (answer?.words && this.#mayInterject()) {
      if (answer.kind === 'write') this.#startWriting(utterance)
      const spoken = await this.#speak(utterance)
      if (spoken.heard) {
        if (why === 'over') this.#overdue = 'said'
        this.#remember('(Nobody had spoken to you. You spoke up.)', answer.line, spoken.heard)
        this.#follow(answer, spoken)
      } else if (answer.kind === 'write') this.#stopWriting(false)
    }
    this.#release(utterance)
  }

  // The stage isn't finished after all. This has to be said, so it doesn't depend on the model.
  async #sendBack(step: Extract<Step, { kind: 'send_back' }>): Promise<void> {
    const utterance = this.#begin()
    utterance.warmUp()
    const answer = await this.#consult(utterance, step)
    if (answer && !answer.words) {
      const start = step.how === 'tell' ? "That's not working yet." : 'Before we move on, try something for me.'
      utterance.words.add(
        step.built
          ? `${start} ${asSentence(step.tryIt)} What do you get?`
          : "Something in there doesn't compile. Can you check that it builds, and that the names match what was asked for?",
      )
      utterance.words.end()
    }
    const spoken = answer && (await this.#speak(utterance))
    if (!spoken?.heard) this.#postpone(step)
    else {
      this.#remember('(They said the stage was finished. It was not right, so you sent them back.)', 'say', spoken.heard)
      this.#rememberCut(spoken)
      this.#askIfQuestion(spoken)
    }
    this.#release(utterance)
  }

  // Asks the speaker model what to do. When it has something to say, the words keep arriving in
  // utterance.words after this returns. Null means they started talking first.
  async #consult(utterance: Utterance, occasion: prompts.Occasion): Promise<Answer | null> {
    const now = prompts.speakerTurn(this.#pack, this.#persona, this.#situation(), occasion)
    const prompt: Prompt = { system: this.#speakerSystem, messages: [...this.#speakerHistory, { role: 'user', content: now }] }
    const allowed = prompts.kindsFor(this.#pack, occasion)

    const read = async (quit: AbortController, stallMs: number): Promise<Answer> => {
      const stream = this.#models.stream('speaker', prompt, AbortSignal.any([utterance.signal, quit.signal]))
      const { kind, told, note, show, now, asked, words } = await readReply(steady(this.#clock, stallMs, stream), allowed)
      const speaks = kind !== 'silent' && kind !== 'done' && (await this.#collect(utterance, words))
      if (!speaks) quit.abort()
      else if (show) this.#show(show)
      const extras = [told.length && ` told=${told.join(',')}`, note && ` note=${note}`, show && ` show=${show}`].filter(Boolean).join('')
      return kind === 'say' && !speaks
        ? { kind: 'silent', words: false, line: 'silent', told: [], note: null, now, asked: false }
        : { kind, words: speaks, line: kind + extras, told, note, now, asked }
    }

    for (let attempt = 1; ; attempt++) {
      const quit = new AbortController()
      utterance.askedAt = this.#clock.now()
      try {
        const answer = await Promise.race([read(quit, MODEL_STALL_MS * attempt), utterance.stopped])
        return utterance.signal.aborted ? null : answer
      } catch (error) {
        quit.abort()
        if (utterance.signal.aborted) return null
        if (attempt === 2) return { kind: 'failed', words: false, reason: messageOf(error) }
      }
    }
  }

  // Waits for the first word, then lets the rest come in while the voice is already going.
  async #collect(utterance: Utterance, source: AsyncIterable<string>): Promise<boolean> {
    const { words, signal } = utterance
    const incoming = source[Symbol.asyncIterator]()
    let first = ''
    while (!first.trim()) {
      const next = await incoming.next()
      if (next.done) return false
      first += next.value
    }
    utterance.wordedAt = this.#clock.now()
    words.add(first.trimStart())
    this.#background(async () => {
      try {
        for (let next = await incoming.next(); !next.done; next = await incoming.next()) words.add(next.value)
      } catch (error) {
        if (!signal.aborted)
          this.#problem(`The interviewer lost its connection in the middle of a sentence. ${messageOf(error)} Ask again if you need the rest.`, true)
      }
      words.end()
    })
    return true
  }

  // What follows from a reply, apart from saying it.
  #follow(answer: Exclude<Answer, { kind: 'failed' }>, spoken: Outcome | null): void {
    // Once most of it was heard, it counts as said.
    if (spoken && spoken.heard.length >= spoken.rest.length) {
      const known = this.#pack.stages.slice(0, this.#stageIndex + 1).flatMap((stage) => stage.answers.map((a) => a.key))
      for (const key of answer.told) {
        if (!known.includes(key) || this.#told.has(key)) continue
        this.#told.add(key)
        this.#event({ type: 'told', key })
      }
      if (this.#notes.some((note) => note.id === answer.note && note.status === 'open')) {
        this.#notes = this.#notes.map((note) => (note.id === answer.note ? { ...note, status: 'raised' } : note))
        this.#event({ type: 'notes', notes: this.#notes })
      }
    }
    if (spoken) this.#rememberCut(spoken)

    if (answer.kind === 'skip') return this.#skip()
    if (answer.kind === 'done') return this.#startCheck(answer.asked)
    // They want it back.
    if (answer.kind === 'answered' && this.#check?.skipped) this.#check = null
    if (answer.kind === 'answered' && this.#question) {
      if (this.#question.endsStage && this.#check) {
        // The next stage would start on top of what they answer to this.
        if (spoken && !this.#question.again && questionIn(spoken)) return this.#askOn(spoken)
        this.#check.answered = this.#checkAnswered = true
        this.#look()
      }
      // With no code to go by, their answers are what there is to look at.
      else if (!hasCode(this.#pack.meta.type)) this.#look()
      this.#question = null
    }
    if (spoken && !this.#check) this.#askIfQuestion(spoken)
    else if (spoken && answer.kind === 'say') this.#askOn(spoken)
    // Nothing more to ask about this story. Without this, both would wait for the other.
    if ((this.#pack.meta.type === 'behavioral' || this.#extra) && answer.kind === 'answered' && !spoken?.cut && !this.#question) this.#startCheck()
  }

  #ask(text: string, endsStage = false, again = false): void {
    this.#question = { text, askedAt: this.#clock.now(), typedMs: 0, endsStage, again }
  }

  #askIfQuestion(spoken: Outcome): void {
    const asked = questionIn(spoken)
    if (asked) this.#ask(asked)
  }

  // Takes the place of the stage's last question, so that the stage waits for the answer.
  #askOn(spoken: Outcome): void {
    const asked = questionIn(spoken)
    // Also when they had answered and only added something while the hidden cases were running.
    if (!asked || !(this.#question?.endsStage || this.#check?.answered)) return
    if (this.#check) this.#check.answered = false
    this.#ask(asked, true, true)
  }

  // ---- Looking at the work

  #look(): void {
    if (this.#ended) return
    if (this.#looking) {
      this.#lookAgain = true
      return
    }
    this.#snapshot(false)
    this.#lookAgain = false
    const quit = new AbortController()
    this.#looking = quit
    const seen = { news: this.#news, version: this.#version }
    this.#background(async () => {
      try {
        for (let round = 0, more = true; more; round++) {
          const found = await this.#readWork(quit)
          quit.signal.throwIfAborted()
          const notes = mergeNotes(this.#notes, backedByCode(found.notes, this.#readLines), () => `n${++this.#ids.note}`)
          if (JSON.stringify(notes) !== JSON.stringify(this.#notes)) this.#event({ type: 'notes', notes })
          this.#notes = notes
          more = round < LOOK_UPS_IN_A_ROW && this.#lookInCode(found.look_up)
        }
        this.#seenNews = seen.news
        this.#seenVersion = seen.version
        this.#failedLooks = 0
      } catch (error) {
        if (!quit.signal.aborted) {
          this.#nextLookAt = this.#clock.now() + Math.min(LOOK_RETRY_MS * 2 ** this.#failedLooks, LONGEST_LOOK_RETRY_MS)
          // Said once, not on every retry.
          if (!this.#failedLooks) this.#problem(`The model that follows your work is not answering. It will be tried again. ${messageOf(error)}`)
          this.#failedLooks++
        }
      }
      this.#looking = null
      this.#lastLookAt = this.#clock.now()
      if (this.#lookAgain && this.#changed() && !this.#failedLooks) this.#look()
      else this.#justLooked = true
    })
  }

  // ---- Their own code

  // By the id of a piece from this stage or an earlier one, or of a note that has lines.
  #show(id: string): void {
    const pieces = this.#pack.stages.slice(0, this.#stageIndex + 1).flatMap((stage) => stage.chunks ?? [])
    const at = pieces.find((piece) => piece.id === id) ?? this.#notes.find((note) => note.id === id)?.lines
    const files = this.#pack.own?.files
    if (!at || !files || !isThere(files, at)) return
    const { path, first, last } = at
    const now = this.#onScreen
    if (now?.path === path && now.first === first && now.last === last) return
    this.#onScreen = { path, first, last }
    this.#event({ type: 'shown', id: `v${++this.#ids.shown}`, path, first, last, text: codeAt(files, this.#onScreen) })
    this.#update({ type: 'shown', path, first, last })
    this.#readerBacklog.push(`(On their screen now: ${path}, lines ${first} to ${last}.)`)
  }

  #ownCode(): string | null {
    const files = this.#pack.own?.files
    if (!files) return null
    const pieces = this.#pack.stages.flatMap((stage) => stage.chunks ?? [])
    this.#readLines = pieces.map(({ path, first, last }) => ({ path, first: Math.max(1, first - AROUND), last: last + AROUND }))
    return prompts.describeOwnCode(files, pieces.map((piece) => codeAt(files, piece, AROUND)))
  }

  #lookInCode(asked: Found['look_up']): boolean {
    const files = this.#pack.own?.files
    if (!files || !asked?.length) return false
    const { text, seen } = lookUp(files, asked)
    if ((this.#lookedUp += text.length) > MOST_LOOKED_UP) {
      this.#readerBacklog.push('(There is no room to read more of their code. Go by what you have read.)')
      return false
    }
    this.#readLines.push(...seen)
    this.#readerBacklog.push(`(You looked in their code.\n\n${text})`)
    return true
  }

  // The picture only goes along when something was drawn by hand that wasn't in the last one.
  async #readWork(quit: AbortController): Promise<Found> {
    const strokes = JSON.stringify(strokesOf(this.#board))
    const picture = strokes === this.#sketch.of ? null : this.#picture
    if (!picture) return this.#read<Found>(this.#lookPrompt(false), this.#noteList, LOOK_LIMIT_MS, quit)
    const { sketch, ...found } = await this.#read<Found & { sketch: string }>(this.#lookPrompt(true), withSketch(this.#noteList), LOOK_LIMIT_MS, quit, picture)
    quit.signal.throwIfAborted()
    this.#sketch = { text: sketch.trim(), of: strokes }
    this.#event({ type: 'sketch', text: this.#sketch.text })
    return found
  }

  #lookPrompt(pictured: boolean): string {
    return prompts.lookTurn({
      minute: this.#minute(),
      stage: this.#stage().title,
      code: this.#changedCode(),
      board: this.#seenBoard(),
      pictured,
      lastRun: this.#lastRun,
      tests: this.#lastTests,
      letGo: this.#letGo,
      notes: this.#notes,
    })
  }

  async #read<T>(ask: string, schema: ZodType<T>, limitMs: number, quit: AbortController, picture?: string): Promise<T> {
    if (this.#readerBacklog.length) this.#readerHistory.push({ role: 'user', content: this.#readerBacklog.splice(0).join('\n') })
    const prompt: Prompt = { system: this.#readerSystem, messages: [...this.#readerHistory, { role: 'user', content: ask, picture }] }
    const late = new AbortController()
    try {
      const signal = AbortSignal.any([quit.signal, late.signal])
      return await within(this.#clock, limitMs, this.#models.json('background', prompt, schema, signal))
    } finally {
      late.abort()
    }
  }

  // ---- Typing into their file

  #startWriting({ words }: Utterance): void {
    this.#stopWriting()
    const writing: Writing = { abort: new AbortController(), promised: '', tries: 0, ready: null, typing: null, since: this.#clock.now(), before: null }
    this.#writing = writing
    this.#background(async () => {
      if (words.text) await words.finished
      writing.promised = words.text.trim()
      await this.#compose(writing)
    })
  }

  async #compose(writing: Writing, wrong: string | null = null): Promise<void> {
    while (this.#writing === writing && writing.tries++ < WRITE_TRIES) {
      const before = this.#texts()
      const ask = prompts.writeTurn(prompts.describeFiles(this.#files, MOST_CODE.toWrite, writing.promised), writing.promised, wrong)
      try {
        const edit = await this.#read(ask, LineEdit, WRITE_LIMIT_MS, writing.abort)
        const placed = placeEdit(edit, before[edit.path])
        if (typeof placed !== 'string') {
          writing.ready = { typing: { id: `t${++this.#ids.typing}`, ...placed }, basedOn: before[edit.path]! }
          return
        }
        wrong = placed
      } catch (error) {
        wrong = messageOf(error)
      }
    }
    if (this.#writing === writing) this.#giveUpWriting(wrong ?? 'You were typing.')
  }

  #typeWhenQuiet(): void {
    const writing = this.#writing
    if (!writing) return
    // What is in the file at the end gets graded, so nothing in it may be half done.
    if (this.#closing) return this.#stopWriting()
    const now = this.#clock.now()
    if (now - writing.since >= TYPING_LIMIT_MS) return writing.typing ? this.#stopWriting() : this.#giveUpWriting('You were typing.')
    if (!writing.ready || this.#utterance || !mayType(now, this.#lastTypedAt)) return
    const { typing, basedOn } = writing.ready
    writing.ready = null
    // They changed the file in the meantime, so the place it was meant for may have moved.
    if (textOf(this.#files.get(typing.path)!) !== basedOn) return this.#background(() => this.#compose(writing))
    const { lines, authors } = this.#files.get(typing.path)!
    writing.before = { lines: [...lines], authors: [...authors] }
    writing.typing = this.#typing = typing
    writing.since = now
    this.#update({ type: 'typing', typing })
  }

  #giveUpWriting(why: string): void {
    this.#writing?.abort.abort()
    this.#writing = null
    this.#tellBoth(NOT_TYPED)
    this.#problem(`The interviewer did not get to write its code. ${why}`)
  }

  // Without having said so, when what it was going to say about it was never heard.
  #stopWriting(saidSo = true): void {
    const writing = this.#writing
    if (!writing) return
    this.#writing = null
    writing.abort.abort()
    // How much got there is known when the screen answers.
    if (writing.typing) this.#update({ type: 'typing_stop' })
    else if (saidSo) this.#tellBoth(NOT_TYPED)
  }

  // ---- What the models get to know

  #situation(): prompts.Situation {
    const now = this.#clock.now()
    const secondsSince = (time: number) => Math.round((now - time) / 1000)
    const next = this.#steps[0]
    const changed = this.#changedFiles()
    return {
      minute: this.#minute(),
      minutes: this.#pack.meta.minutes,
      minutesLeft: Math.max(0, Math.floor(this.#msLeft() / 60_000)),
      stage: this.#stage().title,
      pastTarget: this.#overdue !== 'no',
      secondsSinceTyping: Number.isFinite(this.#lastTypedAt) ? secondsSince(this.#lastTypedAt) : null,
      question: this.#question && {
        text: this.#question.text,
        secondsAgo: secondsSince(this.#question.askedAt),
        endsStage: this.#question.endsStage,
        again: this.#question.again,
        goesOn: this.#goesOn(),
      },
      stillToSay: next?.kind === 'line' ? next.text : null,
      endsWith: this.#stageOpen && !this.#check && !this.#checkAnswered ? this.#stage().check.ask : null,
      brokenOff: this.#brokenOff,
      skipping: Boolean(this.#check?.skipped),
      letGo: this.#letGo.map(({ stage }) => stage),
      code: changed.size ? prompts.describeFiles(changed, MOST_CODE.toTalk, this.#lately.join('\n')) : null,
      board: this.#seenBoard(),
      boardChanges: changesIn(this.#spokenBoard, this.#board),
      onScreen: this.#onScreen && codeAt(this.#pack.own!.files, this.#onScreen),
      untouched: [...this.#files.keys()].filter((path) => !changed.has(path)),
      lastRun: this.#lastRun,
      notes: this.#notes.filter((note) => note.status !== 'later'),
      notesAreOld: this.#seenVersion !== this.#version,
    }
  }

  #changedFiles(): Map<string, CodeFile> {
    return new Map([...this.#files].filter(([path, file]) => this.#given.get(path) !== textOf(file)))
  }

  #changedCode(): string | null {
    const changed = this.#changedFiles()
    if (changed.size) return `${prompts.describeFiles(changed, MOST_CODE.toRead, this.#lately.join('\n'))}\n\nAll other files are as they were given.`
    return this.#files.size ? 'Nothing has changed in the files they were given.' : null
  }

  // Null in a round without a whiteboard.
  #seenBoard(): SeenBoard | null {
    if (this.#pack.meta.type !== 'design') return null
    const strokes = JSON.stringify(strokesOf(this.#board))
    return { lines: describeBoard(this.#board), nameless: throughNameless(this.#board, this.#askedToName).lines, sketch: strokes === '[]' ? '' : this.#sketch.text, sketchIsOld: strokes !== '[]' && strokes !== this.#sketch.of }
  }

  #tellSpeaker(text: string): void {
    this.#speakerHistory.push({ role: 'user', content: text })
  }

  #tellBoth(text: string): void {
    this.#tellSpeaker(text)
    this.#readerBacklog.push(text)
  }

  #remember(before: string, line: string, spoken = ''): void {
    this.#tellSpeaker(before)
    this.#speakerHistory.push({ role: 'assistant', content: spoken ? `${line}\n${spoken}` : line })
  }

  #rememberCut(spoken: Outcome): void {
    const { cut, rest } = spoken
    if (cut) this.#tellSpeaker(`(They spoke over you there, so you stopped.${rest ? ` You had not got to: "${rest}"` : ''})`)
    this.#finishLater(spoken)
  }

  // From the start of the broken sentence, up to the last whole one, in case it was still being written.
  // It is dropped as soon as they turn out to have said something.
  #finishLater({ heard, rest }: Outcome): void {
    const text = /^.*[.!?]/s.exec(`${heard.slice(startOfLastSentence(heard))} ${rest}`)?.[0].trim()
    if (!rest || !text) return
    this.#brokenOff = text
    if (!this.#waiting.length) this.#postpone({ kind: 'line', text, from: 'rest' })
  }

  // ---- Small things

  #stage = (): Stage => this.#pack.stages[this.#stageIndex]!
  #minute = () => Math.floor((this.#clock.now() - this.#startedAt) / 60_000)
  // The second longest of their pauses, so that one long thought doesn't slow down everything after it.
  #roomMs(atTheEnd: boolean): number {
    const usual = ROOM_MS[this.#pack.meta.type]
    const theirs = this.#pauses.toSorted((a, b) => b - a)[1] ?? 0
    return Math.min(Math.max(usual, theirs + HOLD_MS * 3), usual + MORE_ROOM_MS) + (atTheEnd ? ROOM_AT_THE_END_MS : 0)
  }
  #pauseMs = () => this.#persona.pause_seconds * this.#pack.meta.pace * 1000
  #gapMs = () => this.#persona.gap_seconds * this.#pack.meta.pace * 1000
  #changed = () => this.#seenNews !== this.#news
  #talking = () => this.#partial !== '' && this.#clock.now() - this.#lastWordAt < LOST_WORDS_MS
  #texts = (): Files => Object.fromEntries([...this.#files].map(([path, file]) => [path, textOf(file)]))
  #idleMs = () =>
    this.#clock.now() - Math.max(this.#lastTypedAt, this.#lastHeardAt, this.#lastSpokeAt, this.#runEndedAt, this.#assistant?.answeredAt ?? 0)

  #goesOn(): boolean {
    if (this.#pack.meta.type !== 'behavioral' || !this.#question) return false
    const planned = (this.#stage().target_minute - (this.#pack.stages[this.#stageIndex - 1]?.target_minute ?? 0)) * 60_000
    const enough = this.#persona.cuts_in ? LONG_FOR_IMPATIENT_MS : Math.min(Math.max(planned / 2, SHORT_STORY_MS), LONG_STORY_MS)
    return this.#clock.now() - this.#question.askedAt >= enough
  }

  #mayInterject(): boolean {
    if (this.#writing) return false
    return mayInterject(this.#persona, this.#pack.meta.pace, {
      now: this.#clock.now(),
      lastSpokeAt: this.#lastSpokeAt,
      lastTypedAt: this.#lastTypedAt,
      questionOpen: this.#question !== null,
      candidateTalking: this.#talking() || this.#waiting.length > 0,
      ending: this.#closing,
    })
  }

  #snapshot(whole = true): void {
    this.#save(whole)
    this.#snapshotBoard()
  }

  // Now and then, a file that is very long waits for its turn, since saving all of it each time would fill the disk.
  #save(whole = false): void {
    const now = (this.#savedAt = this.#clock.now())
    for (const [path, file] of this.#files) {
      const text = textOf(file)
      const saved = this.#saved.get(path)
      if (saved?.text === text || (!whole && saved && now - saved.at < text.length / SAVED_PER_MS)) continue
      this.#saved.set(path, { text, at: now })
      this.#event({ type: 'code', id: this.#entry(path) ?? this.#newEntry(path, `c${++this.#ids.code}`), path, text, authors: [...file.authors] })
    }
    this.#saveBoard()
  }

  // The one it was saved under last, as long as nothing else has happened since.
  #entry(name: string): string | undefined {
    const open = this.#entries.get(name)
    return open && this.#clock.now() - open.since < ENTRY_MS ? open.id : undefined
  }

  #newEntry(name: string, id: string): string {
    this.#entries.set(name, { id, since: this.#clock.now() })
    return id
  }

  // Also right before anything that is said, since what they mean is what was on it then.
  #snapshotBoard(): void {
    this.#saveBoard()
    const changes = changesIn(this.#toldBoard, this.#board)
    if (changes.length) this.#readerBacklog.push(`On the whiteboard:\n${changes.join('\n')}`)
    this.#toldBoard = this.#board
  }

  #saveBoard(): void {
    const { set, gone } = changeOf(this.#savedBoard, this.#board)
    if (!set.length && !gone.length) return
    const open = this.#entry('')
    if (!open) this.#boardBefore = this.#savedBoard
    // An entry says what changed since the one before it, however often it is saved.
    this.#event({ type: 'board', id: open ?? this.#newEntry('', `b${++this.#ids.board}`), ...changeOf(this.#boardBefore, this.#board) })
    this.#savedBoard = this.#board
  }

  #recordCandidate(text: string, cutShort: boolean, at = this.#clock.now() - this.#startedAt, spoken = this.#spoken): string {
    this.#snapshotBoard()
    const id = `s${++this.#ids.said}`
    this.#event({ at, type: 'said', id, who: 'you', text, unprompted: false, cutShort, spoken })
    this.#spoken = []
    this.#update({ type: 'said', id, who: 'you', text, at })
    this.#readerBacklog.push(`Candidate: "${text}"`)
    this.#lately = [...this.#lately, text].slice(-LATELY)
    return id
  }

  #setState(state: 'listening' | 'thinking' | 'speaking'): void {
    if (state === this.#state) return
    this.#state = state
    this.#update({ type: 'state', state })
  }

  // The same trouble isn't reported over and over, unless it cost them an answer.
  #problem(message: string, always = false): void {
    const now = this.#clock.now()
    if (!always && now - (this.#problems.get(message) ?? -Infinity) < REPEAT_PROBLEM_MS) return
    this.#problems.set(message, now)
    this.#event({ type: 'problem', message })
    this.#update({ type: 'problem', message, fatal: false })
  }

  #event(event: WithoutAt<SessionEvent> & { at?: number }): void {
    if (event.type !== 'code' && event.type !== 'board') this.#entries.clear()
    if (!this.#ended) this.#onEvent({ ...event, at: event.at ?? this.#clock.now() - this.#startedAt })
  }

  #update(update: SessionUpdate): void {
    if (!this.#ended) this.#onUpdate(update)
  }

  // Nothing that goes wrong in here may take the session down.
  #background(work: () => Promise<void>): void {
    work()
      .catch((error) => {
        this.#problem(`Something went wrong inside Hotseat. ${messageOf(error)}`)
        if (this.#utterance) this.#release(this.#utterance)
      })
      .then(() => this.#pump())
  }
}

type WithoutAt<T> = T extends unknown ? Omit<T, 'at'> : never

const wordsIn = (text: string) => text.toLowerCase().replace(/['’]/g, '').match(/[\p{L}\p{N}]+/gu) ?? []

// What comes after a start that was dealt with. If it doesn't start like that any more, all of it.
function after(start: string, text: string): string {
  const words = text.trim().split(/\s+/)
  const before = start ? start.split(/\s+/) : []
  const same = before.every((word, i) => wordsIn(word).join() === wordsIn(words[i] ?? '').join())
  return same && before.length ? words.slice(before.length).join(' ') : text
}

const startOfLastSentence = (text: string) => (/^.*[.!?]\s+/s.exec(text)?.[0].length ?? 0)

// People often answer before a question is all the way out, so one that was cut off still counts.
function questionIn({ heard, rest, cut }: Outcome): string | undefined {
  const broken = cut && !/[.!?]$/.test(heard) ? (/^[^.!?\n]*[.!?]?/.exec(rest)?.[0] ?? '') : ''
  // Not every language that a character may speak has the same question mark, and "show me that line" has none.
  const asks = /[?？؟]$|\b(tell|show|walk|take|talk|give|help|remind) (me|us)\b|^\W*(describe|explain|follow|go through)\b/i
  return `${heard} ${broken}`.match(/[^.!?。！？؟\n]+[.!?。！？؟]*/g)?.findLast((sentence) => asks.test(sentence.trim()))?.trim()
}

function asSentence(text: string): string {
  const clean = text.trim()
  return `${clean[0]?.toUpperCase()}${clean.slice(1)}${/[.!?]$/.test(clean) ? '' : '.'}`
}
