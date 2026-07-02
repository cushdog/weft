import { app, BrowserWindow, ipcMain, shell, Notification } from 'electron'
import * as fs from 'fs'
import { join } from 'path'
import { setupPtys, killAllPtys } from './ptys'
import { setupStore } from './store'
import { setupSys } from './sys'
import { buildMenu } from './menu'
import type { NotifyRequest, WeftFlags } from '../shared/types'

const isDev = !!process.env['ELECTRON_RENDERER_URL']
let win: BrowserWindow | null = null

app.setName('Weft')

const flags: WeftFlags = {
  demo: !!process.env.WEFT_DEMO,
  shot: !!process.env.WEFT_SHOT,
  shotState: process.env.WEFT_SHOT_STATE ?? ''
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 720,
    minHeight: 460,
    show: false,
    backgroundColor: '#151412',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    trafficLightPosition: { x: 18, y: 19 },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      additionalArguments: [
        '--weft-flags=' + Buffer.from(JSON.stringify(flags)).toString('base64')
      ]
    }
  })

  win.on('ready-to-show', () => win?.show())
  win.on('closed', () => {
    win = null
  })

  // Terminal link clicks and window.open land here — push http(s) to the OS browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })

  if (isDev) {
    // Surface renderer warnings/errors on stdout for headless debugging.
    win.webContents.on('console-message' as never, (...args: unknown[]) => {
      const first = args[0] as { level?: unknown; message?: unknown } | undefined
      const level = typeof first?.level === 'string' || typeof first?.level === 'number' ? first.level : args[1]
      const message = first && typeof first === 'object' && 'message' in first ? first.message : args[2]
      const severe = level === 'warning' || level === 'error' || level === 2 || level === 3
      if (severe) console.log(`[renderer:${level}]`, message)
    })
  }
  win.webContents.on('render-process-gone', (_e, details) => {
    console.error('[weft] renderer gone:', details.reason)
  })

  if (isDev) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'] as string)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  setupScreenshot()
}

// Dev-only design QA: WEFT_SHOT=/path.png captures the window and exits.
function setupScreenshot(): void {
  const target = process.env.WEFT_SHOT
  if (!target || !win) return
  let done = false
  const capture = async (): Promise<void> => {
    if (done || !win) return
    done = true
    try {
      const image = await win.webContents.capturePage()
      fs.writeFileSync(target, image.toPNG())
      console.log('[weft] shot saved', target)
    } catch (err) {
      console.error('[weft] shot failed', err)
    }
    if (!process.env.WEFT_SHOT_STAY) app.quit()
  }
  ipcMain.on('app:shot-ready', () => void capture())
  setTimeout(() => void capture(), 9000)
}

app.whenReady().then(() => {
  setupStore()
  setupPtys()
  setupSys()
  buildMenu(() => win)

  ipcMain.on('app:notify', (_e, req: NotifyRequest) => {
    if (!Notification.isSupported()) return
    if (win?.isFocused()) return
    const n = new Notification({ title: req.title, body: req.body })
    n.on('click', () => {
      if (!win) return
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
      win.webContents.send('app:focus-tab', { threadId: req.threadId, tabId: req.tabId })
    })
    n.show()
  })

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => killAllPtys())

app.on('window-all-closed', () => {
  app.quit()
})
