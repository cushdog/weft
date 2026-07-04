import { useEffect } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import type { PersistedState } from '../../shared/types'
import { dispatch, focusedTabId, selectTab } from './actions'
import * as blocks from './blocks'
import { demoHistory, demoSettings, demoState } from './demo'
import { makeTab, makeThread, persistedSlice, runtimeOf, useStore, visibleTabs } from './store'
import * as reg from './terminals'
import { hueFor } from './themes'
import { CommandPalette } from './components/CommandPalette'
import { ContextMenuHost } from './components/ContextMenu'
import { PaneArea } from './components/PaneArea'
import { SettingsPanel } from './components/SettingsPanel'
import { Sidebar } from './components/Sidebar'
import { TerminalView } from './components/TerminalView'
import { Toasts } from './components/Toasts'

const api = window.weft

let persistTimer: ReturnType<typeof setTimeout> | null = null
let lastPersisted = ''

function starterState(home: string): PersistedState {
  const thread = makeThread('scratch', 'brass', home, [makeTab('shell', home)])
  return {
    version: 1,
    threads: [thread],
    activeThreadId: thread.id,
    sidebarWidth: 248,
    sidebarOpen: true
  }
}

export function App(): ReactElement {
  const ready = useStore((s) => s.ready)
  const settings = useStore((s) => s.settings)
  const sidebarOpen = useStore((s) => s.sidebarOpen)
  const hueName = useStore(
    (s) => s.threads.find((t) => t.id === s.activeThreadId)?.hue ?? 'brass'
  )
  const hue = hueFor(hueName, settings.theme)

  // Boot: wire IPC, load (or seed) state, arm the screenshot harness.
  useEffect(() => {
    reg.initTerminalIpc()
    void (async () => {
      const home = await api.sys.home()
      const store = useStore.getState()
      if (api.flags.demo) {
        store.init(demoState(home), demoSettings(api.flags.shotState), demoHistory(), home)
      } else {
        const loaded = await api.store.load()
        const state = loaded.state && loaded.state.threads.length > 0 ? loaded.state : starterState(home)
        if (loaded.state) {
          // Restored Claude tabs come back as plain shells with the resume
          // command pre-filled — relaunching an agent should be a choice.
          for (const th of state.threads) {
            for (const tab of th.tabs) {
              if (tab.kind === 'agent') reg.setDraft(tab.id, `${loaded.settings.claudeCommand} -c`)
            }
          }
        }
        store.init(state, loaded.settings, loaded.history, home)
      }
      if (api.flags.shot) {
        const which = api.flags.shotState
        if (which === 'palette') useStore.getState().setPaletteOpen(true)
        if (which === 'settings') useStore.getState().setSettingsOpen(true)
        await document.fonts.ready
        setTimeout(() => {
          requestAnimationFrame(() => requestAnimationFrame(() => api.app.shotReady()))
        }, 1200)
      }
    })()
    const offMenu = api.app.onMenu(dispatch)
    const offFocus = api.app.onFocusTab(({ threadId, tabId }) => selectTab(threadId, tabId))
    return () => {
      offMenu()
      offFocus()
    }
  }, [])

  // Debounced persistence of layout/threads.
  useEffect(() => {
    if (!ready) return
    return useStore.subscribe((s) => {
      const slice = JSON.stringify(persistedSlice(s))
      if (slice === lastPersisted) return
      if (persistTimer) clearTimeout(persistTimer)
      persistTimer = setTimeout(() => {
        lastPersisted = slice
        api.store.saveState(JSON.parse(slice) as PersistedState)
      }, 500)
    })
  }, [ready])

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme
  }, [settings.theme])

  useEffect(() => {
    if (ready) reg.applySettings(settings)
  }, [ready, settings])

  // Global keyboard: overlay dismissal, tab jumping, command-mark navigation.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const s = useStore.getState()
      if (e.key === 'Escape') {
        if (s.ctx) return s.setCtx(null)
        if (s.paletteOpen) return s.setPaletteOpen(false)
        if (s.settingsOpen) return s.setSettingsOpen(false)
        if (s.searchTabId) {
          const id = s.searchTabId
          s.setSearchTab(null)
          reg.focusComposer(id)
        }
        return
      }
      if (e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        if (e.key >= '1' && e.key <= '9') {
          const thread = s.threads.find((t) => t.id === s.activeThreadId)
          const tab = thread?.tabs[Number(e.key) - 1]
          if (thread && tab) {
            e.preventDefault()
            selectTab(thread.id, tab.id)
          }
          return
        }
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          if (s.paletteOpen || s.settingsOpen || s.ctx) return
          const id = focusedTabId()
          if (id) {
            e.preventDefault()
            blocks.flowNav(id, e.key === 'ArrowUp' ? -1 : 1)
          }
          return
        }
        if (e.key.toLowerCase() === 'c') {
          const el = document.activeElement
          if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
            if (el.selectionStart !== el.selectionEnd) return // native copy wins
          }
          const id = focusedTabId()
          if (id && reg.hasSelection(id)) {
            e.preventDefault()
            void navigator.clipboard.writeText(reg.getSelectionText(id))
          }
          return
        }
      }
      if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const el = document.activeElement
        const editable =
          el instanceof HTMLTextAreaElement ||
          el instanceof HTMLInputElement ||
          el instanceof HTMLButtonElement
        if (editable || s.paletteOpen || s.settingsOpen) return
        const id = focusedTabId()
        if (id && runtimeOf(s, id).exited !== null) {
          e.preventDefault()
          reg.respawn(id)
        }
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  if (!ready) return <div className="boot" />

  return (
    <div
      className={'app' + (sidebarOpen ? '' : ' no-sidebar')}
      style={{ '--thread': hue } as CSSProperties}
    >
      {sidebarOpen && <Sidebar />}
      <main className="main">
        <PaneArea />
      </main>
      <TerminalStash />
      <CommandPalette />
      <SettingsPanel />
      <ContextMenuHost />
      <Toasts />
    </div>
  )
}

/** Keeps every off-screen terminal mounted (hidden) so buffers stay alive. */
function TerminalStash(): ReactElement {
  const threads = useStore((s) => s.threads)
  const activeThreadId = useStore((s) => s.activeThreadId)
  const prevActive = useStore((s) => s.prevActive)
  const active = threads.find((t) => t.id === activeThreadId)
  const v = visibleTabs(active, prevActive)
  const hidden: string[] = []
  for (const thread of threads) {
    for (const tab of thread.tabs) {
      if (tab.id !== v.left && tab.id !== v.right) hidden.push(tab.id)
    }
  }
  return (
    <div className="stash" aria-hidden>
      {hidden.map((id) => (
        <TerminalView key={id} tabId={id} />
      ))}
    </div>
  )
}
