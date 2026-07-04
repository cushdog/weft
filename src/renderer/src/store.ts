import { create } from 'zustand'
import { defaultSettings } from '../../shared/types'
import type { PersistedState, Settings, TabKind, TabState, ThreadHue, ThreadState } from '../../shared/types'
import { hueOrder } from './themes'

const api = window.weft

export interface RuntimeTab {
  alt: boolean
  exited: number | null
  masked: boolean
  /** a command block is currently streaming */
  running: boolean
  /** shell integration confirmed (true), absent (false), or unknown (null) */
  integrated: boolean | null
}

const runtimeDefaults: RuntimeTab = {
  alt: false,
  exited: null,
  masked: false,
  running: false,
  integrated: null
}

/** Which surface a tab shows: the woven block flow, the full-screen app
 *  stage, or the classic raw terminal (fallback & ⌘J escape hatch). */
export type PaneMode = 'weave' | 'stage' | 'classic'

export function paneModeOf(
  s: { runtime: Record<string, RuntimeTab>; threads: ThreadState[] },
  tabId: string
): PaneMode {
  const rt = runtimeOf(s, tabId)
  if (rt.alt) return 'stage'
  const tab = findTab(s, tabId)?.tab
  if (!tab?.composerOn || rt.integrated === false) return 'classic'
  return 'weave'
}

export interface Toast {
  id: number
  text: string
  icon?: string
}

export interface CtxItem {
  label?: string
  kbd?: string
  icon?: string
  danger?: boolean
  sep?: boolean
  disabled?: boolean
  submenu?: CtxItem[]
  /** renders the thread hue swatch row */
  hues?: { current: ThreadHue; pick: (hue: ThreadHue) => void }
  run?: () => void
}

export interface CtxState {
  x: number
  y: number
  items: CtxItem[]
}

let toastSeq = 1

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6)
}

export function makeTab(kind: TabKind, cwd: string, title?: string): TabState {
  return {
    id: uid(),
    kind,
    title: title ?? (kind === 'agent' ? 'claude' : 'shell'),
    userTitled: false,
    cwd,
    composerOn: true
  }
}

export function makeThread(name: string, hue: ThreadHue, cwd: string, tabs: TabState[]): ThreadState {
  return {
    id: uid(),
    name,
    hue,
    cwd,
    tabs,
    activeTabId: tabs[0]?.id ?? null,
    pinnedTabId: null,
    splitOn: false,
    splitRatio: 0.5,
    collapsed: false
  }
}

function nextHue(threads: ThreadState[]): ThreadHue {
  const used = new Set(threads.map((t) => t.hue))
  return hueOrder.find((h) => !used.has(h)) ?? hueOrder[threads.length % hueOrder.length]
}

/** Which tabs are on screen for a thread (left pane, and right pane when split). */
export function visibleTabs(
  thread: ThreadState | undefined,
  prevActive: Record<string, string>
): { left: string | null; right: string | null } {
  if (!thread) return { left: null, right: null }
  const active = thread.activeTabId ?? thread.tabs[0]?.id ?? null
  const pinnedOk =
    thread.splitOn && thread.pinnedTabId && thread.tabs.some((t) => t.id === thread.pinnedTabId)
      ? thread.pinnedTabId
      : null
  if (!pinnedOk) return { left: active, right: null }
  if (pinnedOk !== active) return { left: active, right: pinnedOk }
  // The pinned tab is selected — keep it on the right, show the previous tab on the left.
  const prev = prevActive[thread.id]
  const left =
    (prev && prev !== pinnedOk && thread.tabs.some((t) => t.id === prev) && prev) ||
    thread.tabs.find((t) => t.id !== pinnedOk)?.id ||
    null
  return left ? { left, right: pinnedOk } : { left: active, right: null }
}

interface AppStore {
  ready: boolean
  homeDir: string
  threads: ThreadState[]
  activeThreadId: string | null
  settings: Settings
  history: Record<string, string[]>
  runtime: Record<string, RuntimeTab>
  prevActive: Record<string, string>
  sidebarWidth: number
  sidebarOpen: boolean
  paletteOpen: boolean
  settingsOpen: boolean
  searchTabId: string | null
  focusedPane: 'left' | 'right'
  renamingThreadId: string | null
  renamingTabId: string | null
  ctx: CtxState | null
  toasts: Toast[]

  init(state: PersistedState, settings: Settings, history: Record<string, string[]>, homeDir: string): void
  addThread(opts?: { agent?: boolean; rename?: boolean; cwd?: string }): ThreadState
  closeThreadState(threadId: string): void
  addTab(threadId: string, kind: TabKind, opts?: { cwd?: string; title?: string }): TabState | null
  removeTabState(tabId: string): void
  setActiveThread(threadId: string): void
  setActiveTab(threadId: string, tabId: string): void
  renameThread(threadId: string, name: string): void
  renameTab(tabId: string, title: string): void
  setTabAutoTitle(tabId: string, title: string): void
  setThreadHue(threadId: string, hue: ThreadHue): void
  toggleCollapsed(threadId: string): void
  reorderTab(threadId: string, from: number, to: number): void
  moveTabToThread(tabId: string, toThreadId: string): void
  setPinned(threadId: string, tabId: string | null): void
  toggleSplit(threadId: string): void
  setSplitRatio(threadId: string, ratio: number): void
  setTabCwd(tabId: string, cwd: string): void
  setTabComposer(tabId: string, on: boolean): void
  setRuntime(tabId: string, patch: Partial<RuntimeTab>): void
  updateSettings(patch: Partial<Settings>): void
  appendHistory(threadId: string, command: string): void
  setSidebarOpen(v: boolean): void
  setSidebarWidth(v: number): void
  setPaletteOpen(v: boolean): void
  setSettingsOpen(v: boolean): void
  setSearchTab(tabId: string | null): void
  setFocusedPane(p: 'left' | 'right'): void
  setRenamingThread(id: string | null): void
  setRenamingTab(id: string | null): void
  setCtx(ctx: CtxState | null): void
  toast(text: string, icon?: string): void
  removeToast(id: number): void
}

export const useStore = create<AppStore>()((set, get) => {
  const mapThreads = (fn: (t: ThreadState) => ThreadState): void =>
    set((s) => ({ threads: s.threads.map(fn) }))

  const mapThread = (threadId: string, fn: (t: ThreadState) => ThreadState): void =>
    mapThreads((t) => (t.id === threadId ? fn(t) : t))

  const mapTab = (tabId: string, fn: (tab: TabState) => TabState): void =>
    mapThreads((t) =>
      t.tabs.some((tab) => tab.id === tabId)
        ? { ...t, tabs: t.tabs.map((tab) => (tab.id === tabId ? fn(tab) : tab)) }
        : t
    )

  return {
    ready: false,
    homeDir: '',
    threads: [],
    activeThreadId: null,
    settings: { ...defaultSettings },
    history: {},
    runtime: {},
    prevActive: {},
    sidebarWidth: 248,
    sidebarOpen: true,
    paletteOpen: false,
    settingsOpen: false,
    searchTabId: null,
    focusedPane: 'left',
    renamingThreadId: null,
    renamingTabId: null,
    ctx: null,
    toasts: [],

    init(state, settings, history, homeDir) {
      set({
        ready: true,
        homeDir,
        threads: state.threads,
        activeThreadId: state.activeThreadId ?? state.threads[0]?.id ?? null,
        settings,
        history,
        sidebarWidth: state.sidebarWidth || 248,
        sidebarOpen: state.sidebarOpen !== false
      })
    },

    addThread(opts) {
      const s = get()
      const cwd = opts?.cwd ?? s.threads.find((t) => t.id === s.activeThreadId)?.cwd ?? ''
      const tab = makeTab(opts?.agent ? 'agent' : 'shell', cwd)
      const thread = makeThread('untitled', nextHue(s.threads), cwd, [tab])
      set((st) => ({
        threads: [...st.threads, thread],
        activeThreadId: thread.id,
        focusedPane: 'left',
        renamingThreadId: opts?.rename === false ? st.renamingThreadId : thread.id
      }))
      return thread
    },

    closeThreadState(threadId) {
      set((s) => {
        let threads = s.threads.filter((t) => t.id !== threadId)
        let activeThreadId = s.activeThreadId
        if (activeThreadId === threadId) {
          const idx = s.threads.findIndex((t) => t.id === threadId)
          activeThreadId = (threads[Math.max(0, idx - 1)] ?? threads[0])?.id ?? null
        }
        if (threads.length === 0) {
          const fresh = makeThread('scratch', 'brass', '', [makeTab('shell', '')])
          threads = [fresh]
          activeThreadId = fresh.id
        }
        return { threads, activeThreadId }
      })
    },

    addTab(threadId, kind, opts) {
      const thread = get().threads.find((t) => t.id === threadId)
      if (!thread) return null
      const tab = makeTab(kind, opts?.cwd ?? thread.cwd, opts?.title)
      mapThread(threadId, (t) => ({ ...t, tabs: [...t.tabs, tab], activeTabId: tab.id, collapsed: false }))
      set((s) => ({
        activeThreadId: threadId,
        focusedPane: 'left',
        prevActive: { ...s.prevActive, [threadId]: tab.id }
      }))
      return tab
    },

    removeTabState(tabId) {
      set((s) => {
        let activeThreadId = s.activeThreadId
        let threads = s.threads
          .map((t) => {
            const idx = t.tabs.findIndex((tab) => tab.id === tabId)
            if (idx === -1) return t
            const tabs = t.tabs.filter((tab) => tab.id !== tabId)
            const next: ThreadState = { ...t, tabs }
            if (t.activeTabId === tabId) next.activeTabId = (tabs[Math.max(0, idx - 1)] ?? tabs[0])?.id ?? null
            if (t.pinnedTabId === tabId) {
              next.pinnedTabId = null
              next.splitOn = false
            }
            return next
          })
          .filter((t) => t.tabs.length > 0)
        if (!threads.some((t) => t.id === activeThreadId)) {
          activeThreadId = threads[0]?.id ?? null
        }
        if (threads.length === 0) {
          const fresh = makeThread('scratch', 'brass', '', [makeTab('shell', '')])
          threads = [fresh]
          activeThreadId = fresh.id
        }
        return { threads, activeThreadId }
      })
    },

    setActiveThread(threadId) {
      mapThread(threadId, (t) => ({ ...t, collapsed: false }))
      set({ activeThreadId: threadId, focusedPane: 'left' })
    },

    setActiveTab(threadId, tabId) {
      const thread = get().threads.find((t) => t.id === threadId)
      if (!thread) return
      const isPinnedTarget = thread.splitOn && thread.pinnedTabId === tabId
      mapThread(threadId, (t) => ({ ...t, activeTabId: isPinnedTarget ? t.activeTabId : tabId, collapsed: false }))
      set((s) => ({
        activeThreadId: threadId,
        focusedPane: isPinnedTarget ? 'right' : 'left',
        prevActive: isPinnedTarget ? s.prevActive : { ...s.prevActive, [threadId]: tabId }
      }))
    },

    renameThread(threadId, name) {
      const clean = name.trim()
      if (clean) mapThread(threadId, (t) => ({ ...t, name: clean }))
    },

    renameTab(tabId, title) {
      const clean = title.trim()
      if (clean) mapTab(tabId, (tab) => ({ ...tab, title: clean, userTitled: true }))
    },

    setTabAutoTitle(tabId, title) {
      const clean = title.trim()
      if (!clean) return
      mapTab(tabId, (tab) => (tab.userTitled ? tab : { ...tab, title: clean }))
    },

    setThreadHue(threadId, hue) {
      mapThread(threadId, (t) => ({ ...t, hue }))
    },

    toggleCollapsed(threadId) {
      mapThread(threadId, (t) => ({ ...t, collapsed: !t.collapsed }))
    },

    reorderTab(threadId, from, to) {
      mapThread(threadId, (t) => {
        if (from === to || from < 0 || from >= t.tabs.length) return t
        const tabs = [...t.tabs]
        const [moved] = tabs.splice(from, 1)
        tabs.splice(Math.max(0, Math.min(tabs.length, to)), 0, moved)
        return { ...t, tabs }
      })
    },

    moveTabToThread(tabId, toThreadId) {
      const s = get()
      const fromThread = s.threads.find((t) => t.tabs.some((tab) => tab.id === tabId))
      const tab = fromThread?.tabs.find((tab) => tab.id === tabId)
      if (!fromThread || !tab || fromThread.id === toThreadId) return
      if (fromThread.tabs.length === 1) {
        // moving the last tab dissolves the thread
        get().closeThreadState(fromThread.id)
      } else {
        get().removeTabState(tabId)
      }
      mapThread(toThreadId, (t) => ({ ...t, tabs: [...t.tabs, tab], activeTabId: tab.id, collapsed: false }))
      set((st) => ({
        activeThreadId: toThreadId,
        prevActive: { ...st.prevActive, [toThreadId]: tab.id }
      }))
    },

    setPinned(threadId, tabId) {
      mapThread(threadId, (t) => ({
        ...t,
        pinnedTabId: tabId,
        splitOn: tabId ? true : false
      }))
    },

    toggleSplit(threadId) {
      mapThread(threadId, (t) => {
        if (t.splitOn) return { ...t, splitOn: false }
        if (t.tabs.length < 2) return t
        const pinned =
          (t.pinnedTabId && t.tabs.some((tab) => tab.id === t.pinnedTabId) && t.pinnedTabId) ||
          t.tabs.find((tab) => tab.kind === 'agent')?.id ||
          t.activeTabId ||
          t.tabs[0].id
        return { ...t, splitOn: true, pinnedTabId: pinned }
      })
    },

    setSplitRatio(threadId, ratio) {
      mapThread(threadId, (t) => ({ ...t, splitRatio: Math.min(0.75, Math.max(0.25, ratio)) }))
    },

    setTabCwd(tabId, cwd) {
      mapTab(tabId, (tab) => (tab.cwd === cwd ? tab : { ...tab, cwd }))
    },

    setTabComposer(tabId, on) {
      mapTab(tabId, (tab) => ({ ...tab, composerOn: on }))
    },

    setRuntime(tabId, patch) {
      set((s) => ({
        runtime: { ...s.runtime, [tabId]: { ...runtimeDefaults, ...s.runtime[tabId], ...patch } }
      }))
    },

    updateSettings(patch) {
      const next = { ...get().settings, ...patch }
      set({ settings: next })
      api.store.saveSettings(next)
    },

    appendHistory(threadId, command) {
      const cmd = command.trim()
      if (!cmd) return
      set((s) => {
        const arr = s.history[threadId] ?? []
        if (arr[arr.length - 1] === cmd) return s
        const next = [...arr, cmd]
        if (next.length > 500) next.splice(0, next.length - 500)
        return { history: { ...s.history, [threadId]: next } }
      })
      api.store.appendHistory(threadId, cmd)
    },

    setSidebarOpen(v) {
      set({ sidebarOpen: v })
    },
    setSidebarWidth(v) {
      set({ sidebarWidth: Math.min(340, Math.max(200, Math.round(v))) })
    },
    setPaletteOpen(v) {
      set({ paletteOpen: v })
    },
    setSettingsOpen(v) {
      set({ settingsOpen: v })
    },
    setSearchTab(tabId) {
      set({ searchTabId: tabId })
    },
    setFocusedPane(p) {
      set({ focusedPane: p })
    },
    setRenamingThread(id) {
      set({ renamingThreadId: id })
    },
    setRenamingTab(id) {
      set({ renamingTabId: id })
    },
    setCtx(ctx) {
      set({ ctx })
    },

    toast(text, icon) {
      const id = toastSeq++
      set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, icon }] }))
      setTimeout(() => get().removeToast(id), 2600)
    },
    removeToast(id) {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
    }
  }
})

export function persistedSlice(s: {
  threads: ThreadState[]
  activeThreadId: string | null
  sidebarWidth: number
  sidebarOpen: boolean
}): PersistedState {
  return {
    version: 1,
    threads: s.threads,
    activeThreadId: s.activeThreadId,
    sidebarWidth: s.sidebarWidth,
    sidebarOpen: s.sidebarOpen
  }
}

export function findTab(
  s: { threads: ThreadState[] },
  tabId: string
): { thread: ThreadState; tab: TabState } | null {
  for (const thread of s.threads) {
    const tab = thread.tabs.find((t) => t.id === tabId)
    if (tab) return { thread, tab }
  }
  return null
}

export function runtimeOf(s: { runtime: Record<string, RuntimeTab> }, tabId: string): RuntimeTab {
  return s.runtime[tabId] ?? runtimeDefaults
}
