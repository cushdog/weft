// The composer — the loose end of the thread. It renders as the *next
// block* at the tail of the flow: same rail, same glyph, same type. Submit
// and the line is woven into a live block above; while that command runs
// the composer becomes a slim conduit (keys pass through to the program);
// when the session dies it becomes the restart row.

import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { closeTab, focusedTabId } from '../actions'
import { fuzzyMatch } from '../fuzzy'
import { Icon } from '../icons'
import { runtimeOf, useStore } from '../store'
import * as reg from '../terminals'
import { fmtDur } from './Block'

const api = window.weft
const EMPTY: string[] = []
const MAX_LINES = 8

interface CompleteMenu {
  kind: 'complete'
  items: string[] // full replacement tokens
  display: string[] // names shown in the menu
  range: [number, number]
  sel: number
}

interface HistoryMenu {
  kind: 'history'
  sel: number
}

type Menu = CompleteMenu | HistoryMenu

export function Composer({ tabId, threadId }: { tabId: string; threadId: string }): ReactElement {
  const settings = useStore((s) => s.settings)
  const rt = useStore((s) => runtimeOf(s, tabId))
  const history = useStore((s) => s.history[threadId] ?? EMPTY)
  const tabCwd = useStore((s) => {
    for (const t of s.threads) {
      const tab = t.tabs.find((x) => x.id === tabId)
      if (tab) return tab.cwd
    }
    return ''
  })

  const [value, setValue] = useState(() => reg.getDraft(tabId))
  const [manualMask, setManualMask] = useState(false)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [focused, setFocused] = useState(false)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const histIdx = useRef<number | null>(null)
  const savedDraft = useRef('')
  const isMasked = rt.masked || manualMask
  const maskedRef = useRef(isMasked)
  maskedRef.current = isMasked

  const uniqHistory = useMemo(() => [...new Set(history)], [history])

  // Draft survives tab switches and app restarts within the session.
  useEffect(() => {
    reg.setDraft(tabId, value)
  }, [tabId, value])

  const insertRef = useRef<(text: string) => void>(() => {})
  insertRef.current = (text: string): void => {
    const ta = taRef.current
    if (!ta) {
      setValue((v) => v + text)
      return
    }
    const start = ta.selectionStart ?? value.length
    const end = ta.selectionEnd ?? start
    const next = value.slice(0, start) + text + value.slice(end)
    setValue(next)
    requestAnimationFrame(() => {
      ta.focus()
      ta.setSelectionRange(start + text.length, start + text.length)
    })
  }

  useEffect(
    () =>
      reg.registerComposer(tabId, {
        focus: () => (maskedRef.current ? inputRef.current : taRef.current)?.focus(),
        insert: (text) => insertRef.current(text)
      }),
    [tabId]
  )

  // A command (or a full-screen app) just finished: the prompt variant is
  // only now in the DOM, so this — not the engine's synchronous callback —
  // is the moment the composer can actually take the keys back.
  const wasRunning = useRef(rt.running)
  useEffect(() => {
    if (wasRunning.current && !rt.running && rt.exited === null && focusedTabId() === tabId) {
      ;(maskedRef.current ? inputRef.current : taRef.current)?.focus()
    }
    wasRunning.current = rt.running
  }, [rt.running, rt.exited, tabId])

  // Auto-grow the draft with the flow's own rhythm.
  useEffect(() => {
    const ta = taRef.current
    if (!ta) return
    ta.style.height = '0px'
    const line = Math.round(settings.fontSize * 1.5)
    ta.style.height = Math.min(ta.scrollHeight, line * MAX_LINES) + 'px'
  }, [value, isMasked, settings.fontSize, rt.running])

  const historyItems = useMemo(() => {
    if (menu?.kind !== 'history') return EMPTY
    const rev = [...uniqHistory].reverse()
    const q = value.trim()
    if (!q) return rev.slice(0, 24)
    return rev
      .map((h) => ({ h, m: fuzzyMatch(q, h) }))
      .filter((x) => x.m)
      .sort((a, b) => b.m!.score - a.m!.score)
      .slice(0, 24)
      .map((x) => x.h)
  }, [menu?.kind, uniqHistory, value])

  const menuItems = menu?.kind === 'history' ? historyItems : (menu?.display ?? EMPTY)
  const menuSel = menu ? Math.min(menu.sel, Math.max(0, menuItems.length - 1)) : 0

  const ghost = useMemo(() => {
    if (!value || isMasked || menu || value.includes('\n')) return ''
    for (let i = uniqHistory.length - 1; i >= 0; i--) {
      const h = uniqHistory[i]
      if (h.startsWith(value) && h !== value) return h.slice(value.length)
    }
    return ''
  }, [value, uniqHistory, isMasked, menu])

  const caretToEnd = (): void => {
    requestAnimationFrame(() => {
      const ta = taRef.current
      if (ta) ta.setSelectionRange(ta.value.length, ta.value.length)
    })
  }

  const resetTransient = (): void => {
    setMenu(null)
    histIdx.current = null
  }

  const submit = (): void => {
    const text = value.replace(/\n+$/, '')
    if (isMasked) {
      // Masked input goes straight to the program — never a block, never history.
      reg.write(tabId, text + '\r')
      setValue('')
      setManualMask(false)
      useStore.getState().setRuntime(tabId, { masked: false })
      resetTransient()
      return
    }
    if (!text.trim()) {
      reg.write(tabId, '\r')
      setValue('')
      return
    }
    reg.runCommand(tabId, threadId, text)
    setValue('')
    resetTransient()
  }

  const stepHistory = (dir: -1 | 1): boolean => {
    if (!uniqHistory.length) return false
    let idx = histIdx.current
    if (idx === null) {
      if (dir === 1) return false
      savedDraft.current = value
      idx = uniqHistory.length - 1
    } else {
      idx += dir
    }
    if (idx >= uniqHistory.length) {
      histIdx.current = null
      setValue(savedDraft.current)
      caretToEnd()
      return true
    }
    idx = Math.max(0, idx)
    histIdx.current = idx
    setValue(uniqHistory[idx])
    caretToEnd()
    return true
  }

  const applyMenu = (i: number): void => {
    if (!menu) return
    if (menu.kind === 'history') {
      const item = historyItems[i]
      if (item !== undefined) {
        setValue(item)
        caretToEnd()
      }
      setMenu(null)
    } else {
      const item = menu.items[i]
      if (item !== undefined) {
        const [start, end] = menu.range
        const next = value.slice(0, start) + item + value.slice(end)
        setValue(next)
        requestAnimationFrame(() => {
          const ta = taRef.current
          if (ta) ta.setSelectionRange(start + item.length, start + item.length)
        })
      }
      setMenu(null)
    }
  }

  const complete = async (): Promise<void> => {
    const ta = taRef.current
    if (!ta) return
    const caret = ta.selectionStart ?? value.length
    const before = value.slice(0, caret)
    const m = before.match(/(?:^|\s)((?:\\ |\S)*)$/)
    const token = m ? m[1] : ''
    if (!token) {
      if (!value.trim()) setMenu({ kind: 'history', sel: 0 })
      return
    }
    if (!/^[~./]/.test(token) && !token.includes('/')) return
    const tokenStart = caret - token.length
    const raw = token.replace(/\\ /g, ' ')
    const slash = raw.lastIndexOf('/')
    const dirPart = slash === -1 ? '' : raw.slice(0, slash + 1)
    const prefix = slash === -1 ? raw : raw.slice(slash + 1)
    const base =
      dirPart === ''
        ? tabCwd || '.'
        : dirPart.startsWith('~') || dirPart.startsWith('/')
          ? dirPart
          : (tabCwd ? tabCwd + '/' : '') + dirPart
    const entries = await api.sys.readDir(base)
    const showHidden = prefix.startsWith('.')
    const matches = entries
      .filter(
        (en) =>
          en.name.toLowerCase().startsWith(prefix.toLowerCase()) &&
          (showHidden || !en.name.startsWith('.'))
      )
      .sort((a, b) => (b.isDir ? 1 : 0) - (a.isDir ? 1 : 0) || a.name.localeCompare(b.name))
      .slice(0, 40)
    if (!matches.length) return
    const mk = (en: { name: string; isDir: boolean }): string =>
      dirPart + en.name.replace(/ /g, '\\ ') + (en.isDir ? '/' : '')
    if (matches.length === 1) {
      const item = mk(matches[0])
      const next = value.slice(0, tokenStart) + item + value.slice(caret)
      setValue(next)
      requestAnimationFrame(() => {
        const el = taRef.current
        if (el) el.setSelectionRange(tokenStart + item.length, tokenStart + item.length)
      })
      return
    }
    setMenu({
      kind: 'complete',
      items: matches.map(mk),
      display: matches.map((en) => en.name + (en.isDir ? '/' : '')),
      range: [tokenStart, caret],
      sel: 0
    })
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (menu && menuItems.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const d = e.key === 'ArrowDown' ? 1 : -1
        setMenu({ ...menu, sel: (menuSel + d + menuItems.length) % menuItems.length })
        return
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        applyMenu(menuSel)
        return
      }
      if (e.key === 'Tab') {
        e.preventDefault()
        if (menu.kind === 'complete') {
          setMenu({ ...menu, sel: (menuSel + 1) % menuItems.length })
        } else {
          applyMenu(menuSel)
        }
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setMenu(null)
        return
      }
    }

    const caret = taRef.current?.selectionStart ?? 0
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
      return
    }
    if (e.key === 'ArrowUp' && !e.metaKey && !e.altKey) {
      const firstLine = !value.slice(0, caret).includes('\n')
      if (firstLine && stepHistory(-1)) e.preventDefault()
      return
    }
    if (e.key === 'ArrowDown' && !e.metaKey && !e.altKey) {
      const lastLine = !value.slice(caret).includes('\n')
      if (lastLine && histIdx.current !== null && stepHistory(1)) e.preventDefault()
      return
    }
    if (e.key === 'ArrowRight' && ghost && caret === value.length) {
      e.preventDefault()
      setValue(value + ghost)
      caretToEnd()
      return
    }
    if (e.key === 'Tab') {
      e.preventDefault()
      void complete()
      return
    }
    if (e.ctrlKey && !e.metaKey) {
      const k = e.key.toLowerCase()
      if (k === 'r') {
        e.preventDefault()
        setMenu({ kind: 'history', sel: 0 })
        return
      }
      if (k === 'c') {
        e.preventDefault()
        reg.write(tabId, '\x03')
        setValue('')
        resetTransient()
        return
      }
      if (k === 'd' && !value) {
        e.preventDefault()
        reg.write(tabId, '\x04')
        return
      }
      if (k === 'z') {
        e.preventDefault()
        reg.write(tabId, '\x1a')
        return
      }
      if (k === 'u') {
        e.preventDefault()
        setValue('')
        return
      }
    }
  }

  const onMaskKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter') {
      e.preventDefault()
      submit()
    }
    if (e.ctrlKey && e.key.toLowerCase() === 'c') {
      e.preventDefault()
      reg.write(tabId, '\x03')
      setValue('')
      setManualMask(false)
      useStore.getState().setRuntime(tabId, { masked: false })
    }
  }

  // ------------------------------------------------------------- variants

  if (rt.exited !== null) {
    return (
      <div className="composer ended">
        <i className="b-node end" aria-hidden />
        <div className="ended-row">
          <span className="ended-text mono">
            session ended · {rt.exited === 0 ? 'exit 0' : `exit ${rt.exited}`}
          </span>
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
    )
  }

  if (rt.running) {
    return (
      <div className="composer conduit" onClick={() => reg.focusTerm(tabId)}>
        <i className="b-node conduit-dot" aria-hidden />
        {isMasked ? (
          <div className="conduit-row">
            <Icon name="eye-off" size={12} className="conduit-mask-icon" />
            <input
              ref={inputRef}
              type="password"
              className="mask-field mono"
              value={value}
              placeholder="input is masked — ⏎ sends"
              autoFocus
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={onMaskKeyDown}
            />
          </div>
        ) : (
          <div className="conduit-row">
            <span className="conduit-text mono">keys pass through to the program</span>
            <span className="spacer" />
            <span className="hints mono">
              <kbd>⌃C</kbd> interrupt
            </span>
            <button
              className="ibtn mini"
              data-tip="Interrupt · ⌃C"
              onClick={(e) => {
                e.stopPropagation()
                reg.interrupt(tabId)
              }}
            >
              <Icon name="x" size={12} />
            </button>
          </div>
        )}
      </div>
    )
  }

  const menuStyle: CSSProperties = { bottom: 'calc(100% + 8px)' }

  return (
    <div className={'composer' + (focused ? ' focused' : '') + (isMasked ? ' is-masked' : '')}>
      <i className="b-node loose" aria-hidden />
      {menu && menuItems.length > 0 && (
        <div className="cmenu" style={menuStyle}>
          <div className="cmenu-head mono">
            <Icon name={menu.kind === 'history' ? 'history' : 'folder'} size={11} />
            {menu.kind === 'history' ? 'history — type to filter' : 'tab to cycle · ⏎ to accept'}
          </div>
          <div className="cmenu-list">
            {menuItems.map((item, i) => (
              <button
                key={i}
                className={'cmenu-item mono' + (i === menuSel ? ' sel' : '')}
                onMouseEnter={() => setMenu((m) => (m ? { ...m, sel: i } : m))}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyMenu(i)}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="composer-row" style={{ fontSize: settings.fontSize }}>
        <span className="b-glyph mono comp-glyph" aria-hidden>
          {isMasked ? '•' : '❯'}
        </span>
        {isMasked ? (
          <input
            ref={inputRef}
            type="password"
            className="comp-field mono"
            value={value}
            placeholder="input is masked"
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={onMaskKeyDown}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
          />
        ) : (
          <div className="ta-wrap">
            <div className="ghostline mono" aria-hidden>
              <span className="ghost-pad">{value}</span>
              <span className="ghost">{ghost}</span>
            </div>
            <textarea
              ref={taRef}
              className="comp-field mono"
              rows={1}
              value={value}
              placeholder="run a command"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              onChange={(e) => {
                setValue(e.target.value)
                histIdx.current = null
                if (menu?.kind === 'complete') setMenu(null)
              }}
              onKeyDown={onKeyDown}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
            />
          </div>
        )}
      </div>

      <div className={'comp-side' + (focused ? ' show' : '')}>
        {isMasked ? (
          <button
            className="ibtn mini on"
            data-tip="Unmask input"
            onClick={() => {
              setManualMask(false)
              useStore.getState().setRuntime(tabId, { masked: false })
            }}
          >
            <Icon name="eye" size={13} />
          </button>
        ) : (
          <button className="ibtn mini" data-tip="Mask input" onClick={() => setManualMask(true)}>
            <Icon name="eye-off" size={13} />
          </button>
        )}
        <span className="hints mono">
          <kbd>⏎</kbd> run · <kbd>⇧⏎</kbd> line · <kbd>⌃R</kbd> history · <kbd>⇥</kbd> paths
        </span>
      </div>
    </div>
  )
}

/** Header strip for the app stage (alt-screen programs own the keys). */
export function StageBar({ tabId }: { tabId: string }): ReactElement {
  const title = useStore((s) => {
    for (const t of s.threads) {
      const tab = t.tabs.find((x) => x.id === tabId)
      if (tab) return tab.title
    }
    return 'app'
  })
  const [since] = useState(() => Date.now())
  const [, force] = useState(0)
  useEffect(() => {
    const t = setInterval(() => force((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [])
  return (
    <div className="stage-bar mono">
      <span className="stage-dot" aria-hidden />
      <span className="stage-title">{title}</span>
      <span className="stage-meta">interactive · {fmtDur(Date.now() - since)}</span>
      <span className="spacer" />
      <span className="stage-hint">the app owns the keys — it returns you to the weave on exit</span>
    </div>
  )
}
