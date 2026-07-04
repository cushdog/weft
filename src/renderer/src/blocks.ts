// The block engine — weaves the pty stream into structured command blocks.
//
// Each tab's xterm stays the parsing/encoding engine (an invisible underlay);
// this module listens to the OSC 133/7/7770 marks its shell integration
// emits, snapshots styled lines out of the buffer at command boundaries, and
// re-reads the live region while a command runs so self-redrawing programs
// (spinners, progress bars, ink UIs like Claude Code) render correctly.
//
// Like terminals.ts, it lives outside React: components subscribe to coarse
// version counters via useSyncExternalStore. Finished-block data is immutable.

import type { IBufferCell, IMarker, Terminal } from '@xterm/xterm'
import { findTab, useStore } from './store'

// ------------------------------------------------------------ data model

export const ST_BOLD = 1
export const ST_DIM = 2
export const ST_ITALIC = 4
export const ST_UNDER = 8
export const ST_INVERSE = 16
export const ST_STRIKE = 32

/** One style run. fg/bg: -1 default · 0-255 palette index · RGB | (1<<24). */
export interface Seg {
  t: string
  fg: number
  bg: number
  st: number
}

export interface BlockLine {
  segs: Seg[]
}

export type BlockKind = 'cmd' | 'app' | 'note'

export interface CmdBlock {
  id: number
  kind: BlockKind
  /** the command line (or note text for kind 'note') */
  cmd: string
  cwd: string
  startedAt: number
  endedAt: number | null
  exit: number | null
  lines: BlockLine[]
  /** earlier lines dropped by the cap */
  hiddenLines: number
  /** the command entered the alternate screen at some point */
  usedAlt: boolean
  noteTone?: 'ok' | 'danger' | 'info'
}

export interface LiveCursor {
  row: number
  col: number
}

const MAX_BLOCK_LINES = 3000
const MAX_BLOCKS = 240
const LIVE_WINDOW = 400

// ------------------------------------------------------------ per-tab model

export interface FlowControls {
  nav(dir: -1 | 1): void
  scrollToLive(): void
  scrollToBlock(id: number, flash?: boolean): void
}

interface Model {
  tabId: string
  term: Terminal | null
  blocks: CmdBlock[]
  live: CmdBlock | null
  liveMarker: IMarker | null
  liveCursor: LiveCursor | null
  liveHidden: number
  pendingCmd: string | null
  shellCmd: string | null
  stageStartedAt: number
  blocksVersion: number
  liveVersion: number
  liveRaf: number
  blockSubs: Set<() => void>
  liveSubs: Set<() => void>
  blocksSnap: { blocks: CmdBlock[]; version: number }
  liveSnap: { live: CmdBlock | null; cursor: LiveCursor | null; hidden: number; version: number }
  flow: FlowControls | null
}

export interface TermHooks {
  focusComposer(tabId: string): void
  refreshCwd(tabId: string): void
}

let hooks: TermHooks = { focusComposer: () => {}, refreshCwd: () => {} }

export function setTermHooks(h: TermHooks): void {
  hooks = h
}

const models = new Map<string, Model>()
let blockSeq = 1

function ensure(tabId: string): Model {
  let m = models.get(tabId)
  if (m) return m
  m = {
    tabId,
    term: null,
    blocks: [],
    live: null,
    liveMarker: null,
    liveCursor: null,
    liveHidden: 0,
    pendingCmd: null,
    shellCmd: null,
    stageStartedAt: 0,
    blocksVersion: 0,
    liveVersion: 0,
    liveRaf: 0,
    blockSubs: new Set(),
    liveSubs: new Set(),
    blocksSnap: { blocks: [], version: 0 },
    liveSnap: { live: null, cursor: null, hidden: 0, version: 0 },
    flow: null
  }
  models.set(tabId, m)
  return m
}

function notifyBlocks(m: Model): void {
  m.blocksVersion++
  m.blocksSnap = { blocks: m.blocks, version: m.blocksVersion }
  for (const cb of m.blockSubs) cb()
}

function notifyLive(m: Model): void {
  m.liveVersion++
  m.liveSnap = { live: m.live, cursor: m.liveCursor, hidden: m.liveHidden, version: m.liveVersion }
  for (const cb of m.liveSubs) cb()
}

// ------------------------------------------------------------ subscriptions

export function subscribeBlocks(tabId: string, cb: () => void): () => void {
  const m = ensure(tabId)
  m.blockSubs.add(cb)
  return () => m.blockSubs.delete(cb)
}

export function getBlocksSnapshot(tabId: string): { blocks: CmdBlock[]; version: number } {
  return ensure(tabId).blocksSnap
}

export function subscribeLive(tabId: string, cb: () => void): () => void {
  const m = ensure(tabId)
  m.liveSubs.add(cb)
  return () => m.liveSubs.delete(cb)
}

export function getLiveSnapshot(tabId: string): {
  live: CmdBlock | null
  cursor: LiveCursor | null
  hidden: number
  version: number
} {
  return ensure(tabId).liveSnap
}

export function isRunning(tabId: string): boolean {
  return ensure(tabId).live !== null
}

export function registerFlow(tabId: string, controls: FlowControls): () => void {
  const m = ensure(tabId)
  m.flow = controls
  return () => {
    if (m.flow === controls) m.flow = null
  }
}

export function flowNav(tabId: string, dir: -1 | 1): void {
  models.get(tabId)?.flow?.nav(dir)
}

export function flowScrollToBlock(tabId: string, id: number, flash?: boolean): void {
  models.get(tabId)?.flow?.scrollToBlock(id, flash)
}

// ------------------------------------------------------------ line extraction

function cellStyle(cell: IBufferCell): { fg: number; bg: number; st: number } {
  const fg = cell.isFgDefault() ? -1 : cell.isFgRGB() ? (1 << 24) | cell.getFgColor() : cell.getFgColor()
  const bg = cell.isBgDefault() ? -1 : cell.isBgRGB() ? (1 << 24) | cell.getBgColor() : cell.getBgColor()
  const st =
    (cell.isBold() ? ST_BOLD : 0) |
    (cell.isDim() ? ST_DIM : 0) |
    (cell.isItalic() ? ST_ITALIC : 0) |
    (cell.isUnderline() ? ST_UNDER : 0) |
    (cell.isInverse() ? ST_INVERSE : 0) |
    (cell.isStrikethrough() ? ST_STRIKE : 0)
  return { fg, bg, st }
}

/** Extract rows [start, end) as styled lines; wrapped rows merge into one. */
function extractLines(term: Terminal, start: number, end: number, unwrap: boolean): BlockLine[] {
  const buf = term.buffer.active
  const cell = buf.getNullCell()
  const out: BlockLine[] = []
  for (let y = Math.max(0, start); y < end; y++) {
    const line = buf.getLine(y)
    if (!line) break
    const segs: Seg[] = []
    let cur: Seg | null = null
    for (let x = 0; x < line.length; x++) {
      line.getCell(x, cell)
      if (cell.getWidth() === 0) continue // continuation of a wide glyph
      const ch = cell.getChars() || ' '
      const { fg, bg, st } = cellStyle(cell)
      if (cur && cur.fg === fg && cur.bg === bg && cur.st === st) {
        cur.t += ch
      } else {
        cur = { t: ch, fg, bg, st }
        segs.push(cur)
      }
    }
    // Right-trim plain trailing whitespace so selection/copy stay clean.
    while (segs.length) {
      const last = segs[segs.length - 1]
      if (last.bg === -1 && !(last.st & ST_INVERSE) && last.t.trim() === '') segs.pop()
      else {
        if (last.bg === -1 && !(last.st & ST_INVERSE)) last.t = last.t.replace(/\s+$/, '')
        break
      }
    }
    if (unwrap && line.isWrapped && out.length) {
      out[out.length - 1].segs.push(...segs)
    } else {
      out.push({ segs })
    }
  }
  return out
}

function stripTrailingEmpty(lines: BlockLine[]): void {
  while (lines.length && lines[lines.length - 1].segs.length === 0) lines.pop()
}

export function lineText(line: BlockLine): string {
  return line.segs.map((s) => s.t).join('')
}

export function blockText(block: CmdBlock): string {
  return block.lines.map(lineText).join('\n')
}

// ------------------------------------------------------------ lifecycle

/** Wire a tab's terminal into the engine. Called once per xterm open. */
export function attachTerm(tabId: string, term: Terminal): void {
  const m = ensure(tabId)
  m.term = term
  term.parser.registerOscHandler(133, (data) => {
    handle133(m, data)
    return true
  })
  term.parser.registerOscHandler(7, (data) => {
    handleCwd(m, data)
    return true
  })
  term.parser.registerOscHandler(7770, (data) => {
    handle7770(m, data)
    return true
  })
  term.onRender(() => {
    if (m.live) scheduleLiveTick(m)
  })
}

function handle133(m: Model, data: string): void {
  const kind = data[0]
  if (kind === 'A') {
    const s = useStore.getState()
    const rt = s.runtime[m.tabId]
    if (!rt || rt.integrated !== true) s.setRuntime(m.tabId, { integrated: true })
    // A prompt without a preceding D (rare, e.g. hand-rolled PROMPT_COMMAND
    // orderings) still means the command is over — close the block leniently.
    if (m.live) finalizeLive(m, null)
  } else if (kind === 'C') {
    startLive(m)
  } else if (kind === 'D') {
    const code = data.length > 2 ? Number(data.slice(2)) : NaN
    finalizeLive(m, Number.isFinite(code) ? code : null)
  }
  // 'B' (prompt end) is emitted by the hooks but unused: prompt regions are
  // never rendered, so only the C/D boundaries matter here.
}

function handleCwd(m: Model, data: string): void {
  // OSC 7 payload: file://host/path (path may or may not be %-encoded)
  const match = /^file:\/\/[^/]*(\/.*)$/.exec(data)
  if (!match) return
  let p = match[1]
  try {
    p = decodeURIComponent(p)
  } catch {
    /* keep raw */
  }
  useStore.getState().setTabCwd(m.tabId, p)
}

function handle7770(m: Model, data: string): void {
  // 7770;C;<base64 command> — what the shell says it is about to run.
  if (!data.startsWith('C;')) return
  try {
    const bytes = Uint8Array.from(atob(data.slice(2)), (c) => c.charCodeAt(0))
    m.shellCmd = new TextDecoder().decode(bytes).trim()
  } catch {
    m.shellCmd = null
  }
}

function startLive(m: Model): void {
  if (!m.term) return
  if (m.live) finalizeLive(m, null) // stacked C without D — close leniently
  const s = useStore.getState()
  const cmd = (m.pendingCmd ?? m.shellCmd ?? '').trim()
  m.pendingCmd = null
  m.shellCmd = null
  m.liveMarker = m.term.registerMarker(0)
  m.live = {
    id: blockSeq++,
    kind: 'cmd',
    cmd,
    cwd: findTab(s, m.tabId)?.tab.cwd ?? '',
    startedAt: Date.now(),
    endedAt: null,
    exit: null,
    lines: [],
    hiddenLines: 0,
    usedAlt: false
  }
  m.liveCursor = null
  m.liveHidden = 0
  s.setRuntime(m.tabId, { running: true })
  notifyLive(m)
  scheduleLiveTick(m)
}

function liveRange(m: Model): { start: number; end: number } | null {
  if (!m.term) return null
  const buf = m.term.buffer.active
  const end = buf.baseY + buf.cursorY + 1 // include the cursor row
  let start = m.liveMarker && !m.liveMarker.isDisposed ? m.liveMarker.line : Math.max(0, end - LIVE_WINDOW)
  if (start > end) start = Math.max(0, end - 1)
  return { start, end }
}

function scheduleLiveTick(m: Model): void {
  if (m.liveRaf) return
  m.liveRaf = requestAnimationFrame(() => {
    m.liveRaf = 0
    liveTick(m)
  })
}

function liveTick(m: Model): void {
  const term = m.term
  if (!term || !m.live) return
  if (term.buffer.active.type === 'alternate') return // the stage owns alt output
  const range = liveRange(m)
  if (!range) return
  let { start } = range
  const { end } = range
  m.liveHidden = 0
  if (end - start > LIVE_WINDOW) {
    m.liveHidden = end - start - LIVE_WINDOW
    start = end - LIVE_WINDOW
  }
  m.live.lines = extractLines(term, start, end, false)
  const buf = term.buffer.active
  const curRow = buf.baseY + buf.cursorY - start
  m.liveCursor = curRow >= 0 && curRow < m.live.lines.length ? { row: curRow, col: buf.cursorX } : null
  notifyLive(m)
}

function finalizeLive(m: Model, exit: number | null): void {
  const term = m.term
  const live = m.live
  if (!term || !live) return
  const buf = term.buffer.active
  // D arrives before the next prompt paints; the cursor row is part of the
  // output only when something was left on it (no trailing newline).
  const end = buf.baseY + buf.cursorY + (buf.cursorX > 0 ? 1 : 0)
  const start = m.liveMarker && !m.liveMarker.isDisposed ? m.liveMarker.line : Math.max(0, end - MAX_BLOCK_LINES)
  let lines = buf.type === 'alternate' ? live.lines : extractLines(term, start, end, true)
  stripTrailingEmpty(lines)
  let hidden = 0
  if (lines.length > MAX_BLOCK_LINES) {
    hidden = lines.length - MAX_BLOCK_LINES
    lines = lines.slice(hidden)
  }
  live.lines = lines
  live.hiddenLines = hidden
  live.endedAt = Date.now()
  live.exit = exit
  if (live.usedAlt && lines.length <= 2) live.kind = 'app'
  m.liveMarker?.dispose()
  m.liveMarker = null
  m.live = null
  m.liveCursor = null
  m.liveHidden = 0
  pushBlock(m, live)
  useStore.getState().setRuntime(m.tabId, { running: false })
  notifyLive(m)
  hooks.refreshCwd(m.tabId)
  hooks.focusComposer(m.tabId)
}

function pushBlock(m: Model, block: CmdBlock): void {
  m.blocks = [...m.blocks, block]
  if (m.blocks.length > MAX_BLOCKS) m.blocks = m.blocks.slice(m.blocks.length - MAX_BLOCKS)
  notifyBlocks(m)
}

// ------------------------------------------------------------ external events

/** Composer (or a re-run, or a starter chip) is about to run this command. */
export function setPendingCommand(tabId: string, cmd: string): void {
  ensure(tabId).pendingCmd = cmd
}

/** Alt-screen transitions, reported by terminals.ts. */
export function onAltChange(tabId: string, alt: boolean): void {
  const m = ensure(tabId)
  if (alt) {
    m.stageStartedAt = Date.now()
    if (m.live) m.live.usedAlt = true
  } else if (!m.live && m.stageStartedAt) {
    // An interactive app ran without shell markers (e.g. classic view) —
    // record it so the weave still tells the story.
    const s = useStore.getState()
    const title = findTab(s, tabId)?.tab.title ?? 'interactive session'
    pushBlock(m, {
      id: blockSeq++,
      kind: 'app',
      cmd: title,
      cwd: findTab(s, tabId)?.tab.cwd ?? '',
      startedAt: m.stageStartedAt,
      endedAt: Date.now(),
      exit: null,
      lines: [],
      hiddenLines: 0,
      usedAlt: true
    })
    m.stageStartedAt = 0
  } else {
    m.stageStartedAt = 0
  }
}

/** The pty died: close any live block and note the session end in the flow. */
export function onPtyExit(tabId: string, exitCode: number): void {
  const m = ensure(tabId)
  if (m.live) finalizeLive(m, exitCode)
  pushNote(tabId, exitCode === 0 ? 'session ended · exit 0' : `session ended · exit ${exitCode}`,
    exitCode === 0 ? 'info' : 'danger')
}

export function onRespawn(tabId: string): void {
  const m = ensure(tabId)
  m.live = null
  m.liveMarker = null
  m.liveCursor = null
  m.pendingCmd = null
  m.shellCmd = null
  useStore.getState().setRuntime(tabId, { running: false })
  pushNote(tabId, 'session restarted', 'info')
  notifyLive(m)
}

export function pushNote(tabId: string, text: string, tone: 'ok' | 'danger' | 'info' = 'info'): void {
  const m = ensure(tabId)
  pushBlock(m, {
    id: blockSeq++,
    kind: 'note',
    cmd: text,
    cwd: '',
    startedAt: Date.now(),
    endedAt: Date.now(),
    exit: null,
    lines: [],
    hiddenLines: 0,
    usedAlt: false,
    noteTone: tone
  })
}

/** ⌘K — weave off the finished blocks (and the buffer, when idle). */
export function clearBlocks(tabId: string): { clearTerm: boolean } {
  const m = ensure(tabId)
  m.blocks = []
  notifyBlocks(m)
  // Clearing xterm's buffer while a command streams would orphan the live
  // marker — only reset the engine buffer when the shell is at rest.
  return { clearTerm: !m.live }
}

export function disposeModel(tabId: string): void {
  const m = models.get(tabId)
  if (!m) return
  if (m.liveRaf) cancelAnimationFrame(m.liveRaf)
  m.liveMarker?.dispose()
  models.delete(tabId)
}

// ------------------------------------------------------------ demo seeding

export interface DemoBlock {
  cmd: string
  cwd: string
  out: string
  exit: number
  ago: number
  dur: number
  app?: boolean
}

/** Replay art-directed fixtures through the real pipeline, then backdate. */
export function seedDemo(tabId: string, term: Terminal, fixtures: DemoBlock[], done?: () => void): void {
  const m = ensure(tabId)
  const b64 = (s: string): string => btoa(String.fromCharCode(...new TextEncoder().encode(s)))
  let data = ''
  for (const f of fixtures) {
    data += `\x1b]7770;C;${b64(f.cmd)}\x07\x1b]133;C\x07`
    data += f.out
    if (!f.out.endsWith('\n')) data += '\r\n'
    data += `\x1b]133;D;${f.exit}\x07\x1b]133;A\x07`
  }
  term.write(data, () => {
    const now = Date.now()
    const n = m.blocks.length
    fixtures.forEach((f, i) => {
      const block = m.blocks[n - fixtures.length + i]
      if (!block) return
      block.startedAt = now - f.ago
      block.endedAt = now - f.ago + f.dur
      block.cwd = f.cwd
      if (f.app) {
        block.kind = 'app'
        block.usedAlt = true
      }
    })
    notifyBlocks(m)
    done?.()
  })
}
