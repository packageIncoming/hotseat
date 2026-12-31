import type {
  Found,
  Language,
  Made,
  MakingStep,
  ModelChoice,
  PackCard,
  PackRequest,
  ProjectsRequest,
  Persona,
  Progress,
  Report,
  SessionControls,
  SessionUpdate,
} from '@hotseat/core'
import type { CheckApi } from './check.ts'
import type { Theme } from './theme.ts'
import type { LeetcodeApi } from './leetcode.ts'
import type { OnsiteApi, OnsiteCard } from './onsite.ts'
import type { ScheduleApi } from './schedule.ts'

export type KeyName = 'anthropic' | 'elevenlabs'

// The name finds the device again if the system gives it a new id.
export type SoundDevice = { id: string; label: string }

export type Settings = {
  models: ModelChoice
  voiceId: string
  // Null is the system's default.
  mic: SoundDevice | null
  speaker: SoundDevice | null
  packsDir: string
  personasDir: string
  sessionsDir: string
  // A premade one, or the file name of one of the person's own.
  theme: string
  keepRecordings: boolean
}

// `problems` names the files that can't be used and says why.
export type SavedThemes = { themes: { id: string; theme: Theme }[]; problems: string[] }

// Nobody gets to know what an interview is called before their first report on it. Until then `title`
// and `lastScore` are null. `about` is the start of what they asked for, if they had it made here.
export type ListedPack = PackCard & { title: string | null; lastScore: number | null; about: string | null }

export type PackEntry = { card: ListedPack; problems: [] } | { card: null; id: string; problems: string[] }

// `own` ones are the person's files, the others came with the app and can't be changed. One with
// problems can't be used until its file is put right.
export type PersonaCard = Pick<Persona, 'id' | 'name' | 'blurb'> & { own: boolean; problems: string[] }

// All that the page may know about the interview it is in. No persona means that it is a surprise.
export type SessionCard = Pick<PackCard, 'type' | 'statement' | 'assistant' | 'own'> & {
  persona: Pick<Persona, 'id' | 'name'> | null
  // When it is a round of one.
  onsiteId?: string
}

// Holds every setting. Those that aren't on a screen have to go back in as they came. An empty blurb
// means that the first sentence of the text is shown.
export type PersonaDraft = Omit<Persona, 'id'>

// `draft` has a default for whatever could not be read, and `problems` says what that was.
export type PersonaToEdit = { draft: PersonaDraft; problems: string[] }

// Until it is graded there is no title and no score. One that couldn't be judged has only a title. The
// type is null when the pack is gone. An onsite is one entry for all of its rounds.
export type PastSession = { id: string; graded: boolean; packTitle: string | null; type: PackCard['type'] | null; date: string; score: number | null; grading: boolean; onsite?: OnsiteCard }

// One at a time. It goes on while the person does something else, and stays until it is dismissed.
// `fromFiles` is one about the person's own projects, and then `request` only says what kind that makes.
export type Making = { request: PackRequest; fromFiles: boolean; step: MakingStep; startedAt: string; result: Omit<Extract<Made, { ok: true }>, 'dir'> | Extract<Made, { ok: false }> | null }

export type PersonsFile = { name: string; bytes: Uint8Array }

// No resume means the one that is kept.
export type AskAboutProjects = Omit<ProjectsRequest, 'resume' | 'others' | 'repos'> & {
  resume: PersonsFile | null
  keep: boolean
  others: PersonsFile[]
  // The ids of what was added, and the files of each that they left out.
  repos: { id: string; out: string[] }[]
}

// `files` can all be sent. `secrets` are left out, because there may be one in them, and `tooLong` because
// they are too large.
export type RepoCard = { id: string; name: string; files: string[]; secrets: string[]; tooLong: string[] }

// Exposed to the window as `window.hotseat`. Keys go in and never come back out.
export type Api = {
  packs(): Promise<PackEntry[]>
  // The ones that came with the app first, then the person's own by name.
  personas(): Promise<PersonaCard[]>
  persona(id: string): Promise<PersonaToEdit>
  // Null makes a new one. Returns its id. Fails if another one has that name.
  savePersona(id: string | null, draft: PersonaDraft): Promise<string>
  // Moves the person's file to the system's trash.
  deletePersona(id: string): Promise<void>
  // Asks for a markdown file and reads it, to fill in the form. Null if they cancel.
  pickPersonaFile(): Promise<PersonaToEdit | null>
  // The same for one that was dropped on the page.
  readPersonaFile(name: string, bytes: Uint8Array): Promise<PersonaToEdit>
  showPersonasFolder(): Promise<void>
  settings(): Promise<Settings>
  // A line for each folder from them that can't be used now.
  troubles(): Promise<string[]>
  saveSettings(settings: Settings): Promise<void>
  hasKeys(): Promise<Record<KeyName, boolean>>
  // Tries the key first, and fails if the service doesn't take it.
  saveKey(name: KeyName, value: string): Promise<void>
  // Where to make one, in the person's browser.
  showKeyPage(name: KeyName): Promise<void>
  modelIds(): Promise<string[]>
  voices(): Promise<{ id: string; name: string }[]>
  // Has it say a line, as sound the player takes. Costs a few credits.
  sampleVoice(voiceId: string): Promise<Uint8Array>
  chooseFolder(): Promise<string | null>
  // The one in use.
  theme(): Promise<Theme>
  savedThemes(): Promise<SavedThemes>
  // Null makes a new one. Returns its id. Fails if another one has that name.
  saveTheme(id: string | null, theme: Theme): Promise<string>
  // Moves the file to the system's trash.
  deleteTheme(id: string): Promise<void>
  // Asks for a file and copies it in. Returns the new id, or null if they cancel.
  addThemeFile(): Promise<string | null>
  showThemesFolder(): Promise<void>
  // Runs the pack's reference solutions the first time, then opens the session. Null picks one at
  // random, and never tells which.
  open(
    packId: string | null,
    personaId: string | null,
    // The interviewer has read the scorecards and goes after a few weak points. Which ones comes with
    // the report.
    rematch: boolean,
  ): Promise<{ ok: true; sessionId: string; card: SessionCard } | { ok: false; problems: string[] }>
  // Stops one from opening. The next one waits until what was being got ready is put away.
  cancelOpening(): Promise<void>
  session: Omit<SessionControls, 'leave'>
  onUpdate(listener: (update: SessionUpdate) => void): () => void
  // Resolves when grading is finished.
  report(sessionId: string): Promise<Report>
  // What the interviewer was after, and how it went. Null if they weren't, or if there is no report yet.
  rematch(sessionId: string): Promise<Found[] | null>
  pastSessions(): Promise<PastSession[]>
  showFolder(sessionId: string): Promise<void>
  // Adds to the end of the sound of an interview.
  addToRecording(sessionId: string, sound: Uint8Array): Promise<void>
  // An Ogg file, or null when there is none.
  recording(sessionId: string): Promise<Uint8Array | null>
  deleteRecording(sessionId: string): Promise<void>
  // All of them together, in bytes.
  recordingsSize(): Promise<number>
  deleteRecordings(): Promise<void>
  // The ones there is a compiler or interpreter for.
  languages(): Promise<Language[]>
  // Resolves once it has started. How it goes comes through onMaking.
  make(request: PackRequest): Promise<void>
  // The same, from the person's resume and other files. Fails right away if one of them can't be read.
  makeFromFiles(asked: AskAboutProjects): Promise<void>
  // Gets the code behind a link, or reads a folder that they pick. Null if they cancel. Nothing is sent anywhere yet.
  addRepoLink(link: string): Promise<RepoCard>
  addRepoFolder(): Promise<RepoCard | null>
  removeRepo(id: string): Promise<void>
  // The name of the resume that is kept on this computer.
  keptResume(): Promise<string | null>
  // Moves it to the system's trash.
  forgetResume(): Promise<void>
  making(): Promise<Making | null>
  // Stops one in progress, or clears a finished one.
  dismissMaking(): Promise<void>
  onMaking(listener: (making: Making | null) => void): () => void
  // Reads the patterns of sessions graded since last time first, so it can take a few seconds.
  // `problem` is why some of them couldn't be read.
  progress(): Promise<Progress & { problem: string | null }>
  // The same without reading any first, for something to show in the meantime.
  progressSoFar(): Promise<Progress>
  // The text for the pack maker that aims at one weak point.
  practise(topicName: string): Promise<string>
  leetcode: LeetcodeApi
  schedule: ScheduleApi
  onsite: OnsiteApi
  check: CheckApi
}
