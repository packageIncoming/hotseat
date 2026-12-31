import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { Api } from '../shared/api.ts'
import type { Reply } from '../shared/reply.ts'

// The window hears of a new time zone, the app's own process doesn't.
let zone = ''
function tellZone() {
  const now = Intl.DateTimeFormat().resolvedOptions().timeZone
  if (now !== zone) ipcRenderer.send('zone', now)
  zone = now
}

async function ask(name: string, ...args: unknown[]) {
  tellZone()
  const reply: Reply = await ipcRenderer.invoke(name, ...args)
  if (!reply.ok) throw new Error(reply.message)
  return reply.value as any
}

const api: Api = {
  packs: () => ask('packs'),
  personas: () => ask('personas'),
  persona: (id) => ask('persona', id),
  savePersona: (id, draft) => ask('savePersona', id, draft),
  deletePersona: (id) => ask('deletePersona', id),
  pickPersonaFile: () => ask('pickPersonaFile'),
  readPersonaFile: (name, bytes) => ask('readPersonaFile', name, bytes),
  showPersonasFolder: () => ask('showPersonasFolder'),
  settings: () => ask('settings'),
  troubles: () => ask('troubles'),
  saveSettings: (settings) => ask('saveSettings', settings),
  hasKeys: () => ask('hasKeys'),
  saveKey: (name, value) => ask('saveKey', name, value),
  showKeyPage: (name) => ask('showKeyPage', name),
  modelIds: () => ask('modelIds'),
  voices: () => ask('voices'),
  sampleVoice: (voiceId) => ask('sampleVoice', voiceId),
  chooseFolder: () => ask('chooseFolder'),
  theme: () => ask('theme'),
  savedThemes: () => ask('savedThemes'),
  saveTheme: (id, theme) => ask('saveTheme', id, theme),
  deleteTheme: (id) => ask('deleteTheme', id),
  addThemeFile: () => ask('addThemeFile'),
  showThemesFolder: () => ask('showThemesFolder'),
  open: (packId, personaId, rematch) => ask('open', packId, personaId, rematch),
  cancelOpening: () => ask('cancelOpening'),
  session: {
    start: () => ask('session.start'),
    hear: (pcm) => ipcRenderer.send('session', 'hear', pcm),
    edit: (edit) => ipcRenderer.send('session', 'edit', edit),
    addFile: (path) => ipcRenderer.send('session', 'addFile', path),
    draw: (drawing) => ipcRenderer.send('session', 'draw', drawing),
    run: () => ipcRenderer.send('session', 'run'),
    stopRun: () => ipcRenderer.send('session', 'stopRun'),
    played: (utteranceId) => ipcRenderer.send('session', 'played', utteranceId),
    typed: (typing) => ipcRenderer.send('session', 'typed', typing),
    ask: (text) => ipcRenderer.send('session', 'ask', text),
    stopAssistant: () => ipcRenderer.send('session', 'stopAssistant'),
    drafting: () => ipcRenderer.send('session', 'drafting'),
    decide: (about) => ipcRenderer.send('session', 'decide', about),
    end: () => ipcRenderer.send('session', 'end'),
  },
  onUpdate(listener) {
    const forward = (_event: IpcRendererEvent, update: Parameters<typeof listener>[0]) => listener(update)
    ipcRenderer.on('update', forward)
    return () => ipcRenderer.off('update', forward)
  },
  report: (sessionId) => ask('report', sessionId),
  rematch: (sessionId) => ask('rematch', sessionId),
  pastSessions: () => ask('pastSessions'),
  showFolder: (sessionId) => ask('showFolder', sessionId),
  addToRecording: (sessionId, sound) => ask('addToRecording', sessionId, sound),
  recording: (sessionId) => ask('recording', sessionId),
  deleteRecording: (sessionId) => ask('deleteRecording', sessionId),
  recordingsSize: () => ask('recordingsSize'),
  deleteRecordings: () => ask('deleteRecordings'),
  languages: () => ask('languages'),
  make: (request) => ask('make', request),
  makeFromFiles: (asked) => ask('makeFromFiles', asked),
  addRepoLink: (link) => ask('addRepoLink', link),
  addRepoFolder: () => ask('addRepoFolder'),
  removeRepo: (id) => ask('removeRepo', id),
  keptResume: () => ask('keptResume'),
  forgetResume: () => ask('forgetResume'),
  making: () => ask('making'),
  dismissMaking: () => ask('dismissMaking'),
  onMaking(listener) {
    const forward = (_event: IpcRendererEvent, making: Parameters<typeof listener>[0]) => listener(making)
    ipcRenderer.on('making', forward)
    return () => ipcRenderer.off('making', forward)
  },
  progress: () => ask('progress'),
  progressSoFar: () => ask('progressSoFar'),
  practise: (topicName) => ask('practise', topicName),
  onsite: {
    kinds: () => ask('onsite.kinds'),
    start: (plan) => ask('onsite.start', plan),
    next: (id) => ask('onsite.next', id),
    card: (id) => ask('onsite.card', id),
    longer: (id) => ask('onsite.longer', id),
    stop: (id) => ask('onsite.stop', id),
    scorecard: (id, again) => ask('onsite.scorecard', id, again),
  },
  check: {
    hearing: (sample) => ask('check.hearing', sample),
    role: (role) => ask('check.role', role),
    code: () => ask('check.code'),
    folders: () => ask('check.folders'),
    stop: () => ask('check.stop'),
    clean: (text) => ask('check.clean', text),
  },
  schedule: {
    now: () => ask('schedule.now'),
    change: (change) => ask('schedule.change', change),
    preview: (draft) => ask('schedule.preview', draft),
    open: (itemId, personaId, rematch) => ask('schedule.open', itemId, personaId, rematch),
  },
  leetcode: {
    account: () => ask('leetcode.account'),
    connect: (session, csrftoken) => ask('leetcode.connect', session, csrftoken),
    disconnect: () => ask('leetcode.disconnect'),
    list: (again) => ask('leetcode.list', again),
    onListing(listener) {
      const forward = (_event: IpcRendererEvent, so: Parameters<typeof listener>[0]) => listener(so)
      ipcRenderer.on('leetcode.listing', forward)
      return () => ipcRenderer.off('leetcode.listing', forward)
    },
    onSignedOut(listener) {
      const forward = () => listener()
      ipcRenderer.on('leetcode.signedOut', forward)
      return () => ipcRenderer.off('leetcode.signedOut', forward)
    },
    count: (filter) => ask('leetcode.count', filter),
    find: (query) => ask('leetcode.find', query),
    open: (which, setup, personaId, rematch) => ask('leetcode.open', which, setup, personaId, rematch),
    problemOf: (sessionId) => ask('leetcode.problemOf', sessionId),
    showProblem: (slug) => ask('leetcode.showProblem', slug),
  },
}

contextBridge.exposeInMainWorld('hotseat', api)
