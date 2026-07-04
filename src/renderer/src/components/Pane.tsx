// A pane hosts one tab in one of three surfaces:
//   weave   — the block flow (primary; xterm runs invisibly underneath)
//   stage   — full-screen apps: the real grid rises inside a designed frame
//   classic — the honest raw terminal (⌘J, or shells without integration)

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { dispatch, openTabCtx } from '../actions'
import * as blocks from '../blocks'
import { Icon } from '../icons'
import { findTab, paneModeOf, runtimeOf, useStore } from '../store'
import * as reg from '../terminals'
import { ActivityDot } from './ActivityDot'
import { StageBar } from './Composer'
import { Flow } from './Flow'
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
  const mode = useStore((s) => paneModeOf(s, tabId))
  const focusedPane = useStore((s) => s.focusedPane)
  const searchOpen = useStore((s) => s.searchTabId === tabId)
  const welcomed = useStore((s) => s.settings.welcomed)
  const sidebarOpen = useStore((s) => s.sidebarOpen)
  const home = useStore((s) => s.homeDir)
  const setFocusedPane = useStore((s) => s.setFocusedPane)

  useEffect(() => {
    reg.markViewed(tabId)
  }, [tabId])

  // The stage inserts its frame bar above the grid — refit the pty to the
  // padding of whichever surface is showing.
  useEffect(() => {
    reg.fitSoon(tabId)
  }, [mode, tabId])

  const focused = !hasSibling || focusedPane === side

  // Type anywhere: printable keys land in the composer (or pass through to
  // the running program) without hunting for the input first.
  useEffect(() => {
    if (!focused) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key.length !== 1) return
      const el = document.activeElement
      if (
        el instanceof HTMLTextAreaElement ||
        el instanceof HTMLInputElement ||
        (el instanceof HTMLElement && el.isContentEditable)
      )
        return
      const s = useStore.getState()
      if (s.paletteOpen || s.settingsOpen || s.ctx || s.renamingTabId || s.renamingThreadId) return
      if (paneModeOf(s, tabId) !== 'weave') return
      e.preventDefault()
      if (runtimeOf(s, tabId).running) {
        reg.write(tabId, e.key)
        reg.focusTerm(tabId)
      } else {
        reg.insertToComposer(tabId, e.key)
        reg.focusComposer(tabId)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [focused, tabId])

  if (!tab || !thread) return null
  const pinnedHere = thread.splitOn && thread.pinnedTabId === tabId
  const noHooks = rt.integrated === false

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
          {mode === 'stage' && <span className="chip mono hue-chip">interactive</span>}
          {mode === 'classic' &&
            (noHooks ? (
              <span className="chip mono" data-tip="This shell has no Weft hooks — raw view">
                classic
              </span>
            ) : (
              <button
                className="chip mono no-drag"
                data-tip="Back to the weave · ⌘J"
                onClick={() => dispatch('composer:toggle')}
              >
                classic
              </button>
            ))}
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

        <div className={'pane-body m-' + mode}>
          <div className="underlay" aria-hidden={mode === 'weave'}>
            <TerminalView tabId={tabId} />
          </div>
          {mode === 'stage' && <StageBar tabId={tabId} />}
          {mode !== 'classic' && <Flow tabId={tabId} threadId={threadId} />}
          {searchOpen &&
            (mode === 'weave' ? <WeaveSearch tabId={tabId} /> : <TermSearch tabId={tabId} />)}
        </div>
      </div>

      {!welcomed && side === 'left' && <WelcomeCard />}
    </section>
  )
}

/** ⌘F over the woven blocks: match lines, hop between blocks, flash hits. */
function WeaveSearch({ tabId }: { tabId: string }): ReactElement {
  const [q, setQ] = useState('')
  const [idx, setIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const snap = useSyncExternalStore(
    (cb) => blocks.subscribeBlocks(tabId, cb),
    () => blocks.getBlocksSnapshot(tabId)
  )

  useEffect(() => {
    inputRef.current?.focus()
  }, [tabId])

  const hits = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return []
    const out: number[] = []
    for (const b of snap.blocks) {
      if (b.cmd.toLowerCase().includes(needle)) {
        out.push(b.id)
        continue
      }
      for (const line of b.lines) {
        if (blocks.lineText(line).toLowerCase().includes(needle)) {
          out.push(b.id)
          break
        }
      }
    }
    return out
  }, [q, snap])

  // Incremental: jump to the first hit as you type.
  useEffect(() => {
    if (hits.length) {
      setIdx(0)
      blocks.flowScrollToBlock(tabId, hits[0], true)
    }
  }, [hits, tabId])

  const go = (next: number): void => {
    if (!hits.length) return
    const i = ((next % hits.length) + hits.length) % hits.length
    setIdx(i)
    blocks.flowScrollToBlock(tabId, hits[i], true)
  }

  return (
    <div className="searchbar">
      <Icon name="search" size={12} className="searchbar-icon" />
      <input
        ref={inputRef}
        className="mono"
        placeholder="find in blocks"
        spellCheck={false}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            go(e.shiftKey ? idx - 1 : idx + 1)
          }
        }}
      />
      <span className="search-count mono">{q ? (hits.length ? `${idx + 1}/${hits.length}` : '0') : ''}</span>
      <button className="ibtn" data-tip="Previous · ⇧⏎" onClick={() => go(idx - 1)}>
        <Icon name="arrow-up" size={12} />
      </button>
      <button className="ibtn" data-tip="Next · ⏎" onClick={() => go(idx + 1)}>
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

/** ⌘F on the raw grid (stage & classic) — xterm's SearchAddon. */
function TermSearch({ tabId }: { tabId: string }): ReactElement {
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
