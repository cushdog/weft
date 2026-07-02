import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { dispatch, focusedTabId, paletteActions, selectTab } from '../actions'
import { fuzzyMatch, highlightSegments } from '../fuzzy'
import { Icon } from '../icons'
import type { IconName } from '../icons'
import { useStore } from '../store'
import * as reg from '../terminals'

interface Item {
  key: string
  section: string
  label: string
  icon: IconName
  kbd?: string
  score: number
  indices: number[]
  run(): void
}

export function CommandPalette(): ReactElement | null {
  const open = useStore((s) => s.paletteOpen)
  const threads = useStore((s) => s.threads)
  const activeThreadId = useStore((s) => s.activeThreadId)
  const history = useStore((s) => s.history)
  const [query, setQuery] = useState('')
  const [sel, setSel] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) {
      setQuery('')
      setSel(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  const items = useMemo((): Item[] => {
    if (!open) return []
    const out: Item[] = []
    const push = (
      section: string,
      label: string,
      icon: IconName,
      run: () => void,
      kbd?: string
    ): void => {
      const m = fuzzyMatch(query, label)
      if (!m) return
      out.push({ key: section + label, section, label, icon, kbd, score: m.score, indices: m.indices, run })
    }
    for (const a of paletteActions) {
      push('actions', a.label, a.icon, () => dispatch(a.action), a.kbd)
    }
    for (const th of threads) {
      for (const tab of th.tabs) {
        push('go to', `${th.name} — ${tab.title}`, tab.kind === 'agent' ? 'sparkle' : 'terminal', () =>
          selectTab(th.id, tab.id)
        )
      }
    }
    const recent = activeThreadId ? (history[activeThreadId] ?? []) : []
    for (const cmd of [...recent].slice(-12).reverse()) {
      push('run again', cmd, 'return', () => {
        const id = focusedTabId()
        if (!id) return
        if (!reg.insertToComposer(id, cmd)) reg.write(id, cmd)
        reg.focusComposer(id)
      })
    }
    if (query) out.sort((a, b) => b.score - a.score)
    return out.slice(0, 40)
  }, [open, query, threads, activeThreadId, history])

  useEffect(() => {
    setSel(0)
  }, [query])

  useEffect(() => {
    const el = listRef.current?.querySelector('.pal-item.sel')
    el?.scrollIntoView({ block: 'nearest' })
  }, [sel, items])

  if (!open) return null

  const close = (): void => useStore.getState().setPaletteOpen(false)
  const exec = (item: Item): void => {
    close()
    item.run()
  }

  return (
    <div className="pal-layer" onMouseDown={close}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()}>
        <div className="pal-input-row">
          <Icon name="command" size={14} className="pal-glyph" />
          <input
            ref={inputRef}
            className="pal-input"
            placeholder="Type a command, tab, or past command…"
            value={query}
            spellCheck={false}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setSel((v) => Math.min(items.length - 1, v + 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setSel((v) => Math.max(0, v - 1))
              } else if (e.key === 'Enter') {
                e.preventDefault()
                const item = items[sel]
                if (item) exec(item)
              }
            }}
          />
          <kbd className="mono pal-esc">esc</kbd>
        </div>
        <div className="pal-list" ref={listRef}>
          {items.length === 0 && <div className="pal-empty mono">nothing matches “{query}”</div>}
          {items.map((item, i) => {
            const header = i === 0 || items[i - 1].section !== item.section
            return (
              <div key={item.key}>
                {header && <div className="pal-section mono">{item.section}</div>}
                <button
                  className={'pal-item' + (i === sel ? ' sel' : '')}
                  onMouseEnter={() => setSel(i)}
                  onClick={() => exec(item)}
                >
                  <Icon name={item.icon} size={14} className="pal-icon" />
                  <span className="pal-label">
                    {highlightSegments(item.label, item.indices).map((seg, j) =>
                      seg.hit ? <mark key={j}>{seg.text}</mark> : <span key={j}>{seg.text}</span>
                    )}
                  </span>
                  {item.kbd && <span className="pal-kbd mono">{item.kbd}</span>}
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
