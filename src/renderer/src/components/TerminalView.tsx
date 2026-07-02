import { useEffect, useRef } from 'react'
import type { ReactElement } from 'react'
import { openTermCtx } from '../actions'
import * as reg from '../terminals'

export function TerminalView({ tabId }: { tabId: string }): ReactElement {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    reg.attach(tabId, el)
    const ro = new ResizeObserver(() => reg.fitSoon(tabId))
    ro.observe(el)
    return () => {
      ro.disconnect()
      reg.detach(tabId)
    }
  }, [tabId])

  return <div className="termhost" ref={ref} onContextMenu={(e) => openTermCtx(e, tabId)} />
}
