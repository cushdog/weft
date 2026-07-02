import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  FocusTabEvent,
  LoadedData,
  NotifyRequest,
  PersistedState,
  PtyDataEvent,
  PtyExitEvent,
  PtySpawnRequest,
  PtySpawnResult,
  Settings,
  WeftApi,
  WeftFlags
} from '../shared/types'

function readFlags(): WeftFlags {
  const fallback: WeftFlags = { demo: false, shot: false, shotState: '' }
  try {
    const arg = process.argv.find((a) => a.startsWith('--weft-flags='))
    if (!arg) return fallback
    return { ...fallback, ...JSON.parse(Buffer.from(arg.slice('--weft-flags='.length), 'base64').toString('utf8')) }
  } catch {
    return fallback
  }
}

function listen<T>(channel: string) {
  return (cb: (payload: T) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, payload: T): void => cb(payload)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.off(channel, handler)
  }
}

const api: WeftApi = {
  platform: process.platform,
  flags: readFlags(),
  pty: {
    spawn: (req: PtySpawnRequest): Promise<PtySpawnResult> => ipcRenderer.invoke('pty:spawn', req),
    write: (id, data) => ipcRenderer.send('pty:write', { id, data }),
    resize: (id, cols, rows) => ipcRenderer.send('pty:resize', { id, cols, rows }),
    kill: (id) => ipcRenderer.send('pty:kill', { id }),
    ack: (id, n) => ipcRenderer.send('pty:ack', { id, n }),
    onData: listen<PtyDataEvent>('pty:data'),
    onExit: listen<PtyExitEvent>('pty:exit')
  },
  sys: {
    cwd: (pid) => ipcRenderer.invoke('sys:cwd', pid),
    readDir: (dir) => ipcRenderer.invoke('sys:readdir', dir),
    home: () => ipcRenderer.invoke('sys:home'),
    pathForFile: (file) => webUtils.getPathForFile(file as File)
  },
  store: {
    load: (): Promise<LoadedData> => ipcRenderer.invoke('store:load'),
    saveState: (s: PersistedState) => ipcRenderer.send('store:state', s),
    saveSettings: (s: Settings) => ipcRenderer.send('store:settings', s),
    appendHistory: (threadId, command) => ipcRenderer.send('store:history', { threadId, command })
  },
  app: {
    onMenu: listen<string>('menu'),
    onFocusTab: listen<FocusTabEvent>('app:focus-tab'),
    notify: (req: NotifyRequest) => ipcRenderer.send('app:notify', req),
    shotReady: () => ipcRenderer.send('app:shot-ready')
  }
}

contextBridge.exposeInMainWorld('weft', api)
