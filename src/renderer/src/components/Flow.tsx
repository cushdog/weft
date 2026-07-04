// The Flow: the woven session. A native DOM scroller where every command is
// a block tied to the selvage rail, the live command streams in place, and
// the composer is the loose end of the thread. This — not an xterm canvas —
// is the primary surface of a Weft tab.

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactElement } from 'react'
import { openFlowCtx } from '../actions'
import * as blocks from '../blocks'
import { Icon } from '../icons'
import { runtimeOf, useStore } from '../store'
import * as reg from '../terminals'
import { BlockView } from './Block'
import { Composer } from './Composer'
import { LiveBlock } from './LiveBlock'

const EMPTY: string[] = []

export function Flow({ tabId, threadId }: { tabId: string; threadId: string }): ReactElement {
  const snap = useSyncExternalStore(
    (cb) => blocks.subscribeBlocks(tabId, cb),
    () => blocks.getBlocksSnapshot(tabId)
  )
  const running = useStore((s) => runtimeOf(s, tabId).running)
  const [selected, setSelected] = useState<number | null>(null)
  const [pill, setPill] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)
  const pillRef = useRef(false)
  pillRef.current = pill

  const toBottom = (): void => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
    atBottom.current = true
    if (pillRef.current) setPill(false)
  }

  // Follow the live edge while the user is at the bottom; otherwise offer
  // the pill instead of yanking their reading position.
  useEffect(() => {
    return blocks.subscribeLive(tabId, () => {
      if (atBottom.current) requestAnimationFrame(toBottom)
      else if (!pillRef.current) setPill(true)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabId])

  useEffect(() => {
    if (atBottom.current) requestAnimationFrame(toBottom)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap.version])

  // Block navigation + search jumps, driven from outside (⌘↑/↓, ⌘F).
  useEffect(() => {
    const controls: blocks.FlowControls = {
      nav(dir) {
        const list = blocks.getBlocksSnapshot(tabId).blocks
        if (!list.length) return
        setSelected((cur) => {
          const idx = cur === null ? list.length : list.findIndex((b) => b.id === cur)
          const next = Math.max(0, Math.min(list.length - 1, (idx === -1 ? list.length : idx) + dir))
          const target = list[next]
          if (target) {
            scrollRef.current
              ?.querySelector(`[data-block="${target.id}"]`)
              ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
            return target.id
          }
          return cur
        })
      },
      scrollToLive: toBottom,
      scrollToBlock(id, flash) {
        const el = scrollRef.current?.querySelector(`[data-block="${id}"]`)
        if (!(el instanceof HTMLElement)) return
        el.scrollIntoView({ block: 'center' })
        if (flash) {
          el.classList.remove('flash')
          void el.offsetWidth
          el.classList.add('flash')
        }
      }
    }
    return blocks.registerFlow(tabId, controls)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabId])

  const onScroll = (): void => {
    const el = scrollRef.current
    if (!el) return
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 48
    atBottom.current = near
    if (near && pillRef.current) setPill(false)
  }

  const empty = snap.blocks.length === 0 && !running

  return (
    <div className="flow-wrap">
      <div
        className="flow"
        ref={scrollRef}
        onScroll={onScroll}
        onContextMenu={(e) => openFlowCtx(e, tabId)}
        onMouseUp={(e) => {
          // A click on bare flow (not a button/link, no text selected) means
          // "give me the prompt" — the whole surface routes to the composer.
          if (e.button !== 0) return
          const sel = window.getSelection()
          if (sel && !sel.isCollapsed) return
          if ((e.target as HTMLElement).closest('button, a, textarea, input, .out-path')) return
          reg.focusComposer(tabId)
        }}
      >
        <div className="weave">
          {empty ? <EmptyState tabId={tabId} threadId={threadId} /> : null}
          {snap.blocks.map((b) => (
            <BlockView
              key={b.id}
              block={b}
              tabId={tabId}
              threadId={threadId}
              selected={selected === b.id}
              onSelect={setSelected}
            />
          ))}
          <LiveBlock tabId={tabId} />
          <Composer key={tabId} tabId={tabId} threadId={threadId} />
        </div>
      </div>
      {pill && (
        <button className="live-pill mono" onClick={toBottom}>
          <Icon name="arrow-down" size={11} />
          <span>live</span>
        </button>
      )}
    </div>
  )
}

function EmptyState({ tabId, threadId }: { tabId: string; threadId: string }): ReactElement {
  const history = useStore((s) => s.history[threadId] ?? EMPTY)
  const claudeCommand = useStore((s) => s.settings.claudeCommand)
  const kind = useStore((s) => {
    for (const t of s.threads) {
      const tab = t.tabs.find((x) => x.id === tabId)
      if (tab) return tab.kind
    }
    return 'shell'
  })
  const chips = useMemo(() => {
    const out: string[] = []
    if (kind !== 'agent') out.push(claudeCommand)
    for (let i = history.length - 1; i >= 0 && out.length < 4; i--) {
      const h = history[i]
      if (!out.includes(h)) out.push(h)
    }
    return out
  }, [history, claudeCommand, kind])

  return (
    <div className="flow-empty">
      <i className="b-node first" aria-hidden />
      <div className="fe-title mono">a fresh thread</div>
      <div className="fe-sub">Run something below — every command becomes a block you can reread, copy and re-run.</div>
      {chips.length > 0 && (
        <div className="fe-chips">
          {chips.map((c) => (
            <button key={c} className="fe-chip mono" onClick={() => reg.runCommand(tabId, threadId, c)}>
              {c.length > 42 ? c.slice(0, 41) + '…' : c}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
