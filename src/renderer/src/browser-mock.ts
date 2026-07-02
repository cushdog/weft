// Browser harness: when the renderer runs in a plain browser (design QA,
// Playwright screenshots) there is no preload bridge, so install a mock
// window.weft that serves the demo fixtures and a tiny fake shell.
// In Electron window.weft already exists and this module is a no-op.

import type { DirEntry, PtyDataEvent, PtyExitEvent, PtySpawnResult, WeftApi } from '../../shared/types'
import { defaultSettings } from '../../shared/types'

const HOME = '/Users/tyler'

function installMock(): void {
  const params = new URLSearchParams(location.search)

  const dataSubs = new Set<(e: PtyDataEvent) => void>()
  const exitSubs = new Set<(e: PtyExitEvent) => void>()
  const emit = (id: string, data: string): void => {
    for (const cb of dataSubs) cb({ id, data })
  }

  const PROMPT = '\x1b[2m~/dev/shop\x1b[0m \x1b[33m❯\x1b[0m '
  let nextId = 1
  const linebuf = new Map<string, string>()

  // A toy line-discipline: echo typing, answer Enter with a fresh prompt.
  const handleWrite = (id: string, data: string): void => {
    const clean = data.replace(/\x1b\[20[01]~/g, '')
    let buf = linebuf.get(id) ?? ''
    let out = ''
    for (const ch of clean) {
      if (ch === '\r') {
        out += '\r\n'
        if (buf.trim() === 'clear') out += '\x1b[2J\x1b[H'
        else if (buf.trim()) out += `\x1b[2mmock shell — ran:\x1b[0m ${buf.trim()}\r\n`
        out += PROMPT
        buf = ''
      } else if (ch === '\x7f') {
        if (buf) {
          buf = buf.slice(0, -1)
          out += '\b \b'
        }
      } else if (ch === '\x03') {
        out += '^C\r\n' + PROMPT
        buf = ''
      } else if (ch >= ' ') {
        buf += ch
        out += ch
      }
    }
    linebuf.set(id, buf)
    if (out) setTimeout(() => emit(id, out), 4)
  }

  const fakeDir: DirEntry[] = [
    { name: 'src', isDir: true },
    { name: 'public', isDir: true },
    { name: 'package.json', isDir: false },
    { name: 'vite.config.ts', isDir: false },
    { name: 'README.md', isDir: false }
  ]

  const api: WeftApi = {
    platform: 'darwin',
    flags: { demo: true, shot: false, shotState: params.get('state') ?? '' },
    pty: {
      spawn: async (): Promise<PtySpawnResult> => ({ id: 'mock-' + nextId++, pid: 1000 + nextId }),
      write: (id, data) => handleWrite(id, data),
      resize: () => {},
      kill: () => {},
      ack: () => {},
      onData: (cb) => {
        dataSubs.add(cb)
        return () => dataSubs.delete(cb)
      },
      onExit: (cb) => {
        exitSubs.add(cb)
        return () => exitSubs.delete(cb)
      }
    },
    sys: {
      cwd: async () => null,
      readDir: async () => fakeDir,
      home: async () => HOME,
      pathForFile: () => ''
    },
    store: {
      load: async () => ({ state: null, settings: defaultSettings, history: {} }),
      saveState: () => {},
      saveSettings: () => {},
      appendHistory: () => {}
    },
    app: {
      onMenu: () => () => {},
      onFocusTab: () => () => {},
      notify: () => {},
      shotReady: () => {}
    }
  }

  window.weft = api
}

if (!window.weft) installMock()
