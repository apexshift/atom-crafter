// consumer: style-panel provenance popover — opened from an orange property label
// in StyleCard to show every selector that sets the property.
import Button from '../../primitives/ui/Button.tsx'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { panelSpan } from '../../primitives/ui/panel-box'
import ProvenanceList from './ProvenanceList'
import type { ResolvedProp } from './lib/resolved'
import { hostClassToCss } from './lib/embed-sources'
import type { ElementSnapshot } from './lib/types'

function headerLabel(snapshot: ElementSnapshot | undefined): string {
  if (!snapshot) return 'None'
  const id = snapshot.id ? `#${snapshot.id}` : ''
  // Show classes in their the host CSS form, de-duplicated (the snapshot keeps the raw
  // display name too — e.g. `Div Block` alongside `div-block` — for matching).
  const formatted = [...new Set(snapshot.classes.map(hostClassToCss).filter(Boolean))]
  const classes = formatted.length ? `.${formatted.slice(0, 5).join('.')}` : ''
  // This line reads as a selector, so it only shows what really is one. A
  // component instance has no tag; writing its kind there would spell
  // `component.card`, implying a `<component>` element exists.
  const tag = snapshot.tag ?? ''
  return `${tag}${id}${classes}` || snapshot.hostKind || 'Element'
}

// Lists every selector that sets an "orange" property (applied through a selector
// other than the picked one): its value + the cascade winner, so you can see who
// wins and where a style comes from.
export function ProvenancePopover({ prop, anchor, resolved, onClose, onAnchorReclick, onSelectSelector }: { prop: string; anchor: DOMRect; resolved: ResolvedProp; onClose: () => void; onAnchorReclick: (prop: string) => void; onSelectSelector: (selectorText: string, prop?: string) => void }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const headerLabel = prop
  // Anchor to the clicked label's bottom-left, then clamp into the viewport and
  // flip above the label if it would run off the bottom. Portaled to the body so
  // no card overflow / stacking context can clip it.
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: anchor.left, top: anchor.bottom + 6 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const margin = 8
    const { width, height } = el.getBoundingClientRect()
    // Horizontally the popover belongs to the panel, not the window — clamping
    // to the viewport would let it hang off the panel's left edge.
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

  // Dismiss on a pointerdown anywhere outside the popover, or on Escape. Mounted
  // after the opening click, so that click can't immediately close it.
  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      // eslint-disable-next-line local/no-unvalidated-assertion
      if (ref.current?.contains(event.target as Node)) return
      // Pressing back on the label that opened this popover toggles it closed —
      // flag it so that label's click doesn't immediately re-open it.
      if (
        event.clientX >= anchor.left && event.clientX <= anchor.right &&
        event.clientY >= anchor.top && event.clientY <= anchor.bottom
      ) {
        onAnchorReclick(prop)
      }
      onClose()
    }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey) // widget-local: Escape closes the provenance popover.
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose, onAnchorReclick, anchor, prop])

  return createPortal(
    <div
      ref={ref}
      className="embed-editor_provenance"
      role="dialog"
      aria-label={`Selectors setting ${headerLabel}`}
      style={{ left: pos.left, top: pos.top }}
    >
      <div className="embed-editor_provenance-head">
        <code>{headerLabel}</code>
        <Button onClick={onClose} aria-label="Close" icon="✕" />
      </div>
      <ProvenanceList
        contributors={resolved.contributors}
        prop={prop}
        onSelect={(sel, p) => { onSelectSelector(sel, p); onClose() }}
      />
    </div>,
    document.body,
  )
}
