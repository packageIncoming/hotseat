import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { Api } from '../shared/api.ts'
import type { Reply } from '../shared/reply.ts'

async function ask(name: string, ...args: unknown[]) {
  const reply: Reply = await ipcRenderer.invoke(name, ...args)
  if (!reply.ok) throw new Error(reply.message)
  return reply.value as any
}

const api: Api = {
  packs: () => ask('packs'),
  styles: () => ask('styles'),
  settings: () => ask('settings'),
  saveSettings: (settings) => ask('saveSettings', settings),
  hasKeys: () => ask('hasKeys'),
  saveKey: (name, value) => ask('saveKey', name, value),
  modelIds: () => ask('modelIds'),
  voices: () => ask('voices'),
  chooseFolder: () => ask('chooseFolder'),
  open: (packId, styleId) => ask('open', packId, styleId),
  session: {
    start: () => ask('session.start'),
    hear: (pcm) => ipcRenderer.send('session', 'hear', pcm),
    edit: (edit) => ipcRenderer.send('session', 'edit', edit),
    addFile: (path) => ipcRenderer.send('session', 'addFile', path),
    run: () => ipcRenderer.send('session', 'run'),
    stopRun: () => ipcRenderer.send('session', 'stopRun'),
    played: (utteranceId) => ipcRenderer.send('session', 'played', utteranceId),
    typed: (typingId) => ipcRenderer.send('session', 'typed', typingId),
    end: () => ipcRenderer.send('session', 'end'),
  },
  onUpdate(listener) {
    const forward = (_event: IpcRendererEvent, update: Parameters<typeof listener>[0]) => listener(update)
    ipcRenderer.on('update', forward)
    return () => ipcRenderer.off('update', forward)
  },
  report: (sessionId) => ask('report', sessionId),
  pastSessions: () => ask('pastSessions'),
  showFolder: (sessionId) => ask('showFolder', sessionId),
}

contextBridge.exposeInMainWorld('hotseat', api)
