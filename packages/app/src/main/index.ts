import { fileTrouble, listModelIds, listVoices, sampleVoice, type SessionControls, type SessionUpdate } from '@hotseat/core'
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  screen,
  shell,
  type IpcMainInvokeEvent,
  type MenuItemConstructorOptions,
} from 'electron'
import { join } from 'node:path'
import type { Api, KeyName, Making } from '../shared/api.ts'
import type { Reply } from '../shared/reply.ts'
import { checkCalls } from './check.ts'
import { askBeforeClosing } from './closing.ts'
import * as interview from './interview.ts'
import { damage } from './json.ts'
import { keysAreSaved, lookForKeyring, readKey, saveKey } from './keys.ts'
import { leetcodeCalls, preparedProblem } from './leetcode.ts'
import * as making from './making.ts'
import { isOurs, lockNavigation, PAGE, registerScheme, servePage } from './page.ts'
import { onsiteCalls, pastEntries } from './onsite.ts'
import { packEntries, trustWhatIsThere } from './packs.ts'
import * as personas from './personas.ts'
import { makeFolders, troubles } from './places.ts'
import { practise, progress, progressSoFar } from './progress.ts'
import * as recordings from './recordings.ts'
import { scheduleCalls } from './schedule.ts'
import * as repos from './repos.ts'
import * as resume from './resume.ts'
import { readSettings, saveSettings } from './settings.ts'
import * as themes from './themes.ts'

const CRASHED_AGAIN_MS = 10_000

let window: BrowserWindow | null = null
let crashedAt = 0

// The interview that was going on is saved, and the first page, where it can be graded, comes back. A
// page that is gone again right away would only go on crashing.
async function afterCrash() {
  const again = Date.now() - crashedAt < CRASHED_AGAIN_MS
  crashedAt = Date.now()
  await interview.abandonInterview()
  if (!again && window && !window.isDestroyed()) window.webContents.reload()
}

function createWindow(backgroundColor: string) {
  // A small laptop where everything is made larger has less room than that, and Start is at the bottom.
  const room = screen.getPrimaryDisplay().workAreaSize
  window = new BrowserWindow({
    width: Math.min(1440, room.width),
    height: Math.min(900, room.height),
    minWidth: 700,
    minHeight: 400,
    show: false,
    title: 'Hotseat',
    // A Mac takes it from the app itself.
    icon: join(app.getAppPath(), 'icons', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    backgroundColor,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // The interview goes on while the window is behind another one.
      backgroundThrottling: false,
    },
  })
  window.once('ready-to-show', () => {
    window?.show()
    tellDamage()
  })
  window.webContents.on('render-process-gone', () => void afterCrash())
  askBeforeClosing(window, () => [...making.unfinished(), ...interview.unfinished()])
  personas.askBeforeClosing(window)
  window.on('closed', () => (window = null))
  void window.loadURL(PAGE)
}

const KEY_PAGES: Record<KeyName, string> = {
  anthropic: 'https://platform.claude.com/keys/api-keys',
  elevenlabs: 'https://elevenlabs.io/app/developers/api-keys',
}

const needKey = async (name: KeyName) => {
  const key = await readKey(name)
  if (!key) throw new Error(`The ${name === 'anthropic' ? 'Anthropic' : 'ElevenLabs'} key can no longer be read. Enter it again.`)
  return key
}

const tell = (what: string, value: unknown) => {
  if (window && !window.isDestroyed()) window.webContents.send(what, value)
}
const tellMaking = (now: Making | null) => tell('making', now)
const onUpdate = (update: SessionUpdate) => tell('update', update)

// Said once, as soon as there is a window to say it in.
function tellDamage() {
  if (!window?.isVisible()) return
  for (const detail of damage.splice(0)) void dialog.showMessageBox(window, { type: 'warning', title: 'Hotseat', message: 'A file of Hotseat was damaged', detail })
}

type Calls = Omit<Api, 'session' | 'onUpdate' | 'onMaking' | 'leetcode' | 'schedule' | 'onsite' | 'check'> & { 'session.start': SessionControls['start'] }

const calls: Calls = {
  packs: packEntries,
  personas: personas.personaCards,
  persona: personas.personaToEdit,
  savePersona: personas.saveOwnPersona,
  deletePersona: personas.deletePersona,
  pickPersonaFile: () => personas.pickPersonaFile(window!),
  readPersonaFile: personas.readPersonaFile,
  showPersonasFolder: personas.openPersonasFolder,
  settings: readSettings,
  troubles,
  async saveSettings(settings) {
    await saveSettings(settings)
    await themes.dress(window)
  },
  theme: themes.themeInUse,
  savedThemes: themes.savedThemes,
  async saveTheme(id, theme) {
    const saved = await themes.saveTheme(id, theme)
    await themes.dress(window)
    return saved
  },
  deleteTheme: themes.deleteTheme,
  addThemeFile: () => themes.addThemeFile(window!),
  showThemesFolder: themes.openThemesFolder,
  async hasKeys() {
    const [anthropic, elevenlabs] = await Promise.all([readKey('anthropic'), readKey('elevenlabs')])
    return { anthropic: anthropic !== null, elevenlabs: elevenlabs !== null }
  },
  saveKey,
  showKeyPage: (name) => shell.openExternal(KEY_PAGES[name]),
  modelIds: async () => listModelIds(await needKey('anthropic')),
  voices: async () => listVoices(await needKey('elevenlabs')),
  sampleVoice: async (voiceId) => sampleVoice(await needKey('elevenlabs'), voiceId),
  async chooseFolder() {
    const { canceled, filePaths } = await dialog.showOpenDialog(window!, { properties: ['openDirectory', 'createDirectory'] })
    return canceled ? null : (filePaths[0] ?? null)
  },
  open: (packId, personaId, rematch) =>
    interview.openInterview(packId === null ? () => interview.surprisePack() : () => interview.pickedPack(packId), personaId, rematch, onUpdate),
  cancelOpening: interview.cancelOpening,
  'session.start': interview.startInterview,
  addToRecording: recordings.addTo,
  recording: recordings.read,
  deleteRecording: recordings.remove,
  recordingsSize: recordings.size,
  deleteRecordings: recordings.removeAll,
  report: interview.reportFor,
  rematch: interview.rematchOf,
  pastSessions: pastEntries,
  async showFolder(sessionId) {
    const problem = await shell.openPath(await interview.sessionFolder(sessionId))
    if (problem) throw new Error(`The folder could not be opened. ${problem}`)
  },
  languages: making.languages,
  make: (request) => making.make(request, tellMaking),
  makeFromFiles: (asked) => making.makeFromFiles(asked, tellMaking),
  addRepoLink: repos.addRepoLink,
  addRepoFolder: () => repos.addRepoFolder(window!),
  removeRepo: repos.removeRepo,
  keptResume: resume.keptResume,
  forgetResume: resume.forgetResume,
  making: async () => making.current(),
  dismissMaking: making.dismiss,
  progress,
  progressSoFar,
  practise,
}

const leetcode = leetcodeCalls({
  onListing: (so) => tell('leetcode.listing', so),
  onSignedOut: () => tell('leetcode.signedOut', null),
  open: (which, setup, personaId, rematch) => interview.openInterview(() => preparedProblem(which, setup), personaId, rematch, onUpdate),
})
const schedule = scheduleCalls({ open: (choose, personaId, rematch) => interview.openInterview(choose, personaId, rematch, onUpdate) })
const onsite = onsiteCalls({ onUpdate })
const under = (place: string, inside: object) => Object.entries(inside).map(([name, call]) => [`${place}.${name}`, call] as const)

for (const [name, call] of [...Object.entries(calls), ...under('leetcode', leetcode), ...under('schedule', schedule), ...under('onsite', onsite), ...under('check', checkCalls(needKey))]) {
  ipcMain.handle(name, async (event: IpcMainInvokeEvent, ...args: unknown[]): Promise<Reply> => {
    try {
      if (!isOurs(event.senderFrame?.url ?? '')) throw new Error('Not allowed.')
      return { ok: true, value: await (call as (...args: unknown[]) => Promise<unknown>)(...args) }
    } catch (error) {
      const { path } = error as NodeJS.ErrnoException
      return { ok: false, message: path ? `${path} can't be used. ${fileTrouble(error)}` : error instanceof Error ? error.message : String(error) }
    } finally {
      tellDamage()
    }
  })
}

const LIVE = ['hear', 'edit', 'addFile', 'draw', 'run', 'stopRun', 'played', 'typed', 'ask', 'stopAssistant', 'drafting', 'decide', 'end'] as const

ipcMain.on('session', (event, name: (typeof LIVE)[number], value: any) => {
  if (!isOurs(event.senderFrame?.url ?? '') || !LIVE.includes(name)) return
  // Nobody waits for these, so what goes wrong would come up in a window of the system's, with the interview stuck behind it.
  try {
    interview.controls()?.[name](value)
  } catch (error) {
    onUpdate({ type: 'problem', message: `Something went wrong in Hotseat. ${(error as Error).message}`, fatal: false })
  }
})

ipcMain.on('zone', (event, zone: string) => {
  if (!isOurs(event.senderFrame?.url ?? '')) return
  try {
    // Throws for anything that isn't one.
    process.env.TZ = Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone
  } catch {}
})

registerScheme()
lookForKeyring()
app.setName('Hotseat')
app.setPath('userData', join(app.getPath('appData'), 'Hotseat'))

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore()
    window?.focus()
  })
  app.on('web-contents-created', (_event, contents) => lockNavigation(contents))
  app.on('window-all-closed', () => app.quit())
  // However it is closed, an interview in progress is ended first, which saves it.
  app.on('before-quit', (event) => {
    if (!interview.controls()) return
    event.preventDefault()
    void interview.abandonInterview().finally(() => app.quit())
  })
  // Not awaited here: Electron isn't ready until this module has finished loading.
  void app.whenReady().then(async () => {
    // On a Mac, copy, paste and quit only work through a menu.
    const menu: MenuItemConstructorOptions[] = [{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]
    Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate(menu) : null)
    servePage()
    await makeFolders()
    await trustWhatIsThere(keysAreSaved()).catch(() => {})
    await themes.dress(null)
    createWindow((await themes.themeInUse()).colors.background)
  })
}
