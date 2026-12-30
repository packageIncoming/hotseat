import { cardOf, listModelIds, listVoices, type SessionControls } from '@hotseat/core'
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, shell, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import type { Api, KeyName, PackEntry } from '../shared/api.ts'
import type { Reply } from '../shared/reply.ts'
import * as interview from './interview.ts'
import { readKey, saveKey } from './keys.ts'
import { isOurs, lockNavigation, PAGE, registerScheme, servePage } from './page.ts'
import { allPacks, styles } from './packs.ts'
import { makeFolders, readSettings, saveSettings } from './settings.ts'

let window: BrowserWindow | null = null

function createWindow() {
  window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    show: false,
    title: 'Hotseat',
    backgroundColor: '#1f1e1d',
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // The interview goes on while the window is behind another one.
      backgroundThrottling: false,
    },
  })
  window.once('ready-to-show', () => window?.show())
  window.webContents.on('render-process-gone', () => void interview.abandonInterview())
  window.on('closed', () => (window = null))
  void window.loadURL(PAGE)
}

const needKey = async (name: KeyName) => {
  const key = await readKey(name)
  if (!key) throw new Error(`The ${name === 'anthropic' ? 'Anthropic' : 'ElevenLabs'} key can no longer be read. Enter it again.`)
  return key
}

type Calls = Omit<Api, 'session' | 'onUpdate'> & { 'session.start': SessionControls['start'] }

const calls: Calls = {
  async packs() {
    return (await allPacks()).map(
      ({ id, loaded }): PackEntry =>
        loaded.ok ? { card: cardOf(loaded.pack), problems: [] } : { card: null, id, problems: loaded.problems },
    )
  },
  styles: async () => (await styles()).map(({ id, name, blurb }) => ({ id, name, blurb })),
  settings: readSettings,
  saveSettings,
  hasKeys: async () => ({
    anthropic: (await readKey('anthropic')) !== null,
    elevenlabs: (await readKey('elevenlabs')) !== null,
  }),
  saveKey,
  modelIds: async () => listModelIds(await needKey('anthropic')),
  voices: async () => listVoices(await needKey('elevenlabs')),
  async chooseFolder() {
    const { canceled, filePaths } = await dialog.showOpenDialog(window!, { properties: ['openDirectory', 'createDirectory'] })
    return canceled ? null : (filePaths[0] ?? null)
  },
  open: (packId, styleId) =>
    interview.openInterview(packId, styleId, (update) => {
      if (window && !window.isDestroyed()) window.webContents.send('update', update)
    }),
  'session.start': interview.startInterview,
  report: interview.reportFor,
  pastSessions: interview.pastSessions,
  async showFolder(sessionId) {
    const problem = await shell.openPath(await interview.sessionFolder(sessionId))
    if (problem) throw new Error(`The folder could not be opened. ${problem}`)
  },
}

for (const [name, call] of Object.entries(calls)) {
  ipcMain.handle(name, async (event: IpcMainInvokeEvent, ...args: unknown[]): Promise<Reply> => {
    try {
      if (!isOurs(event.senderFrame?.url ?? '')) throw new Error('Not allowed.')
      return { ok: true, value: await (call as (...args: unknown[]) => Promise<unknown>)(...args) }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    }
  })
}

const LIVE = ['hear', 'edit', 'addFile', 'run', 'stopRun', 'played', 'typed', 'end'] as const

ipcMain.on('session', (event, name: (typeof LIVE)[number], value: any) => {
  if (!isOurs(event.senderFrame?.url ?? '') || !LIVE.includes(name)) return
  interview.controls()?.[name](value)
})

registerScheme()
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
    nativeTheme.themeSource = 'dark'
    Menu.setApplicationMenu(null)
    servePage()
    await makeFolders()
    createWindow()
  })
}
