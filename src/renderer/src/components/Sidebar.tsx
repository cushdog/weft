import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, MutableRefObject, ReactElement } from 'react'
import type { TabState, ThreadState } from '../../../shared/types'
import { closeTab, dispatch, newTab, newThread, openTabCtx, openThreadCtx, selectTab } from '../actions'
import { Icon, WeftMark } from '../icons'
import { useStore } from '../store'
import { hueFor } from '../themes'
import { ActivityDot, useThreadAttention, useThreadBusy } from './ActivityDot'

const ROW = 28

export function Sidebar(): ReactElement {
  const threads = useStore((s) => s.threads)
  const width = useStore((s) => s.sidebarWidth)
  const setWidth = useStore((s) => s.setSidebarWidth)

  const startResize = (e: React.PointerEvent<HTMLDivElement>): void => {
    e.preventDefault()
    const startX = e.clientX
    const startW = width
    const move = (ev: PointerEvent): void => setWidth(startW + ev.clientX - startX)
    const up = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  return (
    <aside className="sidebar" style={{ width }}>
      <div className="sb-top">
        <span className="wordmark mono">
          <WeftMark size={15} />
          <span>weft</span>
        </span>
        <span className="spacer" />
        <button className="ibtn no-drag" data-tip="Hide sidebar · ⌘B" onClick={() => dispatch('sidebar')}>
          <Icon name="sidebar" size={13} />
        </button>
      </div>
      <div className="sb-label mono">threads</div>
      <div className="threads">
        {threads.map((t) => (
          <ThreadSection key={t.id} thread={t} />
        ))}
        <button className="sb-newthread" onClick={() => newThread(false)}>
          <Icon name="plus" size={13} />
          <span>new thread</span>
          <kbd className="mono">⌘N</kbd>
        </button>
      </div>
      <div className="sb-foot">
        <button className="ibtn" data-tip="Settings · ⌘," onClick={() => dispatch('settings')}>
          <Icon name="gear" />
        </button>
        <ThemeToggle />
        <span className="spacer" />
        <button className="ibtn" data-tip="Command palette · ⌘P" onClick={() => dispatch('palette')}>
          <Icon name="command" />
        </button>
      </div>
      <div className="sb-resize" onPointerDown={startResize} />
    </aside>
  )
}

function ThemeToggle(): ReactElement {
  const theme = useStore((s) => s.settings.theme)
  return (
    <button
      className="ibtn"
      data-tip={theme === 'dusk' ? 'Switch to Dawn' : 'Switch to Dusk'}
      onClick={() => dispatch('theme:toggle')}
    >
      <Icon name={theme === 'dusk' ? 'sun' : 'moon'} />
    </button>
  )
}

function ThreadSection({ thread }: { thread: ThreadState }): ReactElement {
  const isActive = useStore((s) => s.activeThreadId === thread.id)
  const theme = useStore((s) => s.settings.theme)
  const renaming = useStore((s) => s.renamingThreadId === thread.id)
  const busy = useThreadBusy(thread.tabs.map((t) => t.id))
  const attention = useThreadAttention(thread.tabs.map((t) => t.id))
  const hue = hueFor(thread.hue, theme)

  const activate = (): void => {
    const tabId = thread.activeTabId ?? thread.tabs[0]?.id
    if (tabId) selectTab(thread.id, tabId)
  }

  return (
    <div className={'thread' + (isActive ? ' active' : '')} style={{ '--hue': hue } as CSSProperties}>
      <div
        className="thread-head"
        onClick={activate}
        onDoubleClick={() => useStore.getState().setRenamingThread(thread.id)}
        onContextMenu={(e) => openThreadCtx(e, thread.id)}
      >
        <button
          className={'chev' + (thread.collapsed ? '' : ' open')}
          data-tip={thread.collapsed ? 'Expand' : 'Collapse'}
          onClick={(e) => {
            e.stopPropagation()
            useStore.getState().toggleCollapsed(thread.id)
          }}
        >
          <Icon name="chevron" size={11} />
        </button>
        <span className={'thread-dot' + (busy ? ' busy' : '') + (attention ? ' attn' : '')} />
        {renaming ? (
          <InlineRename
            initial={thread.name}
            onCommit={(v) => {
              useStore.getState().renameThread(thread.id, v)
              useStore.getState().setRenamingThread(null)
            }}
            onCancel={() => useStore.getState().setRenamingThread(null)}
          />
        ) : (
          <span className="thread-name">{thread.name}</span>
        )}
        <span className="spacer" />
        <span className="thread-count mono">{thread.tabs.length}</span>
        <span className="thread-actions">
          <button
            className="ibtn mini"
            data-tip="New tab · ⌘T"
            onClick={(e) => {
              e.stopPropagation()
              newTab('shell', thread.id)
            }}
          >
            <Icon name="plus" size={12} />
          </button>
          <button
            className="ibtn mini"
            data-tip="Thread menu"
            onClick={(e) => {
              e.stopPropagation()
              openThreadCtx({ preventDefault: () => {}, clientX: e.clientX, clientY: e.clientY }, thread.id)
            }}
          >
            <Icon name="dots" size={12} />
          </button>
        </span>
      </div>
      <div className={'thread-body' + (thread.collapsed ? ' collapsed' : '')}>
        <div className="thread-body-inner">
          <TabList thread={thread} />
        </div>
      </div>
    </div>
  )
}

function TabList({ thread }: { thread: ThreadState }): ReactElement {
  const rowRefs = useRef(new Map<string, HTMLDivElement>())
  const [indTop, setIndTop] = useState<number | null>(null)
  const [drag, setDrag] = useState<{ id: string; dy: number; from: number; over: number } | null>(null)
  const squelch = useRef(false)
  const order = thread.tabs.map((t) => t.id).join('|')

  useLayoutEffect(() => {
    const id = thread.activeTabId
    const el = id ? rowRefs.current.get(id) : null
    setIndTop(el ? el.offsetTop : null)
  }, [thread.activeTabId, order])

  const startDrag = (e: React.PointerEvent, tab: TabState, index: number): void => {
    if (e.button !== 0) return
    if ((e.target as HTMLElement).closest('button, input')) return
    const startY = e.clientY
    let started = false
    const move = (ev: PointerEvent): void => {
      const dy = ev.clientY - startY
      if (!started && Math.abs(dy) < 4) return
      started = true
      squelch.current = true
      const over = Math.max(0, Math.min(thread.tabs.length - 1, index + Math.round(dy / ROW)))
      setDrag({ id: tab.id, dy, from: index, over })
    }
    const up = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setDrag((d) => {
        if (d && d.over !== d.from) useStore.getState().reorderTab(thread.id, d.from, d.over)
        return null
      })
      setTimeout(() => {
        squelch.current = false
      }, 0)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const shiftFor = (index: number): number => {
    if (!drag || index === drag.from) return 0
    if (drag.from < drag.over && index > drag.from && index <= drag.over) return -ROW
    if (drag.from > drag.over && index >= drag.over && index < drag.from) return ROW
    return 0
  }

  return (
    <div className={'tabs' + (drag ? ' is-dragging' : '')}>
      {indTop !== null && <span className="tab-indicator" style={{ top: indTop + 6 }} />}
      {thread.tabs.map((tab, i) => (
        <TabRow
          key={tab.id}
          tab={tab}
          thread={thread}
          dragging={drag?.id === tab.id}
          shift={drag ? (drag.id === tab.id ? drag.dy : shiftFor(i)) : 0}
          onPointerDown={(e) => startDrag(e, tab, i)}
          refCb={(el) => {
            if (el) rowRefs.current.set(tab.id, el)
            else rowRefs.current.delete(tab.id)
          }}
          squelch={squelch}
        />
      ))}
    </div>
  )
}

function TabRow({
  tab,
  thread,
  dragging,
  shift,
  onPointerDown,
  refCb,
  squelch
}: {
  tab: TabState
  thread: ThreadState
  dragging: boolean
  shift: number
  onPointerDown: (e: React.PointerEvent) => void
  refCb: (el: HTMLDivElement | null) => void
  squelch: MutableRefObject<boolean>
}): ReactElement {
  const renaming = useStore((s) => s.renamingTabId === tab.id)
  const pinned = thread.splitOn && thread.pinnedTabId === tab.id
  return (
    <div
      ref={refCb}
      className={
        'tab-row' + (thread.activeTabId === tab.id ? ' active' : '') + (dragging ? ' drag' : '')
      }
      style={shift ? { transform: `translateY(${shift}px)` } : undefined}
      onPointerDown={onPointerDown}
      onClick={() => {
        if (!squelch.current) selectTab(thread.id, tab.id)
      }}
      onDoubleClick={() => useStore.getState().setRenamingTab(tab.id)}
      onContextMenu={(e) => openTabCtx(e, thread.id, tab.id)}
    >
      <span className={'tab-glyph mono' + (tab.kind === 'agent' ? ' agent' : '')}>
        {tab.kind === 'agent' ? <Icon name="sparkle" size={11} /> : '$'}
      </span>
      {renaming ? (
        <InlineRename
          initial={tab.title}
          onCommit={(v) => {
            useStore.getState().renameTab(tab.id, v)
            useStore.getState().setRenamingTab(null)
          }}
          onCancel={() => useStore.getState().setRenamingTab(null)}
        />
      ) : (
        <span className="tab-title">{tab.title}</span>
      )}
      {pinned && <Icon name="pin" size={10} className="tab-pin" />}
      <span className="spacer" />
      <ActivityDot tabId={tab.id} />
      <button
        className="tab-close ibtn mini"
        data-tip="Close · ⌘W"
        onClick={(e) => {
          e.stopPropagation()
          closeTab(tab.id)
        }}
      >
        <Icon name="x" size={11} />
      </button>
    </div>
  )
}

function InlineRename({
  initial,
  onCommit,
  onCancel
}: {
  initial: string
  onCommit: (v: string) => void
  onCancel: () => void
}): ReactElement {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const el = ref.current
    if (el) {
      el.focus()
      el.select()
    }
  }, [])
  return (
    <input
      ref={ref}
      className="rename"
      defaultValue={initial}
      spellCheck={false}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          onCommit((e.target as HTMLInputElement).value)
        }
        if (e.key === 'Escape') {
          e.stopPropagation()
          onCancel()
        }
      }}
      onBlur={(e) => onCommit(e.target.value)}
    />
  )
}
