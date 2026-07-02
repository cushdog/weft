import { app, ipcMain } from 'electron'
import * as fs from 'fs'
import * as path from 'path'
import { defaultSettings } from '../shared/types'
import type { LoadedData, PersistedState, Settings } from '../shared/types'

const HISTORY_CAP = 500
const isDemo = !!process.env.WEFT_DEMO

let history: Record<string, string[]> = {}
let historyTimer: NodeJS.Timeout | null = null

function file(name: string): string {
  return path.join(app.getPath('userData'), name)
}

function readJson<T>(name: string, fallback: T): T {
  try {
    const raw = fs.readFileSync(file(name), 'utf8')
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function writeAtomic(name: string, value: unknown): void {
  if (isDemo) return // demo runs never touch real state
  try {
    const target = file(name)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    const tmp = target + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2))
    fs.renameSync(tmp, target)
  } catch (err) {
    console.error(`[weft] failed to write ${name}:`, err)
  }
}

export function setupStore(): void {
  history = readJson<Record<string, string[]>>('history.json', {})

  ipcMain.handle('store:load', (): LoadedData => {
    const state = readJson<PersistedState | null>('state.json', null)
    const settings: Settings = { ...defaultSettings, ...readJson<Partial<Settings>>('settings.json', {}) }
    return { state, settings, history }
  })

  ipcMain.on('store:state', (_e, state: PersistedState) => {
    writeAtomic('state.json', state)
    // Drop history for threads that no longer exist.
    const alive = new Set(state.threads.map((t) => t.id))
    let changed = false
    for (const key of Object.keys(history)) {
      if (!alive.has(key)) {
        delete history[key]
        changed = true
      }
    }
    if (changed) scheduleHistoryWrite()
  })

  ipcMain.on('store:settings', (_e, settings: Settings) => {
    writeAtomic('settings.json', settings)
  })

  ipcMain.on('store:history', (_e, { threadId, command }: { threadId: string; command: string }) => {
    const cmd = command.trim()
    if (!cmd) return
    const arr = history[threadId] ?? (history[threadId] = [])
    if (arr[arr.length - 1] === cmd) return
    arr.push(cmd)
    if (arr.length > HISTORY_CAP) arr.splice(0, arr.length - HISTORY_CAP)
    scheduleHistoryWrite()
  })
}

function scheduleHistoryWrite(): void {
  if (historyTimer) return
  historyTimer = setTimeout(() => {
    historyTimer = null
    writeAtomic('history.json', history)
  }, 800)
}
