// One styled output line: ANSI segments as spans, links and paths made live.

import type { CSSProperties, ReactElement, ReactNode } from 'react'
import type { BlockLine, Seg } from '../blocks'
import { ST_BOLD, ST_DIM, ST_INVERSE, ST_ITALIC, ST_STRIKE, ST_UNDER } from '../blocks'
import { xterm256 } from '../themes'

const RGB = 1 << 24

function cssColor(v: number): string | undefined {
  if (v < 0) return undefined
  if (v & RGB) {
    const rgb = v & 0xffffff
    return '#' + rgb.toString(16).padStart(6, '0')
  }
  return xterm256(v)
}

function segStyle(seg: Seg): CSSProperties | undefined {
  let color = cssColor(seg.fg)
  let background = cssColor(seg.bg)
  if (seg.st & ST_INVERSE) {
    const fg = color ?? 'var(--term-fg)'
    const bg = background ?? 'var(--bg-term)'
    color = bg
    background = fg
  }
  if (!color && !background) return undefined
  const style: CSSProperties = {}
  if (color) style.color = color
  if (background) style.backgroundColor = background
  return style
}

function segClass(seg: Seg): string | undefined {
  let cls = ''
  if (seg.st & ST_BOLD) cls += ' sb'
  if (seg.st & ST_DIM) cls += ' sd'
  if (seg.st & ST_ITALIC) cls += ' si'
  if (seg.st & ST_UNDER) cls += ' su'
  if (seg.st & ST_STRIKE) cls += ' sx'
  return cls ? cls.slice(1) : undefined
}

const URL_RE = /https?:\/\/[^\s<>")\]]+/g
const PATH_RE = /(?:^|(?<=\s))(?:~|\.{1,2})?\/[\w.@%+-]+(?:\/[\w.@%+-]+)+\/?/g

/** Split plain text into text / link / path nodes. */
function enliven(text: string, key: number, onPath?: (p: string) => void): ReactNode[] {
  const out: ReactNode[] = []
  const marks: { start: number; end: number; kind: 'url' | 'path' }[] = []
  for (const m of text.matchAll(URL_RE)) marks.push({ start: m.index, end: m.index + m[0].length, kind: 'url' })
  if (onPath) {
    for (const m of text.matchAll(PATH_RE)) {
      const inUrl = marks.some((k) => m.index >= k.start && m.index < k.end)
      if (!inUrl) marks.push({ start: m.index, end: m.index + m[0].length, kind: 'path' })
    }
  }
  if (!marks.length) return [text]
  marks.sort((a, b) => a.start - b.start)
  let pos = 0
  marks.forEach((mk, i) => {
    if (mk.start > pos) out.push(text.slice(pos, mk.start))
    const t = text.slice(mk.start, mk.end)
    if (mk.kind === 'url') {
      out.push(
        <a key={`${key}-${i}`} className="out-link" href={t} onClick={(e) => { e.preventDefault(); window.open(t) }}>
          {t}
        </a>
      )
    } else {
      out.push(
        <span key={`${key}-${i}`} className="out-path" role="button" onClick={() => onPath?.(t)}>
          {t}
        </span>
      )
    }
    pos = mk.end
  })
  if (pos < text.length) out.push(text.slice(pos))
  return out
}

export function LineView({
  line,
  caretCol,
  onPath
}: {
  line: BlockLine
  /** live canvas: draw the cursor at this column */
  caretCol?: number
  onPath?: (p: string) => void
}): ReactElement {
  const nodes: ReactNode[] = []
  let col = 0
  let caretPlaced = caretCol === undefined
  line.segs.forEach((seg, i) => {
    const style = segStyle(seg)
    const cls = segClass(seg)
    let content: ReactNode[] | string
    if (!caretPlaced && caretCol! >= col && caretCol! < col + seg.t.length) {
      const at = caretCol! - col
      content = [
        seg.t.slice(0, at),
        <span key="c" className="lb-caret">{seg.t[at] || ' '}</span>,
        seg.t.slice(at + 1)
      ]
      caretPlaced = true
    } else if (style === undefined && cls === undefined) {
      content = enliven(seg.t, i, onPath)
    } else {
      content = seg.t
    }
    col += seg.t.length
    if (style === undefined && cls === undefined && Array.isArray(content)) {
      nodes.push(...content)
    } else {
      nodes.push(
        <span key={i} className={cls} style={style}>
          {content}
        </span>
      )
    }
  })
  if (!caretPlaced) {
    if (caretCol! > col) nodes.push(' '.repeat(caretCol! - col))
    nodes.push(<span key="c" className="lb-caret"> </span>)
  }
  return <div className="out-line">{nodes.length ? nodes : ' '}</div>
}
