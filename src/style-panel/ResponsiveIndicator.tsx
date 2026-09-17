import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import ProvenanceList from './ProvenanceList'
import { ResponsiveIndicatorContext, useResponsiveIndicator } from './responsive-indicator-context'
import { differsFromHere } from './lib/responsive-indicator'
import { panelSpan } from './lib/panel-box'

export { ResponsiveIndicatorContext, useResponsiveIndicator } from './responsive-indicator-context'
export type { ResponsiveIndicatorApi } from './responsive-indicator-context'

/** Wrap provenance UI so a breakpoint-row jump also dismisses this popover/menu. */
export function CloseOnBreakpointJump({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const api = useResponsiveIndicator()
  if (!api) return children
  return (
    <ResponsiveIndicatorContext.Provider value={{ ...api, jump: (key) => { api.jump(key); onClose() } }}>
      {children}
    </ResponsiveIndicatorContext.Provider>
  )
}

type Placement = 'label' | 'overlay'

/**
 * Magenta `section-block-dot` on a style-panel control. Shows only when another
 * breakpoint would render a different value than the current view. Clicking it
 * opens the same provenance list an orange label opens, extended with
 * breakpoint rows.
 */
export default function ResponsiveControlIndicator({
  prop,
  placement = 'label',
}: {
  prop: string | readonly string[]
  placement?: Placement
}) {
  const api = useResponsiveIndicator()
  const [open, setOpen] = useState(false)
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const menuId = useId()
  if (!api) return null
  const props = typeof prop === 'string' ? [prop] : prop
  const shown = props.find((p) => differsFromHere(api.displayedFor(p), api.valuesFor(p)))
  if (!shown) return null

  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault()
    event.stopPropagation()
    const rect = event.currentTarget.getBoundingClientRect()
    setAnchor(rect)
    setOpen((value) => !value)
  }

  return (
    <>
      <button
        type="button"
        className={`section-block-dot is-responsive ${placement === 'overlay' ? 'is-overlay' : ''}`}
        aria-label={`Other breakpoints set ${shown}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={onClick}
        onMouseDown={(event) => event.stopPropagation()}
      />
      {open && anchor ? (
        <IndicatorPopover
          id={menuId}
          prop={shown}
          anchor={anchor}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  )
}

function IndicatorPopover({
  id,
  prop,
  anchor,
  onClose,
}: {
  id: string
  prop: string
  anchor: DOMRect
  onClose: () => void
}) {
  const api = useResponsiveIndicator()
  const ref = useRef<HTMLDivElement | null>(null)
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: anchor.left, top: anchor.bottom + 6 })

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const margin = 8
    const { width, height } = el.getBoundingClientRect()
    const span = panelSpan(el)
    let left = anchor.left
    let top = anchor.bottom + 6
    if (left + width > span.left + span.width) left = span.left + span.width - width
    if (left < span.left) left = span.left
    if (top + height > window.innerHeight - margin) {
      const above = anchor.top - 6 - height
      top = above >= margin ? above : Math.max(margin, window.innerHeight - margin - height)
    }
    setPos({ left, top })
  }, [anchor])

  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      if (ref.current?.contains(event.target as Node)) return
      onClose()
    }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey) // widget-local: Escape closes the indicator popover.
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  if (!api) return null

  return createPortal(
    <div
      ref={ref}
      id={id}
      className="embed-editor_provenance"
      role="dialog"
      aria-label={`Breakpoints setting ${prop}`}
      style={{ left: pos.left, top: pos.top }}
    >
      <div className="embed-editor_provenance-head">
        <code>{prop}</code>
        <button type="button" className="embed-editor_icon-btn" onClick={onClose} aria-label="Close">✕</button>
      </div>
      <CloseOnBreakpointJump onClose={onClose}>
        <ProvenanceList
          contributors={api.contributorsFor(prop)}
          prop={prop}
          onSelect={(sel, p) => { api.selectSelector(sel, p); onClose() }}
        />
      </CloseOnBreakpointJump>
    </div>,
    document.body,
  )
}
