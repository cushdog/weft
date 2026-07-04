// Every user-facing verb, reachable from menu, palette, keys, and context menus.

import type { ThreadState } from '../../shared/types'
import * as blocks from './blocks'
import type { IconName } from './icons'
import { findTab, paneModeOf, runtimeOf, useStore, visibleTabs } from './store'
import type { CtxItem } from './store'
import * as reg from './terminals'

function st(): ReturnType<typeof useStore.getState> {
  return useStore.getState()
}

export function activeThread(): ThreadState | undefined {
  const s = st()
  return s.threads.find((t) => t.id === s.activeThreadId)
}

export function focusedTabId(): string | null {
  const s = st()
  const v = visibleTabs(activeThread(), s.prevActive)
  return s.focusedPane === 'right' && v.right ? v.right : v.left
}

export function selectTab(threadId: string, tabId: string): void {
  st().setActiveTab(threadId, tabId)
  reg.markViewed(tabId)
  requestAnimationFrame(() => reg.focusComposer(tabId))
}

export function newTab(kind: 'shell' | 'agent', threadId?: string): void {
  const s = st()
  const target = threadId ?? s.activeThreadId
  if (!target) return
  const tab = s.addTab(target, kind)
  if (!tab) return
  if (kind === 'agent') reg.markAutorun(tab.id)
  reg.markViewed(tab.id)
  requestAnimationFrame(() => reg.focusComposer(tab.id))
}

export function newThread(agent = false): void {
  const thread = st().addThread({ agent })
  const tab = thread.tabs[0]
  if (agent && tab) reg.markAutorun(tab.id)
}

export function closeTab(tabId?: string | null): void {
  const id = tabId ?? focusedTabId()
  if (!id) return
  reg.disposeTab(id)
  st().removeTabState(id)
  const next = focusedTabId()
  if (next) {
    reg.markViewed(next)
    requestAnimationFrame(() => reg.focusComposer(next))
  }
}

export function closeThread(threadId: string): void {
  const s = st()
  const thread = s.threads.find((t) => t.id === threadId)
  if (!thread) return
  for (const tab of thread.tabs) reg.disposeTab(tab.id)
  s.closeThreadState(threadId)
}

function stepTab(dir: 1 | -1): void {
  const thread = activeThread()
  if (!thread || thread.tabs.length < 2) return
  const cur = thread.activeTabId ?? thread.tabs[0].id
  const idx = Math.max(0, thread.tabs.findIndex((t) => t.id === cur))
  const next = thread.tabs[(idx + dir + thread.tabs.length) % thread.tabs.length]
  selectTab(thread.id, next.id)
}

function stepThread(dir: 1 | -1): void {
  const s = st()
  if (s.threads.length < 2) return
  const idx = Math.max(0, s.threads.findIndex((t) => t.id === s.activeThreadId))
  const next = s.threads[(idx + dir + s.threads.length) % s.threads.length]
  const tabId = next.activeTabId ?? next.tabs[0]?.id
  if (tabId) selectTab(next.id, tabId)
}

export function sendToAgent(): void {
  const s = st()
  const thread = activeThread()
  if (!thread) return
  const focused = focusedTabId()
  // Weave selections are plain DOM selections; stage/classic use xterm's.
  let text = String(window.getSelection() ?? '')
  if (!text && focused) text = reg.getSelectionText(focused)
  if (!text && focused) text = reg.getDraft(focused)
  text = text.trim()
  if (!text) {
    s.toast('Select text (or draft a message) first', 'info')
    return
  }
  const agentId = reg.agentTabOf(thread.id)
  if (!agentId) {
    s.toast('No Claude tab in this thread — ⇧⌘T adds one', 'sparkle')
    return
  }
  if (!reg.writeToAgent(thread.id, text)) {
    s.toast('The Claude tab is not running', 'alert')
    return
  }
  const v = visibleTabs(thread, s.prevActive)
  if (v.right === agentId) s.setFocusedPane('right')
  else if (v.left !== agentId) s.setActiveTab(thread.id, agentId)
  reg.markViewed(agentId)
  requestAnimationFrame(() => reg.focusTerm(agentId))
  s.toast('Sent to Claude', 'send')
}

function setFont(delta: number | null): void {
  const s = st()
  s.updateSettings({
    fontSize: delta === null ? 13 : Math.min(22, Math.max(9, s.settings.fontSize + delta))
  })
}

export function dispatch(action: string): void {
  const s = st()
  switch (action) {
    case 'thread:new':
      newThread(false)
      break
    case 'thread:new-agent':
      newThread(true)
      break
    case 'tab:new':
      newTab('shell')
      break
    case 'tab:new-agent':
      newTab('agent')
      break
    case 'tab:close':
      closeTab()
      break
    case 'tab:restart': {
      const id = focusedTabId()
      if (id) reg.respawn(id)
      break
    }
    case 'tab:next':
      stepTab(1)
      break
    case 'tab:prev':
      stepTab(-1)
      break
    case 'thread:next':
      stepThread(1)
      break
    case 'thread:prev':
      stepThread(-1)
      break
    case 'palette':
      s.setPaletteOpen(!s.paletteOpen)
      break
    case 'settings':
      s.setSettingsOpen(!s.settingsOpen)
      break
    case 'sidebar':
      s.setSidebarOpen(!s.sidebarOpen)
      break
    case 'find': {
      const id = focusedTabId()
      if (id) s.setSearchTab(s.searchTabId === id ? null : id)
      break
    }
    case 'clear': {
      const id = focusedTabId()
      if (!id) break
      if (paneModeOf(s, id) === 'weave') {
        // Weave off the finished blocks; reset the engine buffer when idle.
        const { clearTerm } = blocks.clearBlocks(id)
        if (clearTerm) reg.clear(id)
      } else {
        reg.clear(id)
      }
      break
    }
    case 'split': {
      const thread = activeThread()
      if (!thread) break
      if (!thread.splitOn && thread.tabs.length < 2) {
        s.toast('Split needs a second tab — ⌘T opens one', 'split')
        break
      }
      s.toggleSplit(thread.id)
      break
    }
    case 'pin': {
      const thread = activeThread()
      const id = focusedTabId()
      if (thread && id) s.setPinned(thread.id, thread.pinnedTabId === id && thread.splitOn ? null : id)
      break
    }
    case 'composer:toggle': {
      // ⌘J: weave ⇄ classic (the honest raw grid).
      const id = focusedTabId()
      if (!id) break
      const tab = findTab(s, id)?.tab
      if (!tab) break
      if (!tab.composerOn && runtimeOf(s, id).integrated === false) {
        s.toast('This shell has no Weft hooks — classic only', 'info')
        break
      }
      s.setTabComposer(id, !tab.composerOn)
      requestAnimationFrame(() => (tab.composerOn ? reg.focusTerm(id) : reg.focusComposer(id)))
      break
    }
    case 'composer:focus': {
      const id = focusedTabId()
      if (id) reg.focusComposer(id)
      break
    }
    case 'agent:send':
      sendToAgent()
      break
    case 'font:up':
      setFont(1)
      break
    case 'font:down':
      setFont(-1)
      break
    case 'font:reset':
      setFont(null)
      break
    case 'theme:toggle':
      s.updateSettings({ theme: s.settings.theme === 'dusk' ? 'dawn' : 'dusk' })
      break
    default:
      break
  }
}

// ------------------------------------------------------------- palette data

export interface PaletteAction {
  label: string
  action: string
  kbd?: string
  icon: IconName
}

export const paletteActions: PaletteAction[] = [
  { label: 'New thread', action: 'thread:new', kbd: '⌘N', icon: 'plus' },
  { label: 'New thread with Claude', action: 'thread:new-agent', icon: 'sparkle' },
  { label: 'New tab', action: 'tab:new', kbd: '⌘T', icon: 'terminal' },
  { label: 'New Claude tab', action: 'tab:new-agent', kbd: '⇧⌘T', icon: 'sparkle' },
  { label: 'Send selection to Claude', action: 'agent:send', kbd: '⇧⌘A', icon: 'send' },
  { label: 'Toggle split', action: 'split', kbd: '⌘\\', icon: 'split' },
  { label: 'Pin tab to split', action: 'pin', icon: 'pin' },
  { label: 'Find in session', action: 'find', kbd: '⌘F', icon: 'search' },
  { label: 'Clear session', action: 'clear', kbd: '⌘K', icon: 'broom' },
  { label: 'Toggle classic terminal', action: 'composer:toggle', kbd: '⌘J', icon: 'keyboard' },
  { label: 'Toggle sidebar', action: 'sidebar', kbd: '⌘B', icon: 'sidebar' },
  { label: 'Restart tab', action: 'tab:restart', icon: 'restart' },
  { label: 'Close tab', action: 'tab:close', kbd: '⌘W', icon: 'x' },
  { label: 'Toggle light / dark', action: 'theme:toggle', icon: 'moon' },
  { label: 'Bigger text', action: 'font:up', kbd: '⌘=', icon: 'arrow-up' },
  { label: 'Smaller text', action: 'font:down', kbd: '⌘−', icon: 'arrow-down' },
  { label: 'Settings', action: 'settings', kbd: '⌘,', icon: 'gear' }
]

// --------------------------------------------------------- context menus

interface CtxPoint {
  preventDefault(): void
  stopPropagation?(): void
  clientX: number
  clientY: number
}

/** Right-click on the weave: document selection + block-flow verbs. */
export function openFlowCtx(e: CtxPoint, tabId: string): void {
  e.preventDefault()
  const s = st()
  const found = findTab(s, tabId)
  if (!found) return
  const { thread } = found
  const sel = String(window.getSelection() ?? '')
  const items: CtxItem[] = [
    {
      label: 'Copy',
      icon: 'copy',
      kbd: '⌘C',
      disabled: !sel,
      run: () => void navigator.clipboard.writeText(sel)
    },
    {
      label: 'Paste',
      icon: 'clipboard',
      kbd: '⌘V',
      run: () =>
        void navigator.clipboard.readText().then((text) => {
          if (text) reg.insertOrWrite(tabId, text)
        })
    },
    {
      label: 'Send selection to Claude',
      icon: 'send',
      kbd: '⇧⌘A',
      disabled: !sel,
      run: () => sendToAgent()
    },
    { sep: true },
    { label: 'Find in blocks', icon: 'search', kbd: '⌘F', run: () => s.setSearchTab(tabId) },
    { label: 'Clear session', icon: 'broom', kbd: '⌘K', run: () => dispatch('clear') },
    { label: 'Classic terminal', icon: 'keyboard', kbd: '⌘J', run: () => dispatch('composer:toggle') },
    { sep: true },
    {
      label: thread.splitOn ? 'Close split' : 'Split with pinned tab',
      icon: 'split',
      kbd: '⌘\\',
      run: () => dispatch('split')
    },
    {
      label: thread.pinnedTabId === tabId && thread.splitOn ? 'Unpin tab' : 'Pin this tab to split',
      icon: 'pin',
      run: () => s.setPinned(thread.id, thread.pinnedTabId === tabId && thread.splitOn ? null : tabId)
    }
  ]
  s.setCtx({ x: e.clientX, y: e.clientY, items })
}

export function openTermCtx(e: CtxPoint, tabId: string): void {
  e.preventDefault()
  const s = st()
  const found = findTab(s, tabId)
  if (!found) return
  const { thread } = found
  const hasSel = reg.hasSelection(tabId)
  const items: CtxItem[] = [
    {
      label: 'Copy',
      icon: 'copy',
      kbd: '⌘C',
      disabled: !hasSel,
      run: () => void navigator.clipboard.writeText(reg.getSelectionText(tabId))
    },
    {
      label: 'Paste',
      icon: 'clipboard',
      kbd: '⌘V',
      run: () =>
        void navigator.clipboard.readText().then((text) => {
          if (text) reg.insertOrWrite(tabId, text)
        })
    },
    {
      label: 'Send selection to Claude',
      icon: 'send',
      kbd: '⇧⌘A',
      disabled: !hasSel,
      run: () => sendToAgent()
    },
    { sep: true },
    { label: 'Find', icon: 'search', kbd: '⌘F', run: () => s.setSearchTab(tabId) },
    { label: 'Clear', icon: 'broom', kbd: '⌘K', run: () => reg.clear(tabId) },
    { sep: true },
    {
      label: thread.splitOn ? 'Close split' : 'Split with pinned tab',
      icon: 'split',
      kbd: '⌘\\',
      run: () => dispatch('split')
    },
    {
      label: thread.pinnedTabId === tabId && thread.splitOn ? 'Unpin tab' : 'Pin this tab to split',
      icon: 'pin',
      run: () => s.setPinned(thread.id, thread.pinnedTabId === tabId && thread.splitOn ? null : tabId)
    }
  ]
  s.setCtx({ x: e.clientX, y: e.clientY, items })
}

export function openTabCtx(e: CtxPoint, threadId: string, tabId: string): void {
  e.preventDefault()
  e.stopPropagation?.()
  const s = st()
  const found = findTab(s, tabId)
  if (!found) return
  const { thread, tab } = found
  const others = s.threads.filter((t) => t.id !== threadId)
  const pinnedHere = thread.pinnedTabId === tabId && thread.splitOn
  const items: CtxItem[] = [
    { label: 'Rename', icon: 'pencil', run: () => s.setRenamingTab(tabId) },
    {
      label: pinnedHere ? 'Unpin from split' : 'Pin to split',
      icon: 'pin',
      run: () => s.setPinned(threadId, pinnedHere ? null : tabId)
    },
    {
      label: 'Duplicate tab',
      icon: 'copy',
      run: () => {
        const dup = s.addTab(threadId, tab.kind, { cwd: tab.cwd, title: tab.title })
        if (dup && tab.kind === 'agent') reg.markAutorun(dup.id)
      }
    },
    ...(others.length
      ? [
          {
            label: 'Move to thread',
            icon: 'folder',
            submenu: others.map((t) => ({
              label: t.name,
              run: () => s.moveTabToThread(tabId, t.id)
            }))
          } as CtxItem
        ]
      : []),
    { sep: true },
    { label: 'Restart', icon: 'restart', run: () => reg.respawn(tabId) },
    { label: 'Close tab', icon: 'trash', kbd: '⌘W', danger: true, run: () => closeTab(tabId) }
  ]
  s.setCtx({ x: e.clientX, y: e.clientY, items })
}

export function openThreadCtx(e: CtxPoint, threadId: string): void {
  e.preventDefault()
  e.stopPropagation?.()
  const s = st()
  const thread = s.threads.find((t) => t.id === threadId)
  if (!thread) return
  const items: CtxItem[] = [
    { label: 'New tab', icon: 'terminal', kbd: '⌘T', run: () => newTab('shell', threadId) },
    { label: 'New Claude tab', icon: 'sparkle', kbd: '⇧⌘T', run: () => newTab('agent', threadId) },
    { label: 'Rename', icon: 'pencil', run: () => s.setRenamingThread(threadId) },
    { hues: { current: thread.hue, pick: (hue) => s.setThreadHue(threadId, hue) } },
    { sep: true },
    {
      label: thread.collapsed ? 'Expand' : 'Collapse',
      icon: 'chevron',
      run: () => s.toggleCollapsed(threadId)
    },
    { sep: true },
    {
      label: `Close thread (${thread.tabs.length} tab${thread.tabs.length === 1 ? '' : 's'})`,
      icon: 'trash',
      danger: true,
      run: () => closeThread(threadId)
    }
  ]
  s.setCtx({ x: e.clientX, y: e.clientY, items })
}
