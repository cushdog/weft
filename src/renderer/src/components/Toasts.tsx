import type { ReactElement } from 'react'
import { Icon } from '../icons'
import type { IconName } from '../icons'
import { useStore } from '../store'

export function Toasts(): ReactElement | null {
  const toasts = useStore((s) => s.toasts)
  if (toasts.length === 0) return null
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className="toast">
          {t.icon && <Icon name={t.icon as IconName} size={13} className="toast-icon" />}
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  )
}
