import { useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { useStore, visibleTabs } from '../store'
import { Pane } from './Pane'

export function PaneArea(): ReactElement {
  const thread = useStore((s) => s.threads.find((t) => t.id === s.activeThreadId))
  const prevActive = useStore((s) => s.prevActive)
  const setSplitRatio = useStore((s) => s.setSplitRatio)
  const areaRef = useRef<HTMLDivElement>(null)
  const [dragRatio, setDragRatio] = useState<number | null>(null)

  const v = visibleTabs(thread, prevActive)
  if (!thread || !v.left) {
    return <div className="pane-area" />
  }
  const ratio = dragRatio ?? thread.splitRatio

  const startDrag = (e: React.PointerEvent<HTMLDivElement>): void => {
    const area = areaRef.current
    if (!area) return
    e.preventDefault()
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent): void => {
      const rect = area.getBoundingClientRect()
      const r = (ev.clientX - rect.left) / Math.max(1, rect.width)
      setDragRatio(Math.min(0.75, Math.max(0.25, r)))
    }
    const up = (ev: PointerEvent): void => {
      const rect = area.getBoundingClientRect()
      const r = (ev.clientX - rect.left) / Math.max(1, rect.width)
      setSplitRatio(thread.id, r)
      setDragRatio(null)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  return (
    <div
      className={'pane-area' + (v.right ? ' split' : '') + (dragRatio !== null ? ' resizing' : '')}
      ref={areaRef}
    >
      <Pane
        key={v.left}
        tabId={v.left}
        threadId={thread.id}
        side="left"
        hasSibling={!!v.right}
        style={v.right ? { flexBasis: `${ratio * 100}%` } : undefined}
      />
      {v.right && (
        <>
          <div className="divider" onPointerDown={startDrag}>
            <div className="divider-line" />
          </div>
          <Pane
            key={v.right}
            tabId={v.right}
            threadId={thread.id}
            side="right"
            hasSibling
            style={{ flexBasis: `${(1 - ratio) * 100}%` }}
          />
        </>
      )}
    </div>
  )
}
