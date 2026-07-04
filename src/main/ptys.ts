import { ipcMain } from 'electron'
import type { WebContents } from 'electron'
import * as os from 'os'
import * as fs from 'fs'
import { randomUUID } from 'crypto'
import { createRequire } from 'module'
import type { IPty } from 'node-pty'
import type { PtySpawnRequest, PtySpawnResult } from '../shared/types'
import { ensureIntegrationScripts, integrationFor } from './shell-integration'

// node-pty is a native module; load defensively so a bad build surfaces as a
// readable error in the terminal pane instead of a dead window.
let nodePty: typeof import('node-pty') | null = null
let loadError: string | null = null
try {
  const req = createRequire(__filename)
  nodePty = req('node-pty')
} catch (err) {
  loadError = err instanceof Error ? err.message : String(err)
  console.error('[weft] failed to load node-pty:', loadError)
}

interface PtyRec {
  p: IPty
  wc: WebContents
  buf: string[]
  bufLen: number
  flushTimer: NodeJS.Timeout | null
  pending: number
  paused: boolean
  sawData: boolean
  autoCommand?: string
  autoTimer: NodeJS.Timeout | null
}

const recs = new Map<string, PtyRec>()

// Flow control: stop reading the pty when the renderer is this far behind.
const HIGH_WATER = 512 * 1024
const LOW_WATER = 64 * 1024
const FLUSH_LIMIT = 32 * 1024

function ptyEnv(): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [k, v] of Object.entries(process.env)) {
    if (v === undefined) continue
    if (k.startsWith('npm_') || k.startsWith('VITE_') || k.startsWith('ELECTRON_')) continue
    env[k] = v
  }
  env.TERM = 'xterm-256color'
  env.COLORTERM = 'truecolor'
  env.TERM_PROGRAM = 'Weft'
  env.TERM_PROGRAM_VERSION = '0.1.0'
  return env
}

function defaultShell(): string {
  if (process.env.SHELL) return process.env.SHELL
  return process.platform === 'darwin' ? '/bin/zsh' : '/bin/bash'
}

function flush(id: string): void {
  const rec = recs.get(id)
  if (!rec) return
  if (rec.flushTimer) {
    clearTimeout(rec.flushTimer)
    rec.flushTimer = null
  }
  if (rec.bufLen === 0) return
  const data = rec.buf.join('')
  rec.buf = []
  rec.bufLen = 0
  rec.pending += data.length
  if (!rec.wc.isDestroyed()) rec.wc.send('pty:data', { id, data })
  if (rec.pending > HIGH_WATER && !rec.paused) {
    rec.paused = true
    try {
      rec.p.pause()
    } catch {
      /* pause unsupported — flow control degrades gracefully */
    }
  }
}

export function setupPtys(): void {
  ensureIntegrationScripts()
  ipcMain.handle('pty:spawn', (event, req: PtySpawnRequest): PtySpawnResult => {
    if (!nodePty) {
      return {
        error:
          `node-pty failed to load (${loadError ?? 'unknown'}). ` +
          `Run: npm run rebuild — then restart Weft.`
      }
    }
    const shell = req.shellOverride?.trim() || defaultShell()
    let cwd = req.cwd
    try {
      if (!cwd || !fs.existsSync(cwd)) cwd = os.homedir()
    } catch {
      cwd = os.homedir()
    }
    const integ = integrationFor(shell)
    try {
      const p = nodePty.spawn(shell, integ?.args ?? ['-l'], {
        name: 'xterm-256color',
        cols: Math.max(2, Math.floor(req.cols) || 80),
        rows: Math.max(2, Math.floor(req.rows) || 24),
        cwd,
        env: { ...ptyEnv(), ...(integ?.env ?? {}) }
      })
      const id = randomUUID().slice(0, 13)
      const rec: PtyRec = {
        p,
        wc: event.sender,
        buf: [],
        bufLen: 0,
        flushTimer: null,
        pending: 0,
        paused: false,
        sawData: false,
        autoCommand: req.autoCommand,
        autoTimer: null
      }
      recs.set(id, rec)

      p.onData((data) => {
        rec.buf.push(data)
        rec.bufLen += data.length
        if (!rec.sawData) {
          rec.sawData = true
          // Let the shell finish sourcing rc files before auto-running a command.
          if (rec.autoCommand) {
            const cmd = rec.autoCommand
            rec.autoTimer = setTimeout(() => p.write(cmd + '\r'), 600)
          }
        }
        if (rec.bufLen >= FLUSH_LIMIT) flush(id)
        else if (!rec.flushTimer) rec.flushTimer = setTimeout(() => flush(id), 6)
      })

      p.onExit(({ exitCode }) => {
        flush(id)
        if (rec.autoTimer) clearTimeout(rec.autoTimer)
        if (!rec.wc.isDestroyed()) rec.wc.send('pty:exit', { id, exitCode })
        recs.delete(id)
      })

      return { id, pid: p.pid, integration: integ?.kind ?? null }
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.on('pty:write', (_e, { id, data }: { id: string; data: string }) => {
    recs.get(id)?.p.write(data)
  })

  ipcMain.on('pty:resize', (_e, { id, cols, rows }: { id: string; cols: number; rows: number }) => {
    const rec = recs.get(id)
    if (!rec) return
    const c = Math.max(2, Math.floor(cols))
    const r = Math.max(2, Math.floor(rows))
    try {
      rec.p.resize(c, r)
    } catch {
      /* pty may already be gone */
    }
  })

  ipcMain.on('pty:ack', (_e, { id, n }: { id: string; n: number }) => {
    const rec = recs.get(id)
    if (!rec) return
    rec.pending = Math.max(0, rec.pending - n)
    if (rec.paused && rec.pending < LOW_WATER) {
      rec.paused = false
      try {
        rec.p.resume()
      } catch {
        /* ignore */
      }
    }
  })

  ipcMain.on('pty:kill', (_e, { id }: { id: string }) => {
    killOne(id)
  })
}

function killOne(id: string): void {
  const rec = recs.get(id)
  if (!rec) return
  recs.delete(id)
  if (rec.flushTimer) clearTimeout(rec.flushTimer)
  if (rec.autoTimer) clearTimeout(rec.autoTimer)
  try {
    rec.p.kill()
  } catch {
    /* already dead */
  }
}

export function killAllPtys(): void {
  for (const id of [...recs.keys()]) killOne(id)
}
