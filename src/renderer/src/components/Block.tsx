// One woven exchange: rail node + command header + styled output.
// Open section at rest; hover/selection raises a soft card; failures keep a
// persistent tinted wash (the "hybrid weave").

import { memo, useMemo, useState } from 'react'
import type { ReactElement, ReactNode } from 'react'
import type { CmdBlock } from '../blocks'
import { blockText } from '../blocks'
import { Icon } from '../icons'
import { useStore } from '../store'
import * as reg from '../terminals'
import { LineView } from './Line'

export function fmtDur(ms: number): string {
  if (ms < 1000) return `${Math.max(0, Math.round(ms))}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)}s`
  const m = Math.floor(ms / 60_000)
  const s = Math.round((ms % 60_000) / 1000)
  return `${m}m ${s.toString().padStart(2, '0')}s`
}

export function fmtTime(t: number): string {
  const d = new Date(t)
  return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`
}

/** Light command tinting: verb, flags, strings, paths. Not a highlighter. */
export function CmdText({ cmd }: { cmd: string }): ReactElement {
  const parts = useMemo(() => {
    const out: ReactNode[] = []
    const re = /("[^"]*"?|'[^']*'?|\S+|\s+)/g
    let first = true
    let i = 0
    for (const m of cmd.matchAll(re)) {
      const t = m[0]
      if (/^\s+$/.test(t)) {
        out.push(t)
        continue
      }
      let cls = ''
      if (first) {
        cls = 'ct-cmd'
        first = false
      } else if (t.startsWith('"') || t.startsWith("'")) cls = 'ct-str'
      else if (t.startsWith('-')) cls = 'ct-flag'
      else if (t.includes('/')) cls = 'ct-path'
      out.push(cls ? <span key={i} className={cls}>{t}</span> : t)
      i++
    }
    return out
  }, [cmd])
  return <span className="b-cmd">{parts}</span>
}

const COLLAPSE_AT = 64
const HEAD = 6
const TAIL = 26

export const BlockView = memo(function BlockView({
  block,
  tabId,
  threadId,
  selected,
  onSelect
}: {
  block: CmdBlock
  tabId: string
  threadId: string
  selected: boolean
  onSelect: (id: number | null) => void
}): ReactElement {
  const toast = useStore((s) => s.toast)
  const [expanded, setExpanded] = useState(false)

  if (block.kind === 'note') {
    return (
      <div className={'b-note tone-' + (block.noteTone ?? 'info')} data-block={block.id}>
        <i className="b-node note" aria-hidden />
        <span className="mono">{block.cmd}</span>
        <span className="b-note-time mono">{fmtTime(block.startedAt)}</span>
      </div>
    )
  }

  const failed = block.exit !== null && block.exit !== 0
  const dur = block.endedAt !== null ? block.endedAt - block.startedAt : 0
  const collapsible = block.lines.length > COLLAPSE_AT
  const shown: { line: (typeof block.lines)[number]; i: number }[] = []
  let seam = 0
  if (collapsible && !expanded) {
    block.lines.slice(0, HEAD).forEach((line, i) => shown.push({ line, i }))
    seam = block.lines.length - HEAD - TAIL
    block.lines.slice(-TAIL).forEach((line, j) => shown.push({ line, i: block.lines.length - TAIL + j }))
  } else {
    block.lines.forEach((line, i) => shown.push({ line, i }))
  }

  const isApp = block.kind === 'app'
  const copy = (text: string, what: string): void => {
    void navigator.clipboard.writeText(text)
    toast(what + ' copied', 'check')
  }
  const sendToClaude = (): void => {
    const tail = block.lines.slice(-40).map((l) => l.segs.map((s) => s.t).join('')).join('\n')
    const ok = reg.writeToAgent(threadId, `$ ${block.cmd}\n${tail}`)
    toast(ok ? 'Sent to Claude' : 'No running Claude tab in this thread', ok ? 'send' : 'alert')
  }

  return (
    <article
      className={
        'xblock' + (failed ? ' failed' : '') + (selected ? ' selected' : '') + (isApp ? ' app' : '')
      }
      data-block={block.id}
      onClick={() => onSelect(selected ? null : block.id)}
    >
      <button
        className={'b-node' + (failed ? ' fail' : isApp ? ' appnode' : ' ok')}
        data-tip={failed ? `exited ${block.exit}` : isApp ? 'interactive session' : 'done'}
        onClick={(e) => {
          e.stopPropagation()
          onSelect(selected ? null : block.id)
        }}
        aria-label={failed ? `command failed with exit ${block.exit}` : 'command'}
      />
      <header className="b-head">
        <span className={'b-glyph mono' + (isApp ? ' spark' : '')} aria-hidden>
          {isApp ? '✳' : '❯'}
        </span>
        <CmdText cmd={block.cmd || '(command)'} />
        <span className="b-meta mono">
          {isApp && <span className="b-app-tag">interactive</span>}
          {failed && <span className="b-exit">exit {block.exit}</span>}
          <span className="b-dur">{fmtDur(dur)}</span>
          <span className="b-time">{fmtTime(block.startedAt)}</span>
        </span>
        <span className="b-actions" onClick={(e) => e.stopPropagation()}>
          {!isApp && (
            <button className="ibtn mini" data-tip="Copy output" onClick={() => copy(blockText(block), 'Output')}>
              <Icon name="copy" size={12} />
            </button>
          )}
          <button className="ibtn mini" data-tip="Copy command" onClick={() => copy(block.cmd, 'Command')}>
            <Icon name="clipboard" size={12} />
          </button>
          <button
            className="ibtn mini"
            data-tip="Run again"
            onClick={() => reg.runCommand(tabId, threadId, block.cmd)}
          >
            <Icon name="restart" size={12} />
          </button>
          <button className="ibtn mini" data-tip="Send to Claude" onClick={sendToClaude}>
            <Icon name="sparkle" size={12} />
          </button>
          {collapsible && (
            <button
              className="ibtn mini"
              data-tip={expanded ? 'Collapse output' : 'Expand output'}
              onClick={() => setExpanded((v) => !v)}
            >
              <Icon name={expanded ? 'arrow-up' : 'arrow-down'} size={12} />
            </button>
          )}
        </span>
      </header>
      {(shown.length > 0 || block.hiddenLines > 0) && (
        <div className="b-out mono" onClick={(e) => e.stopPropagation()}>
          {block.hiddenLines > 0 && (
            <div className="b-seam static">· {block.hiddenLines.toLocaleString()} earlier lines trimmed ·</div>
          )}
          {shown.map(({ line, i }, idx) => {
            const nodes: ReactNode[] = []
            if (seam > 0 && idx === HEAD) {
              nodes.push(
                <button key="seam" className="b-seam" onClick={() => setExpanded(true)}>
                  ⋯ {seam.toLocaleString()} lines folded — show all
                </button>
              )
            }
            nodes.push(
              <LineView key={i} line={line} onPath={(p) => reg.insertOrWrite(tabId, p)} />
            )
            return nodes
          })}
          {collapsible && expanded && (
            <button className="b-seam" onClick={() => setExpanded(false)}>
              fold output
            </button>
          )}
        </div>
      )}
    </article>
  )
})
