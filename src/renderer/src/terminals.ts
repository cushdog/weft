// Terminal registry — owns every xterm instance and its PTY, outside React.
//
// In the weave view the xterm is an invisible engine: it parses the stream,
// tracks the alternate screen, sizes the pty, and encodes keys while a
// command runs; the block flow (blocks.ts + Flow.tsx) is what you see. The
// xterm surface itself only appears on the app stage (alt-screen programs)
// and in the classic fallback view.

import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { SearchAddon } from '@xterm/addon-search'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { Unicode11Addon } from '@xterm/addon-unicode11'
import { WebglAddon } from '@xterm/addon-webgl'
import type { Settings, TabKind } from '../../shared/types'
import * as blocks from './blocks'
import { findTab, paneModeOf, runtimeOf, useStore, visibleTabs } from './store'
import { termFontFamily, xtermTheme } from './themes'
import { demoBlocks } from './demo'

const api = window.weft

interface Rec {
  tabId: string
  kind: TabKind
  term: Terminal
  fit: FitAddon
  search: SearchAddon
  wrapper: HTMLDivElement
  opened: boolean
  opening: boolean
  ptyId: string | null
  pid: number | null
  fitReq: number
  lastOutputAt: number
  busySince: number
  lastViewedAt: number
  lastNotifyAt: number
  attention: boolean
  idleTimer: ReturnType<typeof setTimeout> | null
  busyEndTimer: ReturnType<typeof setTimeout> | null
  integTimer: ReturnType<typeof setTimeout> | null
  tail: string
  webgl: WebglAddon | null
}

const recs = new Map<string, Rec>()
const byPty = new Map<string, Rec>()
const drafts = new Map<string, string>()
const autorun = new Set<string>()
const composerHandlers = new Map<string, { focus(): void; insert(text: string): void }>()

// ---------------------------------------------------------------- activity

export type TabStatus = 'idle' | 'busy' | 'unread' | 'attention'

const activitySubs = new Set<() => void>()
let emitTimer: ReturnType<typeof setTimeout> | null = null

export function subscribeActivity(cb: () => void): () => void {
  activitySubs.add(cb)
  return () => activitySubs.delete(cb)
}

function emitSoon(): void {
  if (emitTimer) return
  emitTimer = setTimeout(() => {
    emitTimer = null
    for (const cb of activitySubs) cb()
  }, 180)
}

function isViewedNow(tabId: string): boolean {
  if (!document.hasFocus()) return false
  const s = useStore.getState()
  const thread = s.threads.find((t) => t.id === s.activeThreadId)
  const v = visibleTabs(thread, s.prevActive)
  return v.left === tabId || v.right === tabId
}

export function statusOf(tabId: string): TabStatus {
  const rec = recs.get(tabId)
  if (!rec) return 'idle'
  if (rec.attention) return 'attention'
  const now = Date.now()
  if (rec.ptyId && now - rec.lastOutputAt < 1600) return 'busy'
  if (rec.lastOutputAt > rec.lastViewedAt && !isViewedNow(tabId)) return 'unread'
  return 'idle'
}

export function markViewed(tabId: string): void {
  const rec = recs.get(tabId)
  if (!rec) return
  rec.lastViewedAt = Date.now()
  if (rec.attention) rec.attention = false
  emitSoon()
}

// ---------------------------------------------------------------- lifecycle

function ensureRec(tabId: string): Rec | null {
  const existing = recs.get(tabId)
  if (existing) return existing
  const s = useStore.getState()
  const found = findTab(s, tabId)
  if (!found) return null
  const term = new Terminal({
    allowProposedApi: true,
    fontFamily: termFontFamily,
    fontSize: s.settings.fontSize,
    fontWeight: '400',
    fontWeightBold: '600',
    lineHeight: 1.3,
    letterSpacing: 0,
    cursorBlink: s.settings.cursorBlink,
    cursorStyle: s.settings.cursorStyle,
    cursorWidth: 2,
    scrollback: s.settings.scrollback,
    theme: xtermTheme(s.settings.theme),
    macOptionIsMeta: false,
    scrollSensitivity: 1
  })
  const wrapper = document.createElement('div')
  wrapper.className = 'term-wrap'
  const rec: Rec = {
    tabId,
    kind: found.tab.kind,
    term,
    fit: new FitAddon(),
    search: new SearchAddon(),
    wrapper,
    opened: false,
    opening: false,
    ptyId: null,
    pid: null,
    fitReq: 0,
    lastOutputAt: 0,
    busySince: 0,
    lastViewedAt: Date.now(),
    lastNotifyAt: 0,
    attention: false,
    idleTimer: null,
    busyEndTimer: null,
    integTimer: null,
    tail: '',
    webgl: null
  }
  recs.set(tabId, rec)
  return rec
}

export function attach(tabId: string, container: HTMLElement): void {
  const rec = ensureRec(tabId)
  if (!rec) return
  if (rec.wrapper.parentElement !== container) {
    rec.wrapper.remove()
    container.appendChild(rec.wrapper)
  }
  if (!rec.opened && !rec.opening) {
    rec.opening = true
    void openRec(rec)
  } else if (rec.opened) {
    fitSoon(tabId)
    rec.term.refresh(0, rec.term.rows - 1)
  }
}

export function detach(tabId: string): void {
  recs.get(tabId)?.wrapper.remove()
}

async function openRec(rec: Rec): Promise<void> {
  await document.fonts.ready
  if (!recs.has(rec.tabId)) return
  if (!rec.wrapper.isConnected) {
    rec.opening = false
    return
  }
  const term = rec.term
  term.open(rec.wrapper)
  term.loadAddon(rec.fit)
  term.loadAddon(rec.search)
  term.loadAddon(new WebLinksAddon((_e, uri) => window.open(uri)))
  try {
    term.loadAddon(new Unicode11Addon())
    term.unicode.activeVersion = '11'
  } catch {
    /* unicode addon optional */
  }
  try {
    // Headless screenshot runs mis-scale the WebGL canvas — DOM renderer there.
    if (navigator.webdriver) throw new Error('webdriver: DOM renderer')
    const webgl = new WebglAddon()
    webgl.onContextLoss(() => {
      webgl.dispose()
      rec.webgl = null
    })
    term.loadAddon(webgl)
    rec.webgl = webgl
  } catch (err) {
    console.warn('[weft] webgl renderer unavailable, using DOM renderer', err)
  }

  blocks.attachTerm(rec.tabId, term)

  term.onData((d) => {
    if (rec.ptyId) api.pty.write(rec.ptyId, d)
  })
  term.onBinary((d) => {
    if (rec.ptyId) api.pty.write(rec.ptyId, d)
  })
  term.onResize(({ cols, rows }) => {
    if (rec.ptyId) api.pty.resize(rec.ptyId, cols, rows)
  })
  term.onTitleChange((t) => {
    if (t && t.length <= 80) useStore.getState().setTabAutoTitle(rec.tabId, t)
  })
  term.onBell(() => {
    if (!isViewedNow(rec.tabId)) {
      rec.attention = true
      emitSoon()
    }
  })
  term.buffer.onBufferChange(() => {
    const alt = term.buffer.active.type === 'alternate'
    useStore.getState().setRuntime(rec.tabId, { alt })
    blocks.onAltChange(rec.tabId, alt)
    // The stage rising hands the app the keys; the stage falling must land
    // you back in the composer — unless a parent command is still streaming,
    // in which case the engine keeps them.
    requestAnimationFrame(() => {
      const s = useStore.getState()
      if (focusedVisibleTab() !== rec.tabId) return
      if (alt) {
        term.focus()
      } else if (paneModeOf(s, rec.tabId) === 'weave') {
        if (runtimeOf(s, rec.tabId).running) term.focus()
        else focusComposer(rec.tabId)
      }
    })
  })
  term.onSelectionChange(() => {
    const s = useStore.getState()
    if (s.settings.copyOnSelect && term.hasSelection()) {
      void navigator.clipboard.writeText(term.getSelection())
    }
  })
  // Let every ⌘-combo pass through to app/menu handlers instead of the pty.
  term.attachCustomKeyEventHandler((ev) => !ev.metaKey)

  // At the weave's prompt the engine surface must never hold focus — any
  // stray focus (restored windows, programmatic .focus()) bounces to the
  // composer. While a command runs the engine legitimately owns the keys.
  term.textarea?.addEventListener('focus', () => {
    const s = useStore.getState()
    const rt = runtimeOf(s, rec.tabId)
    if (paneModeOf(s, rec.tabId) === 'weave' && !rt.running && rt.exited === null) {
      composerHandlers.get(rec.tabId)?.focus()
    }
  })

  rec.wrapper.addEventListener('dragover', (e) => e.preventDefault())
  rec.wrapper.addEventListener('drop', (e) => {
    e.preventDefault()
    const files = e.dataTransfer?.files
    if (!files?.length) return
    const paths: string[] = []
    for (const f of Array.from(files)) {
      try {
        const p = api.sys.pathForFile(f)
        if (p) paths.push(shellQuote(p))
      } catch {
        /* ignore non-file drops */
      }
    }
    if (!paths.length) return
    insertOrWrite(rec.tabId, paths.join(' '))
  })

  rec.opened = true
  rec.opening = false
  fitNow(rec)

  if (api.flags.demo) {
    const demo = demoBlocks(rec.tabId)
    if (demo) {
      useStore.getState().setRuntime(rec.tabId, { integrated: true })
      blocks.seedDemo(rec.tabId, term, demo)
    }
  }
  void spawn(rec)
}

function shellQuote(p: string): string {
  return /[^\w@%+=:,./-]/.test(p) ? `'${p.replace(/'/g, `'\\''`)}'` : p
}

/** Dropped paths and context-menu pastes: composer when it owns input, else pty. */
export function insertOrWrite(tabId: string, text: string): void {
  const s = useStore.getState()
  const rt = runtimeOf(s, tabId)
  const handler = composerHandlers.get(tabId)
  if (paneModeOf(s, tabId) === 'weave' && !rt.running && handler) {
    handler.insert(text)
    handler.focus()
  } else {
    paste(tabId, text)
  }
}

async function spawn(rec: Rec): Promise<void> {
  const s = useStore.getState()
  const found = findTab(s, rec.tabId)
  if (!found) return
  const runClaude = autorun.has(rec.tabId) && found.tab.kind === 'agent'
  autorun.delete(rec.tabId)
  const res = await api.pty.spawn({
    cwd: found.tab.cwd || found.thread.cwd,
    cols: rec.term.cols,
    rows: rec.term.rows,
    kind: found.tab.kind,
    autoCommand: runClaude ? s.settings.claudeCommand : undefined,
    shellOverride: s.settings.shell || undefined
  })
  if (!recs.has(rec.tabId)) {
    if (res.id) api.pty.kill(res.id)
    return
  }
  if (res.error || !res.id) {
    rec.term.write(`\r\n\x1b[31m${res.error ?? 'failed to start shell'}\x1b[0m\r\n`)
    useStore.getState().setRuntime(rec.tabId, { exited: -1 })
    return
  }
  rec.ptyId = res.id
  rec.pid = res.pid ?? null
  byPty.set(res.id, rec)
  useStore.getState().setRuntime(rec.tabId, { exited: null })

  // Integration verdict: unknown shells fall back to classic immediately;
  // hooked shells get a grace period for the first 133;A to arrive.
  if (rec.integTimer) clearTimeout(rec.integTimer)
  if (!res.integration) {
    if (runtimeOf(useStore.getState(), rec.tabId).integrated === null) {
      useStore.getState().setRuntime(rec.tabId, { integrated: false })
    }
  } else {
    rec.integTimer = setTimeout(() => {
      const st = useStore.getState()
      if (runtimeOf(st, rec.tabId).integrated === null) {
        st.setRuntime(rec.tabId, { integrated: false })
      }
    }, 6000)
  }
}

let ipcReady = false
export function initTerminalIpc(): void {
  if (ipcReady) return
  ipcReady = true
  blocks.setTermHooks({
    focusComposer: (tabId) => {
      // A finished command hands focus back — but never steals it from
      // another tab's pane or another surface the user is working in.
      if (focusedVisibleTab() === tabId) focusComposer(tabId)
    },
    refreshCwd: (tabId) => refreshCwd(tabId)
  })
  api.pty.onData(({ id, data }) => {
    const rec = byPty.get(id)
    if (rec) handleData(rec, data)
  })
  api.pty.onExit(({ id, exitCode }) => {
    const rec = byPty.get(id)
    if (!rec) return
    byPty.delete(id)
    rec.ptyId = null
    rec.pid = null
    blocks.onPtyExit(rec.tabId, exitCode)
    useStore.getState().setRuntime(rec.tabId, { exited: exitCode })
    emitSoon()
  })
  window.addEventListener('focus', () => {
    const s = useStore.getState()
    const thread = s.threads.find((t) => t.id === s.activeThreadId)
    const v = visibleTabs(thread, s.prevActive)
    if (v.left) markViewed(v.left)
    if (v.right) markViewed(v.right)
  })
}

function focusedVisibleTab(): string | null {
  const s = useStore.getState()
  const thread = s.threads.find((t) => t.id === s.activeThreadId)
  const v = visibleTabs(thread, s.prevActive)
  return s.focusedPane === 'right' && v.right ? v.right : v.left
}

function handleData(rec: Rec, data: string): void {
  rec.term.write(data, () => {
    if (rec.ptyId) api.pty.ack(rec.ptyId, data.length)
  })
  const now = Date.now()
  if (now - rec.lastOutputAt > 1500) rec.busySince = now
  rec.lastOutputAt = now
  maskHeuristic(rec, data)
  if (rec.kind === 'agent') scheduleIdleCheck(rec)
  if (rec.busyEndTimer) clearTimeout(rec.busyEndTimer)
  rec.busyEndTimer = setTimeout(emitSoon, 1700)
  emitSoon()
}

const MASK_RE = /(password|passphrase|passcode)[^\n]{0,40}$/i

function maskHeuristic(rec: Rec, data: string): void {
  const cleaned = data
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
  if (!cleaned) return
  rec.tail = (rec.tail + cleaned).slice(-240)
  const s = useStore.getState()
  const rt = runtimeOf(s, rec.tabId)
  if (rt.masked) {
    if (cleaned.includes('\n')) s.setRuntime(rec.tabId, { masked: false })
    return
  }
  if (rt.alt) return
  if (MASK_RE.test(rec.tail.trimEnd())) {
    s.setRuntime(rec.tabId, { masked: true })
  }
}

function scheduleIdleCheck(rec: Rec): void {
  if (rec.idleTimer) clearTimeout(rec.idleTimer)
  rec.idleTimer = setTimeout(() => {
    const workedFor = rec.lastOutputAt - rec.busySince
    if (workedFor < 2500) return
    if (!isViewedNow(rec.tabId)) {
      rec.attention = true
      emitSoon()
      maybeNotify(rec)
    }
  }, 4000)
}

function maybeNotify(rec: Rec): void {
  const s = useStore.getState()
  if (!s.settings.notifyOnAgentIdle) return
  if (document.hasFocus() && isViewedNow(rec.tabId)) return
  const now = Date.now()
  if (now - rec.lastNotifyAt < 60_000) return
  rec.lastNotifyAt = now
  const found = findTab(s, rec.tabId)
  if (!found) return
  api.app.notify({
    title: found.thread.name,
    body: 'Claude looks ready for you',
    threadId: found.thread.id,
    tabId: rec.tabId
  })
}

// ---------------------------------------------------------------- commands

export function fitSoon(tabId: string): void {
  const rec = recs.get(tabId)
  if (!rec || !rec.opened) return
  cancelAnimationFrame(rec.fitReq)
  rec.fitReq = requestAnimationFrame(() => fitNow(rec))
}

function fitNow(rec: Rec): void {
  if (!rec.opened) return
  if (rec.wrapper.offsetWidth < 20 || rec.wrapper.offsetHeight < 20) return
  try {
    rec.fit.fit()
  } catch {
    /* transient layout */
  }
}

export function write(tabId: string, data: string): void {
  const rec = recs.get(tabId)
  if (rec?.ptyId) api.pty.write(rec.ptyId, data)
}

/** Run a command from the composer, a re-run, or a starter chip. */
export function runCommand(tabId: string, threadId: string, text: string): void {
  const cmd = text.replace(/\n+$/, '')
  if (!cmd.trim()) return
  blocks.setPendingCommand(tabId, cmd)
  write(tabId, cmd.includes('\n') ? `\x1b[200~${cmd}\x1b[201~\r` : cmd + '\r')
  const s = useStore.getState()
  s.appendHistory(threadId, cmd)
  if (!s.settings.welcomed) s.updateSettings({ welcomed: true })
  setTimeout(() => refreshCwd(tabId), 450)
}

/** ⌃C to the foreground process — the conduit's interrupt. */
export function interrupt(tabId: string): void {
  write(tabId, '\x03')
}

export function clear(tabId: string): void {
  recs.get(tabId)?.term.clear()
}

export function scrollToBottom(tabId: string): void {
  recs.get(tabId)?.term.scrollToBottom()
}

export function focusTerm(tabId: string): void {
  recs.get(tabId)?.term.focus()
}

export function focusComposer(tabId: string): void {
  const s = useStore.getState()
  const rt = runtimeOf(s, tabId)
  if (paneModeOf(s, tabId) !== 'weave' || rt.running) {
    focusTerm(tabId)
    return
  }
  const handler = composerHandlers.get(tabId)
  if (handler) handler.focus()
  else focusTerm(tabId)
}

export function insertToComposer(tabId: string, text: string): boolean {
  const handler = composerHandlers.get(tabId)
  if (!handler) return false
  handler.insert(text)
  return true
}

/** Paste through xterm so bracketed-paste mode is honored. */
export function paste(tabId: string, text: string): void {
  recs.get(tabId)?.term.paste(text)
}

export function registerComposer(
  tabId: string,
  handlers: { focus(): void; insert(text: string): void }
): () => void {
  composerHandlers.set(tabId, handlers)
  return () => {
    if (composerHandlers.get(tabId) === handlers) composerHandlers.delete(tabId)
  }
}

export function markAutorun(tabId: string): void {
  autorun.add(tabId)
}

export function getDraft(tabId: string): string {
  return drafts.get(tabId) ?? ''
}

export function setDraft(tabId: string, draft: string): void {
  if (draft) drafts.set(tabId, draft)
  else drafts.delete(tabId)
}

export function hasSelection(tabId: string): boolean {
  return recs.get(tabId)?.term.hasSelection() ?? false
}

export function getSelectionText(tabId: string): string {
  return recs.get(tabId)?.term.getSelection() ?? ''
}

export function searchOf(tabId: string): SearchAddon | null {
  return recs.get(tabId)?.search ?? null
}

export function pidOf(tabId: string): number | null {
  return recs.get(tabId)?.pid ?? null
}

export function refreshCwd(tabId: string): void {
  const rec = recs.get(tabId)
  if (!rec?.pid) return
  void api.sys.cwd(rec.pid).then((cwd) => {
    if (cwd) useStore.getState().setTabCwd(tabId, cwd)
  })
}

/** Paste text into the thread's agent tab (bracketed, no newline). */
export function writeToAgent(threadId: string, text: string): boolean {
  const s = useStore.getState()
  const thread = s.threads.find((t) => t.id === threadId)
  const agent = thread?.tabs.find((t) => t.kind === 'agent')
  if (!agent) return false
  const rec = recs.get(agent.id)
  if (!rec?.ptyId) return false
  api.pty.write(rec.ptyId, `\x1b[200~${text}\x1b[201~`)
  return true
}

export function agentTabOf(threadId: string): string | null {
  const s = useStore.getState()
  const thread = s.threads.find((t) => t.id === threadId)
  return thread?.tabs.find((t) => t.kind === 'agent')?.id ?? null
}

export function respawn(tabId: string): void {
  const rec = recs.get(tabId)
  if (!rec) return
  if (rec.ptyId) {
    byPty.delete(rec.ptyId)
    api.pty.kill(rec.ptyId)
    rec.ptyId = null
  }
  rec.term.reset()
  rec.tail = ''
  blocks.onRespawn(tabId)
  if (rec.kind === 'agent') autorun.add(tabId)
  useStore.getState().setRuntime(tabId, { exited: null, alt: false, masked: false, integrated: null })
  if (rec.opened) void spawn(rec)
}

export function disposeTab(tabId: string): void {
  const rec = recs.get(tabId)
  if (!rec) return
  recs.delete(tabId)
  drafts.delete(tabId)
  autorun.delete(tabId)
  composerHandlers.delete(tabId)
  blocks.disposeModel(tabId)
  if (rec.idleTimer) clearTimeout(rec.idleTimer)
  if (rec.busyEndTimer) clearTimeout(rec.busyEndTimer)
  if (rec.integTimer) clearTimeout(rec.integTimer)
  cancelAnimationFrame(rec.fitReq)
  if (rec.ptyId) {
    byPty.delete(rec.ptyId)
    api.pty.kill(rec.ptyId)
  }
  try {
    rec.term.dispose()
  } catch {
    /* already disposed */
  }
  rec.wrapper.remove()
  emitSoon()
}

export function applySettings(settings: Settings): void {
  for (const rec of recs.values()) {
    rec.term.options.fontSize = settings.fontSize
    rec.term.options.theme = xtermTheme(settings.theme)
    rec.term.options.cursorBlink = settings.cursorBlink
    rec.term.options.cursorStyle = settings.cursorStyle
    rec.term.options.scrollback = settings.scrollback
    if (rec.opened) fitSoon(rec.tabId)
  }
}
