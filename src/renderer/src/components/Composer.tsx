// The composer: a real text editor for the prompt line. Click anywhere,
// select, multi-line — Enter ships the line to the PTY.

import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { fuzzyMatch } from '../fuzzy'
import { Icon } from '../icons'
import { runtimeOf, useStore } from '../store'
import * as reg from '../terminals'

const api = window.weft
const EMPTY: string[] = []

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
  const heurMasked = useStore((s) => runtimeOf(s, tabId).masked)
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
  const [echo, setEcho] = useState<{ text: string; n: number } | null>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const histIdx = useRef<number | null>(null)
  const savedDraft = useRef('')
  const isMasked = heurMasked || manualMask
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

  // Auto-grow up to ~6 lines.
  useEffect(() => {
    const ta = taRef.current
    if (!ta) return
    ta.style.height = '0px'
    ta.style.height = Math.min(ta.scrollHeight, 138) + 'px'
  }, [value, isMasked])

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
    reg.markCommand(tabId)
    reg.write(tabId, text.includes('\n') ? `\x1b[200~${text}\x1b[201~\r` : text + '\r')
    useStore.getState().appendHistory(threadId, text)
    if (!settings.welcomed) useStore.getState().updateSettings({ welcomed: true })
    setEcho((e) => ({ text: text.split('\n')[0], n: (e?.n ?? 0) + 1 }))
    setValue('')
    resetTransient()
    reg.scrollToBottom(tabId)
    setTimeout(() => reg.refreshCwd(tabId), 450)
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
      if (k === 'l') {
        e.preventDefault()
        reg.clear(tabId)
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

  return (
    <div className={'composer' + (isMasked ? ' is-masked' : '')}>
      {menu && menuItems.length > 0 && (
        <div className="cmenu">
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
      {echo && (
        <div key={echo.n} className="composer-echo mono" onAnimationEnd={() => setEcho(null)}>
          <span className="glyph-mini">❯</span> {echo.text}
        </div>
      )}
      <div className="composer-box">
        <span className="glyph mono">{isMasked ? '•' : '❯'}</span>
        {isMasked ? (
          <input
            ref={inputRef}
            type="password"
            className="composer-input mono"
            value={value}
            placeholder="input is masked"
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={onMaskKeyDown}
          />
        ) : (
          <div className="ta-wrap">
            <div className="ghostline mono" aria-hidden>
              <span className="ghost-pad">{value}</span>
              <span className="ghost">{ghost}</span>
            </div>
            <textarea
              ref={taRef}
              className="composer-input mono"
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
            />
          </div>
        )}
        <div className="composer-side">
          {isMasked ? (
            <button
              className="ibtn on"
              data-tip="Unmask input"
              onClick={() => {
                setManualMask(false)
                useStore.getState().setRuntime(tabId, { masked: false })
              }}
            >
              <Icon name="eye" size={13} />
            </button>
          ) : (
            <button className="ibtn ghost-btn" data-tip="Mask input" onClick={() => setManualMask(true)}>
              <Icon name="eye-off" size={13} />
            </button>
          )}
          <span className="hints mono">
            <kbd>⏎</kbd> run · <kbd>⌃R</kbd> history · <kbd>⇥</kbd> paths
          </span>
        </div>
      </div>
    </div>
  )
}
