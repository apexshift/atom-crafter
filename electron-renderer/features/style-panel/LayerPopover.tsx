import { useRef, useState } from 'react'
import { delay, useBeforePaint, useDomListener, useObserver } from '../../framework'
import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'
import { panelSpan } from '../../primitives/ui/panel-box'
import { inOwnedPopup } from './lib/popup-layer'

// A layer editor anchored directly below the row it edits (flips above when there's no
// room to drop down), spanning the panel's full width — measured, since the panel is a
// column of the window here rather than the whole of it. Portaled to <body> so it
// overlays everything, and rendered at the panel's own scale: it used to re-apply
// the predecessor's compact 0.75 `zoom`, a wrapper this app doesn't render, which left every
// control in here a quarter smaller than the same control in the panel behind it.
// Closes on outside click / Escape / scroll; the anchor row is excluded from the
// outside-click so clicking it toggles the popover shut instead of instantly reopening.
export default function LayerPopover({ anchorEl, onClose, ariaLabel, children }: {
  anchorEl: HTMLElement
  onClose: () => void
  ariaLabel?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState<number | null>(null)
  // Whether the box has to be a scroll container. It is one so a tall layer
  // editor can't run off the screen — and a scroll container clips, which took
  // out the one thing in here that is *meant* to escape: a dropdown's menu. With
  // no room below (there rarely is, this far down the panel) the menu opens
  // upward, lands outside the box, and is clipped away — so the click that meant
  // to pick an option went through to the panel behind and read as a click
  // outside, closing the popover. These editors are three or four rows; the
  // scrolling is for a case that does not happen, and it stays available for the
  // case that does.
  const [scrolls, setScrolls] = useState(false)
  // Read once, at mount, so the popover has its real width for the very first
  // layout — the flip decision below measures a height that depends on it.
  const [span] = useState(() => panelSpan(anchorEl))
  useBeforePaint(() => {
    const el = ref.current
    if (!el) return
    const a = anchorEl.getBoundingClientRect()
    const gap = 6
    const h = el.offsetHeight // rendered height (the zoomed content already collapsed it)
    const below = a.bottom + gap + h <= window.innerHeight
    setTop(below ? a.bottom + gap : Math.max(gap, a.top - gap - h))
  }, [anchorEl])

  // Measured rather than assumed, and re-measured when the content changes size
  // (a layer editor grows a row, a gradient editor opens): only a box that truly
  // outgrows the screen clips.
  const measureScroll = () => {
    const box = boxRef.current
    if (box) setScrolls(box.scrollHeight > window.innerHeight * 0.94)
  }
  useBeforePaint(measureScroll, [])
  useObserver('resize', () => boxRef.current, measureScroll)
  useDomListener(() => window, 'resize', measureScroll)
  const swallowNextClick = () => {
    const eat = (e: MouseEvent) => { e.preventDefault(); e.stopPropagation() }
    document.addEventListener('click', eat, { capture: true, once: true })
    delay(() => document.removeEventListener('click', eat, true), 400)
  }
  useDomListener(() => document, 'mousedown', (e) => {
    const t = e.target instanceof Node ? e.target : null
    if (inOwnedPopup(t, ref.current)) return
    if (ref.current?.contains(t) || anchorEl.contains(t)) return
    swallowNextClick()
    onClose()
  })
  // widget-local: Escape closes the layer popover.
  useDomListener(() => document, 'keydown', (e) => { if (e instanceof KeyboardEvent && e.key === 'Escape') { e.preventDefault(); onClose() } })
  useDomListener(() => window, 'scroll', (e) => {
    const t = e.target
    if (t instanceof Node && ref.current?.contains(t)) return
    onClose()
  }, { capture: true })
  return createPortal(
    <div
      ref={ref}
      className="embed-editor_layer-popover"
      role="dialog"
      aria-label={ariaLabel}
      style={{ position: 'fixed', left: span.left, width: span.width, top: top ?? 0, visibility: top == null ? 'hidden' : 'visible' }}
    >
      <div ref={boxRef} className={`embed-editor_layer-popover-box u-surface-surface${scrolls ? ' is-scrolling' : ''}`}>{children}</div>
    </div>,
    document.body,
  )
}
