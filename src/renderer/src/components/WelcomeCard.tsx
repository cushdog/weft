import type { ReactElement } from 'react'
import { Icon, WeftMark } from '../icons'
import { useStore } from '../store'

const SHORTCUTS: [string, string][] = [
  ['⌘P', 'command palette'],
  ['⌘N', 'new thread'],
  ['⇧⌘T', 'new Claude tab'],
  ['⇧⌘A', 'send selection to Claude'],
  ['⌃R', 'command history'],
  ['⌘\\', 'split with pinned tab']
]

export function WelcomeCard(): ReactElement {
  const updateSettings = useStore((s) => s.updateSettings)
  return (
    <div className="welcome">
      <div className="welcome-head">
        <span className="welcome-mark">
          <WeftMark size={20} />
        </span>
        <div className="welcome-copy">
          <div className="welcome-title mono">Welcome to Weft</div>
          <div className="welcome-sub">
            A thread keeps a task's terminals — and its Claude — together. Type below to run your
            first command; this card leaves when you do.
          </div>
        </div>
        <button className="ibtn" data-tip="Dismiss" onClick={() => updateSettings({ welcomed: true })}>
          <Icon name="x" size={12} />
        </button>
      </div>
      <div className="welcome-grid">
        {SHORTCUTS.map(([k, label]) => (
          <div className="welcome-row" key={k}>
            <kbd className="mono">{k}</kbd>
            <span>{label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
