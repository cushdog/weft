// Browser harness: when the renderer runs in a plain browser (design QA,
// Playwright screenshots) there is no preload bridge, so install a mock
// window.weft with a tiny fake shell that speaks the same OSC 133/7/7770
// protocol as the real hooks — blocks, live canvases, the stage and the
// conduit can all be exercised without a pty.
//
//   ls · git status · fail · long <n> · sleep <s> · claude (repainting ink
//   UI, q quits) · vim (alt screen, q quits) · anything else echoes.
//
// In Electron window.weft already exists and this module is a no-op.

import type { DirEntry, PtyDataEvent, PtyExitEvent, PtySpawnResult, WeftApi } from '../../shared/types'
import { defaultSettings } from '../../shared/types'

const HOME = '/Users/tyler'
const CWD = '/Users/tyler/dev/shop'

const ESC = '\x1b'
const osc = (s: string): string => `${ESC}]${s}\x07`
const A = osc('133;A')
const B = osc('133;B')
const C = osc('133;C')
const D = (code: number): string => osc(`133;D;${code}`)
const CWD7 = osc(`7;file://mock${CWD}`)
const cmdMark = (cmd: string): string => osc(`7770;C;${btoa(cmd)}`)

const R = '\x1b[0m'
const dim = (s: string): string => `\x1b[2m${s}${R}`
const bold = (s: string): string => `\x1b[1m${s}${R}`
const red = (s: string): string => `\x1b[31m${s}${R}`
const green = (s: string): string => `\x1b[32m${s}${R}`
const yellow = (s: string): string => `\x1b[33m${s}${R}`
const cyan = (s: string): string => `\x1b[36m${s}${R}`

const PROMPT = A + dim('~/dev/shop') + ' ' + yellow('❯') + ' ' + B

interface Sess {
  buf: string
  app: 'claude' | 'vim' | null
  claudeInput: string
  claudeTick: number
  timer: ReturnType<typeof setInterval> | null
  sleepTimer: ReturnType<typeof setTimeout> | null
}

function installMock(): void {
  const params = new URLSearchParams(location.search)

  const dataSubs = new Set<(e: PtyDataEvent) => void>()
  const exitSubs = new Set<(e: PtyExitEvent) => void>()
  const emit = (id: string, data: string): void => {
    setTimeout(() => {
      for (const cb of dataSubs) cb({ id, data })
    }, 4)
  }

  let nextId = 1
  const sessions = new Map<string, Sess>()

  const sess = (id: string): Sess => {
    let s = sessions.get(id)
    if (!s) {
      s = { buf: '', app: null, claudeInput: '', claudeTick: 0, timer: null, sleepTimer: null }
      sessions.set(id, s)
    }
    return s
  }

  // ---------------------------------------------------------- fake claude
  // An ink-style UI that repaints in the main buffer: proves the live
  // canvas renders in-place redraws, and that exit returns the composer.

  const SPIN = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧']
  const CLAUDE_ROWS = 7

  function claudeFrame(s: Sess, first: boolean): string {
    const up = first ? '' : `${ESC}[${CLAUDE_ROWS}A`
    const spin = SPIN[s.claudeTick % SPIN.length]
    const verbs = ['Reading PaymentSheet.tsx…', 'Tracing the charge path…', 'Writing useIdempotencyKey.ts…', 'Running vitest…']
    const verb = verbs[Math.floor(s.claudeTick / 6) % verbs.length]
    const el = `${ESC}[2K`
    return (
      up +
      `${el}${yellow('✳')} ${bold('Claude Code')} ${dim('· ~/dev/shop · claude-fable-5')}\r\n` +
      `${el}\r\n` +
      `${el}${yellow(spin)} ${verb} ${dim('(' + (s.claudeTick * 0.3).toFixed(1) + 's · esc to interrupt)')}\r\n` +
      `${el}\r\n` +
      `${el}${dim('╭──────────────────────────────────────────────╮')}\r\n` +
      `${el}${dim('│')} ${bold('❯')} ${s.claudeInput}${dim('█')}\r\n` +
      `${el}${dim('╰── q to quit the mock ────────────────────────╯')}\r\n`
    )
  }

  function startClaude(id: string, s: Sess): string {
    s.app = 'claude'
    s.claudeTick = 0
    s.claudeInput = ''
    s.timer = setInterval(() => {
      s.claudeTick++
      emit(id, claudeFrame(s, false))
    }, 300)
    return claudeFrame(s, true)
  }

  function stopClaude(s: Sess): string {
    if (s.timer) clearInterval(s.timer)
    s.timer = null
    s.app = null
    return `\r\n${green('✓')} mock claude session over\r\n` + D(0) + PROMPT
  }

  // ------------------------------------------------------------- fake vim
  // Enters the alternate screen so the stage takes over.

  function startVim(s: Sess): string {
    s.app = 'vim'
    let body = `${ESC}[?1049h${ESC}[2J${ESC}[H`
    body += `${bold(' mock vim — the app stage owns this grid')}\r\n`
    body += '\r\n  This is the alternate screen. The weave has stepped back;'
    body += '\r\n  the real terminal grid is on stage in its designed frame.'
    body += '\r\n\r\n  Press q to quit — you will land back in the composer.\r\n'
    for (let i = 0; i < 12; i++) body += `\r\n${cyan('~')}`
    return body
  }

  function stopVim(s: Sess): string {
    s.app = null
    return `${ESC}[?1049l` + D(0) + PROMPT
  }

  // ------------------------------------------------------------- commands

  function run(id: string, s: Sess, cmd: string): string {
    const out = (body: string, code = 0): string => C + body + D(code) + PROMPT
    const [head, ...rest] = cmd.split(/\s+/)
    switch (head) {
      case 'ls':
        return out(
          `${cyan('node_modules')}  ${cyan('public')}  ${cyan('src')}  package.json  README.md  vite.config.ts\r\n`
        )
      case 'git':
        return out(
          cyan('## feat/payment-retry') +
            '\r\n' +
            ` ${red('M')} src/checkout/PaymentSheet.tsx\r\n` +
            `${green('A')}  src/checkout/useIdempotencyKey.ts\r\n`
        )
      case 'fail':
        return out(`${red('error:')} the mock failed on purpose\r\n${dim('try: ls · long 200 · claude · vim')}\r\n`, 1)
      case 'long': {
        const n = Math.min(2000, parseInt(rest[0] ?? '120', 10) || 120)
        let body = ''
        for (let i = 1; i <= n; i++) {
          body += `${dim(String(i).padStart(4))}  log line ${i}${i % 17 === 0 ? '  ' + yellow('warn: mirror slow') : ''}\r\n`
        }
        return out(body)
      }
      case 'sleep': {
        const secs = Math.min(30, parseFloat(rest[0] ?? '3') || 3)
        s.sleepTimer = setTimeout(() => {
          emit(id, `${dim('…woke after ' + secs + 's')}\r\n` + D(0) + PROMPT)
        }, secs * 1000)
        return C + `${dim('sleeping ' + secs + 's — watch the conduit…')}\r\n`
      }
      case 'claude':
        return C + startClaude(id, s)
      case 'vim':
        return C + startVim(s)
      case 'clear':
        return `${ESC}[2J${ESC}[H` + D(0) + PROMPT
      case '':
        return PROMPT
      default:
        return out(`${dim('mock shell — ran:')} ${cmd}\r\n`)
    }
  }

  // A toy line-discipline speaking the weft OSC protocol.
  const handleWrite = (id: string, data: string): void => {
    const s = sess(id)
    const clean = data.replace(/\x1b\[20[01]~/g, '')

    if (s.app === 'claude') {
      for (const ch of clean) {
        if (ch === 'q' || ch === '\x03') {
          emit(id, stopClaude(s))
          return
        }
        if (ch === '\r') s.claudeInput = ''
        else if (ch === '\x7f') s.claudeInput = s.claudeInput.slice(0, -1)
        else if (ch >= ' ') s.claudeInput += ch
      }
      emit(id, claudeFrame(s, false))
      return
    }
    if (s.app === 'vim') {
      if (clean.includes('q') || clean.includes('\x03')) emit(id, stopVim(s))
      return
    }

    let outAcc = ''
    for (const ch of clean) {
      if (ch === '\r') {
        const cmd = s.buf.trim()
        s.buf = ''
        outAcc += '\r\n' + (cmd ? cmdMark(cmd) : '') + run(id, s, cmd)
      } else if (ch === '\x7f') {
        if (s.buf) {
          s.buf = s.buf.slice(0, -1)
          outAcc += '\b \b'
        }
      } else if (ch === '\x03') {
        outAcc += '^C\r\n' + PROMPT
        s.buf = ''
      } else if (ch >= ' ') {
        s.buf += ch
        outAcc += ch
      }
    }
    if (outAcc) emit(id, outAcc)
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
      spawn: async (): Promise<PtySpawnResult> => {
        const id = 'mock-' + nextId++
        emit(id, CWD7 + PROMPT)
        return { id, pid: 1000 + nextId, integration: 'zsh' }
      },
      write: (id, data) => handleWrite(id, data),
      resize: () => {},
      kill: (id) => {
        const s = sessions.get(id)
        if (s?.timer) clearInterval(s.timer)
        if (s?.sleepTimer) clearTimeout(s.sleepTimer)
        sessions.delete(id)
      },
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
