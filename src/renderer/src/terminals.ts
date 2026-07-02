// Terminal registry — owns every xterm instance and its PTY, outside React.
// PTY data flows straight into xterm here; React only hears about coarse
// state changes (alt-screen, exit, activity category).

import { Terminal } from '@xterm/xterm'
import type { IMarker } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { SearchAddon } from '@xterm/addon-search'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { Unicode11Addon } from '@xterm/addon-unicode11'
import { WebglAddon } from '@xterm/addon-webgl'
import type { Settings, TabKind } from '../../shared/types'
import { findTab, runtimeOf, useStore, visibleTabs } from './store'
import { termFontFamily, xtermTheme } from './themes'
import { demoTranscript } from './demo'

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
  tail: string
  marks: IMarker[]
  webgl: WebglAddon | null
  overlayReq: number
  cursorHidden: boolean
  gutter: HTMLDivElement | null
  band: HTMLDivElement | null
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

// ---------------------------------------------------------------- live edge
// The composer renders *inside* the terminal at the cursor cell — this block
// tracks where that cell is and keeps the in-terminal ornaments (command
// ticks, live-row band) glued to the buffer as it scrolls.

export interface EdgeInfo {
  /** cursor row is inside the viewport */
  visible: boolean
  /** px offsets of the cursor cell, relative to the term wrapper */
  left: number
  top: number
  cellW: number
  cellH: number
  /** wrapper content size */
  width: number
  height: number
}

const edgeSubs = new Map<string, Set<(e: EdgeInfo) => void>>()

export function subscribeEdge(tabId: string, cb: (e: EdgeInfo) => void): () => void {
  let set = edgeSubs.get(tabId)
  if (!set) {
    set = new Set()
    edgeSubs.set(tabId, set)
  }
  set.add(cb)
  const rec = recs.get(tabId)
  if (rec?.opened) scheduleOverlay(rec)
  return () => {
    edgeSubs.get(tabId)?.delete(cb)
  }
}

export function wrapperEl(tabId: string): HTMLElement | null {
  return recs.get(tabId)?.wrapper ?? null
}

function cellSize(rec: Rec): { w: number; h: number } {
  const core = (
    rec.term as unknown as {
      _core?: { _renderService?: { dimensions?: { css?: { cell?: { width: number; height: number } } } } }
    }
  )._core
  const cell = core?._renderService?.dimensions?.css?.cell
  if (cell && cell.width > 0 && cell.height > 0) return { w: cell.width, h: cell.height }
  const screen = rec.wrapper.querySelector('.xterm-screen')
  if (screen instanceof HTMLElement && rec.term.cols > 0 && rec.term.rows > 0) {
    return { w: screen.clientWidth / rec.term.cols, h: screen.clientHeight / rec.term.rows }
  }
  return { w: 8, h: 17 }
}

function composerMode(rec: Rec): boolean {
  const s = useStore.getState()
  const tab = findTab(s, rec.tabId)?.tab
  const rt = runtimeOf(s, rec.tabId)
  return !!tab?.composerOn && !rt.alt && rt.exited === null
}

function scheduleOverlay(rec: Rec): void {
  if (rec.overlayReq) return
  rec.overlayReq = requestAnimationFrame(() => {
    rec.overlayReq = 0
    updateOverlays(rec)
  })
}

function updateOverlays(rec: Rec): void {
  if (!rec.opened || !rec.wrapper.isConnected) return
  const term = rec.term
  const buf = term.buffer.active
  const alt = buf.type === 'alternate'
  const mode = composerMode(rec)
  const { w: cellW, h: cellH } = cellSize(rec)

  // While the inline prompt owns the edge, the terminal's own cursor retires.
  if (rec.cursorHidden !== mode) {
    rec.cursorHidden = mode
    const base = xtermTheme(useStore.getState().settings.theme)
    term.options.theme = mode ? { ...base, cursor: '#00000000', cursorAccent: '#00000000' } : base
  }

  const viewRow = buf.baseY + buf.cursorY - buf.viewportY
  const visible = viewRow >= 0 && viewRow < term.rows
  const info: EdgeInfo = {
    visible,
    left: buf.cursorX * cellW,
    top: viewRow * cellH,
    cellW,
    cellH,
    width: rec.wrapper.clientWidth,
    height: rec.wrapper.clientHeight
  }
  const subs = edgeSubs.get(rec.tabId)
  if (subs) for (const cb of subs) cb(info)

  // Gutter rail: a tick beside every command you've run — scrollback with bones.
  if (!rec.gutter) {
    rec.gutter = document.createElement('div')
    rec.gutter.className = 'term-gutter'
    rec.wrapper.appendChild(rec.gutter)
  }
  const g = rec.gutter
  if (alt) {
    g.style.display = 'none'
  } else {
    g.style.display = ''
    const vy = buf.viewportY
    const rows = rec.marks.filter((m) => !m.isDisposed && m.line >= vy && m.line < vy + term.rows)
    while (g.children.length > rows.length) g.lastElementChild?.remove()
    while (g.children.length < rows.length) {
      const t = document.createElement('i')
      t.className = 'term-tick'
      g.appendChild(t)
    }
    rows.forEach((m, i) => {
      const el = g.children[i] as HTMLElement
      el.style.top = (m.line - vy) * cellH + (cellH - 12) / 2 + 'px'
    })
  }

  // Live-row band: a faint thread-hue wash marking "now" against history.
  if (!rec.band) {
    rec.band = document.createElement('div')
    rec.band.className = 'term-liverow'
    rec.wrapper.appendChild(rec.band)
  }
  const showBand = mode && visible
  rec.band.style.display = showBand ? '' : 'none'
  if (showBand) {
    rec.band.style.top = viewRow * cellH + 'px'
    rec.band.style.height = cellH + 'px'
  }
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
    tail: '',
    marks: [],
    webgl: null,
    overlayReq: 0,
    cursorHidden: false,
    gutter: null,
    band: null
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
    scheduleOverlay(rec)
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
    useStore.getState().setRuntime(rec.tabId, { alt: term.buffer.active.type === 'alternate' })
  })
  term.onSelectionChange(() => {
    const s = useStore.getState()
    if (s.settings.copyOnSelect && term.hasSelection()) {
      void navigator.clipboard.writeText(term.getSelection())
    }
  })
  // Let every ⌘-combo pass through to app/menu handlers instead of the pty.
  term.attachCustomKeyEventHandler((ev) => !ev.metaKey)

  // In composer mode the terminal surface is read-only — bounce focus to the composer.
  term.textarea?.addEventListener('focus', () => {
    const s = useStore.getState()
    const tab = findTab(s, rec.tabId)?.tab
    const rt = runtimeOf(s, rec.tabId)
    if (tab?.composerOn && !rt.alt && rt.exited === null) {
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
    const text = paths.join(' ')
    const s = useStore.getState()
    const tab = findTab(s, rec.tabId)?.tab
    const rt = runtimeOf(s, rec.tabId)
    const handler = composerHandlers.get(rec.tabId)
    if (tab?.composerOn && !rt.alt && handler) {
      handler.insert(text)
      handler.focus()
    } else if (rec.ptyId) {
      api.pty.write(rec.ptyId, text)
    }
  })

  // Live-edge bookkeeping: any paint, scroll, or cursor move can shift the
  // prompt overlay, the gutter ticks, and the live-row band.
  term.onRender(() => scheduleOverlay(rec))
  term.onScroll(() => scheduleOverlay(rec))
  term.onCursorMove(() => scheduleOverlay(rec))
  term.onResize(() => scheduleOverlay(rec))

  rec.opened = true
  rec.opening = false
  fitNow(rec)
  scheduleOverlay(rec)

  if (api.flags.demo) {
    const demo = demoTranscript(rec.tabId)
    if (demo) {
      term.write(demo, () => {
        // Seed gutter ticks at the transcript's prompt lines for design QA.
        const rows = demo.split('\r\n')
        rows.forEach((line, i) => {
          if (!line.includes('❯')) return
          const m = term.registerMarker(i - (rows.length - 1))
          if (m) rec.marks.push(m)
        })
        scheduleOverlay(rec)
      })
    }
  }
  void spawn(rec)
}

function shellQuote(p: string): string {
  return /[^\w@%+=:,./-]/.test(p) ? `'${p.replace(/'/g, `'\\''`)}'` : p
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
}

let ipcReady = false
export function initTerminalIpc(): void {
  if (ipcReady) return
  ipcReady = true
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
  // Composer toggles / alt-screen / exit all change what the live edge shows.
  useStore.subscribe(() => {
    for (const rec of recs.values()) {
      if (rec.opened && rec.wrapper.isConnected) scheduleOverlay(rec)
    }
  })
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

export function markCommand(tabId: string): void {
  const rec = recs.get(tabId)
  if (!rec?.opened) return
  const marker = rec.term.registerMarker(0)
  if (marker) rec.marks.push(marker)
  rec.marks = rec.marks.filter((m) => !m.isDisposed).slice(-200)
}

export function jump(tabId: string, dir: -1 | 1): void {
  const rec = recs.get(tabId)
  if (!rec?.opened) return
  const lines = rec.marks
    .filter((m) => !m.isDisposed && m.line >= 0)
    .map((m) => m.line)
    .sort((a, b) => a - b)
  const cur = rec.term.buffer.active.viewportY
  if (dir < 0) {
    const target = [...lines].reverse().find((l) => l < cur)
    if (target !== undefined) rec.term.scrollToLine(target)
    else if (lines[0] !== undefined) rec.term.scrollToLine(lines[0])
  } else {
    const target = lines.find((l) => l > cur)
    if (target !== undefined) rec.term.scrollToLine(target)
    else rec.term.scrollToBottom()
  }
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
  rec.marks = []
  rec.tail = ''
  if (rec.kind === 'agent') autorun.add(tabId)
  useStore.getState().setRuntime(tabId, { exited: null, alt: false, masked: false })
  if (rec.opened) void spawn(rec)
}

export function disposeTab(tabId: string): void {
  const rec = recs.get(tabId)
  if (!rec) return
  recs.delete(tabId)
  drafts.delete(tabId)
  autorun.delete(tabId)
  composerHandlers.delete(tabId)
  if (rec.idleTimer) clearTimeout(rec.idleTimer)
  if (rec.busyEndTimer) clearTimeout(rec.busyEndTimer)
  cancelAnimationFrame(rec.fitReq)
  cancelAnimationFrame(rec.overlayReq)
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
    rec.cursorHidden = false // let the overlay pass re-hide it on the new theme
    rec.term.options.cursorBlink = settings.cursorBlink
    rec.term.options.cursorStyle = settings.cursorStyle
    rec.term.options.scrollback = settings.scrollback
    if (rec.opened) {
      fitSoon(rec.tabId)
      scheduleOverlay(rec)
    }
  }
}
