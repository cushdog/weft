import { useEffect, useState } from 'react'
import type { ReactElement } from 'react'
import { Icon, WeftMark } from '../icons'
import type { IconName } from '../icons'
import { useStore } from '../store'

export function SettingsPanel(): ReactElement | null {
  const open = useStore((s) => s.settingsOpen)
  const settings = useStore((s) => s.settings)
  const update = useStore((s) => s.updateSettings)
  if (!open) return null
  const close = (): void => useStore.getState().setSettingsOpen(false)

  return (
    <div className="settings-layer" onMouseDown={close}>
      <div className="settings" onMouseDown={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <span className="settings-title mono">settings</span>
          <span className="spacer" />
          <button className="ibtn" data-tip="Close · esc" onClick={close}>
            <Icon name="x" size={13} />
          </button>
        </div>
        <div className="settings-body">
          <div className="set-section mono">appearance</div>
          <Row icon="moon" label="Theme">
            <Segmented
              value={settings.theme}
              options={[
                { value: 'dusk', label: 'Dusk', icon: 'moon' },
                { value: 'dawn', label: 'Dawn', icon: 'sun' }
              ]}
              onChange={(v) => update({ theme: v })}
            />
          </Row>
          <Row icon="keyboard" label="Text size">
            <Stepper
              value={settings.fontSize}
              min={9}
              max={22}
              onChange={(v) => update({ fontSize: v })}
            />
          </Row>
          <Row icon="terminal" label="Cursor">
            <Segmented
              value={settings.cursorStyle}
              options={[
                { value: 'bar', label: 'Bar' },
                { value: 'block', label: 'Block' },
                { value: 'underline', label: 'Line' }
              ]}
              onChange={(v) => update({ cursorStyle: v })}
            />
          </Row>
          <Row icon="history" label="Cursor blink">
            <Toggle on={settings.cursorBlink} onChange={(v) => update({ cursorBlink: v })} />
          </Row>

          <div className="set-section mono">terminal</div>
          <Row icon="copy" label="Copy on select">
            <Toggle on={settings.copyOnSelect} onChange={(v) => update({ copyOnSelect: v })} />
          </Row>
          <Row icon="arrow-up" label="Scrollback">
            <Segmented
              value={settings.scrollback}
              options={[
                { value: 2000, label: '2k' },
                { value: 8000, label: '8k' },
                { value: 20000, label: '20k' },
                { value: 50000, label: '50k' }
              ]}
              onChange={(v) => update({ scrollback: v })}
            />
          </Row>
          <Row icon="external" label="Shell" hint="blank = $SHELL">
            <TextInput
              value={settings.shell}
              placeholder="auto"
              mono
              onCommit={(v) => update({ shell: v.trim() })}
            />
          </Row>

          <div className="set-section mono">claude</div>
          <Row icon="sparkle" label="Command" hint="runs in new Claude tabs">
            <TextInput
              value={settings.claudeCommand}
              placeholder="claude"
              mono
              onCommit={(v) => update({ claudeCommand: v.trim() || 'claude' })}
            />
          </Row>
          <Row icon="bell" label="Notify when waiting" hint="agent went quiet, window unfocused">
            <Toggle on={settings.notifyOnAgentIdle} onChange={(v) => update({ notifyOnAgentIdle: v })} />
          </Row>
        </div>
        <div className="settings-foot mono">
          <WeftMark size={14} />
          <span>weft 0.1.0 · dusk &amp; dawn</span>
        </div>
      </div>
    </div>
  )
}

function Row({
  icon,
  label,
  hint,
  children
}: {
  icon?: IconName
  label: string
  hint?: string
  children: ReactElement
}): ReactElement {
  return (
    <div className="set-row">
      {icon && <Icon name={icon} size={14} className="set-icon" />}
      <div className="set-labels">
        <span className="set-label">{label}</span>
        {hint && <span className="set-hint">{hint}</span>}
      </div>
      {children}
    </div>
  )
}

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }): ReactElement {
  return (
    <button
      role="switch"
      aria-checked={on}
      className={'switch' + (on ? ' on' : '')}
      onClick={() => onChange(!on)}
    >
      <span className="knob" />
    </button>
  )
}

function Segmented<T extends string | number>({
  value,
  options,
  onChange
}: {
  value: T
  options: { value: T; label: string; icon?: 'sun' | 'moon' }[]
  onChange: (v: T) => void
}): ReactElement {
  return (
    <div className="segmented">
      {options.map((o) => (
        <button
          key={String(o.value)}
          className={'seg' + (o.value === value ? ' on' : '')}
          onClick={() => onChange(o.value)}
        >
          {o.icon && <Icon name={o.icon} size={11} />}
          {o.label}
        </button>
      ))}
    </div>
  )
}

function Stepper({
  value,
  min,
  max,
  onChange
}: {
  value: number
  min: number
  max: number
  onChange: (v: number) => void
}): ReactElement {
  return (
    <div className="stepper">
      <button className="ibtn" disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>
        <Icon name="arrow-down" size={11} />
      </button>
      <span className="stepper-value mono">{value}</span>
      <button className="ibtn" disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>
        <Icon name="arrow-up" size={11} />
      </button>
    </div>
  )
}

function TextInput({
  value,
  placeholder,
  mono,
  onCommit
}: {
  value: string
  placeholder?: string
  mono?: boolean
  onCommit: (v: string) => void
}): ReactElement {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  return (
    <input
      className={'text-input' + (mono ? ' mono' : '')}
      value={v}
      placeholder={placeholder}
      spellCheck={false}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => onCommit(v)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          onCommit(v)
          ;(e.target as HTMLInputElement).blur()
        }
      }}
    />
  )
}
