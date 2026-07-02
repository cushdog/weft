import { ipcMain } from 'electron'
import { execFile } from 'child_process'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import type { DirEntry } from '../shared/types'

const cwdCache = new Map<number, { value: string | null; at: number }>()
const CWD_TTL = 1500

function lsofCwd(pid: number): Promise<string | null> {
  return new Promise((resolve) => {
    const bin = fs.existsSync('/usr/sbin/lsof') ? '/usr/sbin/lsof' : 'lsof'
    execFile(bin, ['-a', '-p', String(pid), '-d', 'cwd', '-F', 'n'], { timeout: 2500 }, (err, stdout) => {
      if (err || !stdout) return resolve(null)
      for (const line of stdout.split('\n')) {
        if (line.startsWith('n')) return resolve(line.slice(1).trim() || null)
      }
      resolve(null)
    })
  })
}

async function getCwd(pid: number): Promise<string | null> {
  const hit = cwdCache.get(pid)
  const now = Date.now()
  if (hit && now - hit.at < CWD_TTL) return hit.value
  let value: string | null = null
  try {
    if (process.platform === 'linux') {
      value = await fs.promises.readlink(`/proc/${pid}/cwd`)
    } else if (process.platform === 'darwin') {
      value = await lsofCwd(pid)
    }
  } catch {
    value = null
  }
  cwdCache.set(pid, { value, at: now })
  return value
}

function expandHome(p: string): string {
  if (p === '~') return os.homedir()
  if (p.startsWith('~/')) return path.join(os.homedir(), p.slice(2))
  return p
}

export function setupSys(): void {
  ipcMain.handle('sys:cwd', (_e, pid: number) => getCwd(pid))

  ipcMain.handle('sys:home', () => os.homedir())

  ipcMain.handle('sys:readdir', async (_e, dir: string): Promise<DirEntry[]> => {
    try {
      const target = expandHome(dir)
      const entries = await fs.promises.readdir(target, { withFileTypes: true })
      return entries.slice(0, 500).map((e) => ({ name: e.name, isDir: e.isDirectory() }))
    } catch {
      return []
    }
  })
}
