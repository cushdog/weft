import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { closeTab, dispatch, openTabCtx } from '../actions'
import { Icon } from '../icons'
import { findTab, runtimeOf, useStore } from '../store'
import * as reg from '../terminals'
import { ActivityDot } from './ActivityDot'
import { Composer } from './Composer'
import { TerminalView } from './TerminalView'
import { WelcomeCard } from './WelcomeCard'

function shortPath(p: string, home: string): string {
  let out = p
  if (home && out.startsWith(home)) out = '~' + out.slice(home.length)
  if (out.length > 34) out = '…' + out.slice(-33)
  return out
}

export function Pane({
  tabId,
  threadId,
  side,
  hasSibling,
  style
}: {
  tabId: string
  threadId: string
  side: 'left' | 'right'
  hasSibling: boolean
  style?: CSSProperties
}): ReactElement | null {
  const tab = useStore((s) => findTab(s, tabId)?.tab)
  const thread = useStore((s) => s.threads.find((t) => t.id === threadId))
  const rt = useStore((s) => runtimeOf(s, tabId))
  const focusedPane = useStore((s) => s.focusedPane)
  const searchOpen = useStore((s) => s.searchTabId === tabId)
  const welcomed = useStore((s) => s.settings.welcomed)
  const sidebarOpen = useStore((s) => s.sidebarOpen)
  const home = useStore((s) => s.homeDir)
  const setFocusedPane = useStore((s) => s.setFocusedPane)

  useEffect(() => {
    reg.markViewed(tabId)
  }, [tabId])

  if (!tab || !thread) return null
  const focused = !hasSibling || focusedPane === side
  const composerVisible = tab.composerOn && !rt.alt && rt.exited === null
  const pinnedHere = thread.splitOn && thread.pinnedTabId === tabId

  return (
    <section
      className={'pane' + (focused ? ' focused' : '')}
      style={style}
      onMouseDownCapture={() => {
        if (hasSibling) setFocusedPane(side)
      }}
    >
      <div className="sheet">
        <header className="pane-head" onContextMenu={(e) => openTabCtx(e, threadId, tabId)}>
          {!sidebarOpen && side === 'left' && (
            <button className="ibtn no-drag" data-tip="Show sidebar · ⌘B" onClick={() => dispatch('sidebar')}>
              <Icon name="sidebar" />
            </button>
          )}
          <div className="crumb">
            <span className="crumb-thread">{thread.name}</span>
            <Icon name="chevron" size={10} className="crumb-sep" />
            {tab.kind === 'agent' && <Icon name="sparkle" size={11} className="crumb-spark" />}
            <span className="crumb-tab">{tab.title}</span>
            {pinnedHere && <Icon name="pin" size={10} className="crumb-pin" />}
          </div>
          {tab.cwd && (
            <button
              className="cwd mono no-drag"
              title={tab.cwd}
              onClick={() => {
                void navigator.clipboard.writeText(tab.cwd)
                useStore.getState().toast('Path copied', 'check')
              }}
            >
              <Icon name="folder" size={11} />
              <span>{shortPath(tab.cwd, home)}</span>
            </button>
          )}
          {rt.alt && <span className="chip mono">interactive</span>}
          {!rt.alt && !tab.composerOn && (
            <button className="chip mono no-drag" data-tip="Composer is off · ⌘J" onClick={() => dispatch('composer:toggle')}>
              raw
            </button>
          )}
          <div className="spacer" />
          <ActivityDot tabId={tabId} />
          <div className="pane-actions no-drag">
            <button
              className={'ibtn' + (searchOpen ? ' on' : '')}
              data-tip="Find · ⌘F"
              onClick={() => useStore.getState().setSearchTab(searchOpen ? null : tabId)}
            >
              <Icon name="search" />
            </button>
            <button
              className={'ibtn' + (thread.splitOn ? ' on' : '')}
              data-tip={thread.splitOn ? 'Close split · ⌘\\' : 'Split · ⌘\\'}
              onClick={() => dispatch('split')}
            >
              <Icon name="split" />
            </button>
            <button
              className="ibtn"
              data-tip="Tab menu"
              onClick={(e) => openTabCtx({ preventDefault: () => {}, clientX: e.clientX, clientY: e.clientY }, threadId, tabId)}
            >
              <Icon name="dots" />
            </button>
          </div>
        </header>

        <div className="pane-body">
          <TerminalView tabId={tabId} />
          {composerVisible && <Composer key={tabId} tabId={tabId} threadId={threadId} />}
          {searchOpen && <SearchBar tabId={tabId} />}
          {rt.exited !== null && <ExitOverlay tabId={tabId} code={rt.exited} />}
        </div>
      </div>

      {!welcomed && side === 'left' && <WelcomeCard />}
    </section>
  )
}

function SearchBar({ tabId }: { tabId: string }): ReactElement {
  const [q, setQ] = useState('')
  const [res, setRes] = useState<{ i: number; n: number } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
    const addon = reg.searchOf(tabId)
    const d = addon?.onDidChangeResults((r) =>
      setRes(r && r.resultCount > 0 ? { i: r.resultIndex + 1, n: r.resultCount } : null)
    )
    return () => {
      d?.dispose()
      reg.searchOf(tabId)?.clearDecorations()
    }
  }, [tabId])

  const decorations = {
    matchBackground: '#D3A95C40',
    matchOverviewRuler: '#D3A95C88',
    activeMatchBackground: '#D3A95C7A',
    activeMatchColorOverviewRuler: '#D3A95C'
  }

  const find = (value: string, dir: 0 | 1 | -1): void => {
    const addon = reg.searchOf(tabId)
    if (!addon) return
    if (!value) {
      addon.clearDecorations()
      setRes(null)
      return
    }
    if (dir === -1) addon.findPrevious(value, { decorations })
    else addon.findNext(value, { decorations, incremental: dir === 0 })
  }

  return (
    <div className="searchbar">
      <Icon name="search" size={12} className="searchbar-icon" />
      <input
        ref={inputRef}
        className="mono"
        placeholder="find"
        spellCheck={false}
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          find(e.target.value, 0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            find(q, e.shiftKey ? -1 : 1)
          }
        }}
      />
      <span className="search-count mono">{res ? `${res.i}/${res.n}` : q ? '0' : ''}</span>
      <button className="ibtn" data-tip="Previous · ⇧⏎" onClick={() => find(q, -1)}>
        <Icon name="arrow-up" size={12} />
      </button>
      <button className="ibtn" data-tip="Next · ⏎" onClick={() => find(q, 1)}>
        <Icon name="arrow-down" size={12} />
      </button>
      <button
        className="ibtn"
        data-tip="Close · esc"
        onClick={() => {
          useStore.getState().setSearchTab(null)
          reg.focusComposer(tabId)
        }}
      >
        <Icon name="x" size={12} />
      </button>
    </div>
  )
}

function ExitOverlay({ tabId, code }: { tabId: string; code: number }): ReactElement {
  return (
    <div className="exit-overlay">
      <div className="exit-card">
        <div className="exit-glyph">
          <Icon name="terminal" size={17} />
        </div>
        <div className="exit-title">session ended</div>
        <div className="exit-code mono">{code === 0 ? 'exit 0 · clean' : `exit ${code}`}</div>
        <div className="exit-actions">
          <button className="btn primary" onClick={() => reg.respawn(tabId)}>
            <Icon name="restart" size={12} />
            <span>Restart</span>
            <kbd>⏎</kbd>
          </button>
          <button className="btn" onClick={() => closeTab(tabId)}>
            <span>Close</span>
            <kbd>⌘W</kbd>
          </button>
        </div>
      </div>
    </div>
  )
}
