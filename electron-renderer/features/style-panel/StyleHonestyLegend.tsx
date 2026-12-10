// consumer: style-panel honesty legend — blue / orange / magenta signals (#800).
// Lives in the Style panel title header as a drop-down (not in the context switchers).
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { HelpCircleIcon } from '../../primitives/icons/index.ts'
import PopupSurface from '../../primitives/ui/PopupSurface.tsx'
import { panelSpan } from '../../primitives/ui/panel-box'

/** Plain-language teaching copy for designers + no/low-code authors; colors stay the
 *  product cue. Keep jargon out of the visible strings. */
const ENTRIES = [
  {
    key: 'blue',
    swatchClass: 'is-blue',
    label: 'Set here',
    desc: "You're editing this value on the selected style, for the screen size you're on.",
    sampleLabel: 'Width',
  },
  {
    key: 'orange',
    swatchClass: 'is-orange',
    label: 'From elsewhere',
    desc: 'This value is coming from another style, or from a larger screen size. Click the label to see where.',
    sampleLabel: 'Width',
  },
  {
    key: 'magenta',
    swatchClass: 'is-magenta',
    label: 'Different on another size',
    desc: "A pink dot means this property (or screen size) has its own value that would look different. Sizes you've paused don't count.",
    sampleLabel: 'Font size',
  },
] as const

function SignalExample({ kind, sampleLabel }: { kind: (typeof ENTRIES)[number]['key']; sampleLabel: string }) {
  if (kind === 'blue') {
    return (
      <div className="embed-editor_honesty-example-row">
        <span className="u-field-label is-active">{sampleLabel}</span>
        <span className="embed-editor_honesty-example-value">24px</span>
      </div>
    )
  }
  if (kind === 'orange') {
    return (
      <div className="embed-editor_honesty-example-row">
        <span className="embed-editor_prop-orange">{sampleLabel}</span>
        <span className="embed-editor_honesty-example-value">24px</span>
      </div>
    )
  }
  return (
    <div className="embed-editor_honesty-example-row">
      <span className="u-field-label is-active">
        {sampleLabel}
        <span className="section-block-dot is-responsive" />
      </span>
      <span className="embed-editor_honesty-example-value">1.25rem</span>
    </div>
  )
}

export function StyleHonestyLegend({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const popupRef = useRef<HTMLDivElement | null>(null)
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null)

  useLayoutEffect(() => {
    if (!open) {
      setPos(null)
      return
    }
    const btn = buttonRef.current
    const popup = popupRef.current
    if (!btn || !popup) return
    const anchor = btn.getBoundingClientRect()
    const span = panelSpan(btn)
    const { height } = popup.getBoundingClientRect()
    const margin = 8
    // Cap at 260px; right-align under the title action, clamp to panel.
    const widthClamp = Math.min(260, Math.max(span.width - margin * 2, 200))
    let left = anchor.right - widthClamp
    if (left < span.left + margin) left = span.left + margin
    if (left + widthClamp > span.left + span.width - margin) {
      left = Math.max(span.left + margin, span.left + span.width - margin - widthClamp)
    }
    let top = anchor.bottom + 4
    if (top + height > window.innerHeight - margin) {
      const above = anchor.top - 4 - height
      top = above >= margin ? above : Math.max(margin, window.innerHeight - margin - height)
    }
    setPos({ left, top, width: widthClamp })
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    const onDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (buttonRef.current?.contains(target)) return
      if (popupRef.current?.contains(target)) return
      onToggle()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onToggle()
    }
    // Defer so the opening click cannot immediately dismiss.
    const timer = window.setTimeout(() => {
      window.addEventListener('pointerdown', onDown, true)
      // widget-local: Escape closes the Style Signals honesty drop-down.
      window.addEventListener('keydown', onKey, true)
    }, 0)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open, onToggle])

  return (
    <div className="embed-editor_honesty">
      <button
        ref={buttonRef}
        type="button"
        className={`embed-editor_honesty-toggle${open ? ' is-on' : ''}`}
        aria-label="What the style colors mean"
        title="What the style colors mean"
        aria-haspopup="dialog"
        aria-pressed={open}
        aria-expanded={open}
        onClick={onToggle}
      >
        <HelpCircleIcon size={12} />
        <span className="embed-editor_honesty-toggle-label">Signals</span>
      </button>
      {open
        ? createPortal(
            <PopupSurface
              ref={popupRef}
              className="embed-editor_honesty-legend"
              role="dialog"
              aria-labelledby="embed-editor-honesty-title"
              style={
                pos
                  ? { left: pos.left, top: pos.top, width: pos.width, position: 'fixed' }
                  : { left: 0, top: 0, visibility: 'hidden', position: 'fixed' }
              }
            >
              <header className="embed-editor_honesty-head">
                <h3 id="embed-editor-honesty-title" className="embed-editor_honesty-title">
                  What the colors mean
                </h3>
                <p className="embed-editor_honesty-lede">
                  Quick guide to the colored labels and dots in Styles.
                </p>
              </header>
              <ul className="embed-editor_honesty-body">
                {ENTRIES.map((entry) => (
                  <li key={entry.key} className="embed-editor_honesty-card">
                    <div className="embed-editor_honesty-card-main">
                      <div className="embed-editor_honesty-card-top">
                        <span className={`embed-editor_honesty-swatch ${entry.swatchClass}`} aria-hidden="true" />
                        <span className="embed-editor_honesty-label">{entry.label}</span>
                      </div>
                      <p className="embed-editor_honesty-desc">{entry.desc}</p>
                    </div>
                    <footer className="embed-editor_honesty-example" aria-hidden="true">
                      <span className="embed-editor_honesty-example-caption">Looks like</span>
                      <SignalExample kind={entry.key} sampleLabel={entry.sampleLabel} />
                    </footer>
                  </li>
                ))}
              </ul>
            </PopupSurface>,
            document.body,
          )
        : null}
    </div>
  )
}
