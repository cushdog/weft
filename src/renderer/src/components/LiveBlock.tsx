// The live exchange: a command that is running right now. Re-renders the
// buffer region under it every animation tick, so spinners, progress bars
// and repainting UIs (Claude Code) are alive — with a caret at the real
// cursor cell. Keys pass through while it runs.

import { useEffect, useState, useSyncExternalStore } from 'react'
import type { ReactElement } from 'react'
import { getLiveSnapshot, subscribeLive } from '../blocks'
import { Icon } from '../icons'
import * as reg from '../terminals'
import { CmdText, fmtDur } from './Block'
import { LineView } from './Line'

function Timer({ since }: { since: number }): ReactElement {
  const [, force] = useState(0)
  useEffect(() => {
    const t = setInterval(() => force((n) => n + 1), 500)
    return () => clearInterval(t)
  }, [])
  return <span className="b-dur live">{fmtDur(Date.now() - since)}</span>
}

export function LiveBlock({ tabId }: { tabId: string }): ReactElement | null {
  const snap = useSyncExternalStore(
    (cb) => subscribeLive(tabId, cb),
    () => getLiveSnapshot(tabId)
  )
  const live = snap.live
  if (!live) return null

  return (
    <article className="xblock live" data-block={live.id}>
      <i className="b-node running" aria-hidden />
      <header className="b-head">
        <span className="b-glyph mono" aria-hidden>
          ❯
        </span>
        {live.cmd ? <CmdText cmd={live.cmd} /> : <span className="b-cmd dim-cmd">running…</span>}
        <span className="b-meta mono">
          <Timer since={live.startedAt} />
        </span>
        <span className="b-actions show">
          <button
            className="ibtn mini"
            data-tip="Interrupt · ⌃C"
            onClick={() => reg.interrupt(tabId)}
          >
            <Icon name="x" size={12} />
          </button>
        </span>
      </header>
      <div
        className="b-out mono lb-canvas"
        onClick={() => reg.focusTerm(tabId)}
      >
        {snap.hidden > 0 && (
          <div className="b-seam static">· earlier output folds in when the command finishes ·</div>
        )}
        {live.lines.map((line, i) => (
          <LineView key={i} line={line} caretCol={snap.cursor?.row === i ? snap.cursor.col : undefined} />
        ))}
      </div>
    </article>
  )
}
