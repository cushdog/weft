import { useLayoutEffect, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { Icon } from '../icons'
import type { IconName } from '../icons'
import { useStore } from '../store'
import type { CtxItem, CtxState } from '../store'
import { hueFor, hueOrder } from '../themes'

export function ContextMenuHost(): ReactElement | null {
  const ctx = useStore((s) => s.ctx)
  if (!ctx) return null
  return <CtxMenu ctx={ctx} />
}

function CtxMenu({ ctx }: { ctx: CtxState }): ReactElement {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x: ctx.x, y: ctx.y })

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setPos({
      x: Math.max(8, Math.min(ctx.x, window.innerWidth - r.width - 8)),
      y: Math.max(8, Math.min(ctx.y, window.innerHeight - r.height - 8))
    })
  }, [ctx])

  const close = (): void => useStore.getState().setCtx(null)

  return (
    <div
      className="ctx-layer"
      onMouseDown={close}
      onContextMenu={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <div
        ref={ref}
        className="ctx"
        style={{ left: pos.x, top: pos.y }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <CtxList items={ctx.items} close={close} />
      </div>
    </div>
  )
}

function CtxList({ items, close }: { items: CtxItem[]; close: () => void }): ReactElement {
  const theme = useStore((s) => s.settings.theme)
  const [subOpen, setSubOpen] = useState<number | null>(null)
  return (
    <>
      {items.map((item, i) => {
        if (item.sep) return <div key={i} className="ctx-sep" />
        if (item.hues) {
          const hues = item.hues
          return (
            <div key={i} className="ctx-hues">
              {hueOrder.map((h) => (
                <button
                  key={h}
                  className={'hue-swatch' + (hues.current === h ? ' sel' : '')}
                  style={{ background: hueFor(h, theme) }}
                  aria-label={h}
                  onClick={() => {
                    hues.pick(h)
                    close()
                  }}
                />
              ))}
            </div>
          )
        }
        return (
          <div
            key={i}
            className="ctx-item-wrap"
            onMouseEnter={() => setSubOpen(item.submenu ? i : null)}
          >
            <button
              className={'ctx-item' + (item.danger ? ' danger' : '')}
              disabled={item.disabled}
              onClick={() => {
                if (item.submenu) return
                item.run?.()
                close()
              }}
            >
              {item.icon && <Icon name={item.icon as IconName} size={13} className="ctx-icon" />}
              <span className="ctx-label">{item.label}</span>
              {item.kbd && <span className="ctx-kbd mono">{item.kbd}</span>}
              {item.submenu && <Icon name="chevron" size={11} className="ctx-sub-chev" />}
            </button>
            {item.submenu && subOpen === i && (
              <div className="ctx sub">
                <CtxList items={item.submenu} close={close} />
              </div>
            )}
          </div>
        )
      })}
    </>
  )
}
