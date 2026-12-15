import { useContext, useId, useRef, useState } from 'react'
import { useBeforePaint, useDomListener } from '../../../framework'
import type { MouseEvent, ReactNode } from 'react'
import { panelBounds } from '../../../primitives/ui/panel-box'
import Tooltip from '../../../primitives/ui/Tooltip'
import { isElementClass } from '../../../../shared/elementClass.ts'
import { StylePanelContext } from '../StylePanelContext'
import { elementOverrideNote } from '../lib/cascadeWrite'
import { findNode, propText } from '../lib/host.ts'
import { useStyleStore } from '../useStyleStore.ts'
import type { ScrubHandlers } from './useScrub'
import { ResetLabelIcon } from '../../../primitives/icons/index.ts'
import { ResponsivePropDot } from './ResponsivePropDot'

type Props = {
  children: ReactNode
  /** When true the label highlights (blue) and opens a reset menu on click. */
  active: boolean
  /** Clears the field. Called from the menu or an Option/Alt-click. */
  onReset: () => void
  /** Menu item text. Defaults to "Reset". */
  resetLabel?: string
  /** When true the label is inert (no menu, no reset) — e.g. during a save. */
  disabled?: boolean
  /** Native title tooltip for the label. */
  title?: string
  /** Optional content rendered inside the menu, below the reset item — e.g. a note
   *  naming the more specific selector that overrides this value. A function form
   *  receives a `close` callback so an action inside the note can dismiss the menu. */
  menuNote?: ReactNode | ((close: () => void) => ReactNode)
  /** Forwarded to the label so it can double as a drag handle (a drag suppresses
   *  the click, so mousedown-to-drag and click-to-open-menu coexist). */
  onMouseDown?: (event: MouseEvent<HTMLElement>) => void
  /** Pointer handlers from useScrub, making the label a drag handle for the number in
   *  the field it captions. Same coexistence rule as onMouseDown: a drag eats the click,
   *  a press that stays put still opens the reset menu. Inert while the field is empty —
   *  the dim caption doesn't take pointer events, and there'd be nothing to drag. */
  scrubProps?: ScrubHandlers
  className?: string
  /** Shown in a hover tooltip after a short delay, in every state (blue or dim) —
   *  the panel uses it to name the CSS property this label writes. When given, it
   *  replaces the native `title`, which becomes a note line inside the tooltip. */
  tooltip?: ReactNode
  /** CSS properties this label covers — magenta responsive dot when any differs (#801). */
  responsiveProps?: readonly string[]
}

function elementClassOn(classes: readonly string[]): string | null {
  return classes.find((name) => isElementClass(name)) ?? null
}

function useElementOverride(props: readonly string[] | undefined): { text: string; jump: string; prop: string } | null {
  const panel = useContext(StylePanelContext)
  const renderedClasses = useStyleStore((s) => s.renderedClasses)
  const nodes = useStyleStore((s) => s.nodes)
  const selectedId = useStyleStore((s) => s.selectedId)
  if (!panel || !props?.length) return null
  const fromNode = selectedId ? propText(findNode(nodes, selectedId), 'class').split(/\s+/).filter(Boolean) : []
  const elementClass = elementClassOn(renderedClasses) ?? elementClassOn(fromNode)
  for (const prop of props) {
    const resolved = panel.read(prop)
    if (!resolved?.overridden) continue
    const note = elementOverrideNote({
      activeSelector: panel.activeSelector,
      winnerSelector: resolved.winner.selectorText,
      elementClass,
    })
    if (note) return { ...note, prop }
  }
  return null
}

/**
 * A field caption that mirrors the clip-path label: dim when the field is empty,
 * a blue pill when it has a value. Clicking the active label opens a small menu
 * to reset the field; Option/Alt-clicking it resets immediately. Reusable across
 * tools for any "clearable" input.
 */
export default function FieldLabel({ children, active, onReset, resetLabel = 'Reset', disabled = false, title, menuNote, onMouseDown, scrubProps, className, tooltip, responsiveProps }: Props) {
  const panel = useContext(StylePanelContext)
  const override = useElementOverride(responsiveProps)
  const [open, setOpen] = useState(false)
  const [dropUp, setDropUp] = useState(false)
  const rootRef = useRef<HTMLSpanElement | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId()
  // The tooltip anchors to whichever element this state renders (the dim
  // caption's span or the active pill's wrapper) and swallows the native `title`.
  const tipContent = tooltip ? <>{tooltip}{title ? <div className="u-prop-tip-note">{title}</div> : null}</> : null
  const nativeTitle = tooltip ? undefined : title
  const labelBody = (
    <>
      {children}
      {responsiveProps?.length ? <ResponsivePropDot props={responsiveProps} /> : null}
    </>
  )

  // Close on outside click / Escape while open.
  useDomListener(() => (open ? document : null), 'mousedown', (event) => {
    if (event.target instanceof Node && rootRef.current?.contains(event.target)) return
    setOpen(false)
  }, { deps: [open] })
  // widget-local: Escape closes the label's menu.
  useDomListener(() => (open ? document : null), 'keydown', (event) => {
    if (event instanceof KeyboardEvent && event.key === 'Escape') { event.preventDefault(); setOpen(false) }
  }, { deps: [open] })

  if (!active && open) setOpen(false)

  // Once open, keep the menu inside the panel. The menu is right-anchored (right:0) to
  // the label, so its natural box is [labelRight - width, labelRight]; a left-column
  // label pushes the left edge off-screen. Derive the shift from the LABEL (stable) +
  // the menu's own width — NOT the just-mounted menu's rect, which measured wrong on the
  // first open (correcting only on a later re-measure). Applied imperatively so it's in
  // place before the first paint (no visible jump). Bounds = the app's scroll container
  // (the panel can be a sub-region of a much wider Designer window).
  useBeforePaint(() => {
    const el = menuRef.current
    const root = rootRef.current
    if (!open || !el || !root) return
    const margin = 8
    const bounds = panelBounds(root)
    const rootRect = root.getBoundingClientRect()
    const naturalRight = rootRect.right
    const naturalLeft = rootRect.right - el.offsetWidth
    const leftLimit = bounds.left + margin
    const rightLimit = bounds.right - margin
    const next = naturalLeft < leftLimit ? leftLimit - naturalLeft
      : naturalRight > rightLimit ? rightLimit - naturalRight
        : 0
    el.style.transform = next ? `translateX(${next}px)` : ''
    // Vertical flip: if opening below would overflow the container's bottom and
    // there's more room above (a bottom-row label), open the menu above the label.
    const overflowsBelow = rootRect.bottom + el.offsetHeight + margin > bounds.bottom
    const spaceAbove = rootRect.top - bounds.top
    const spaceBelow = bounds.bottom - rootRect.bottom
    setDropUp(overflowsBelow && spaceAbove > spaceBelow)
  }, [open])

  if (!active) {
    return (
      <Tooltip content={tipContent} side="top" align="center">
        {/* A dim caption is normally click-through (it can sit over the field it
            labels); one with a tooltip takes pointer events so it can be hovered.
            `scrubProps` is the drag that changes the value it labels. */}
        <span
          className={['u-field-label', tooltip ? 'is-hoverable' : '', className].filter(Boolean).join(' ')}
          title={nativeTitle}
          onMouseDown={onMouseDown}
          {...scrubProps}
        >
          {labelBody}
        </span>
      </Tooltip>
    )
  }

  const reset = () => {
    onReset()
    setOpen(false)
  }

  const onLabelClick = (event: MouseEvent<HTMLButtonElement>) => {
    // preventDefault so this works even when nested in a <label>.
    event.preventDefault()
    if (disabled) return
    if (event.altKey) {
      reset()
      return
    }
    setOpen((value) => !value)
  }

  return (
    <Tooltip content={tipContent} side="top" align="center">
    <span
      ref={rootRef}
      className={['u-field-label-wrap', className].filter(Boolean).join(' ')}
    >
      <button
        type="button"
        className="u-field-label is-active"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={disabled}
        title={nativeTitle}
        onMouseDown={onMouseDown}
        {...scrubProps}
        onClick={onLabelClick}
      >
        {labelBody}
      </button>
      {override ? (
        <button
          type="button"
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            panel?.onSelectSelector(override.jump, override.prop)
          }}
        >
          {override.text}
        </button>
      ) : null}
      {open ? (
        <div
          id={menuId}
          ref={menuRef}
          className={['u-field-label-menu', dropUp ? 'is-up' : ''].filter(Boolean).join(' ')}
          role="menu"
        >
          <button
            type="button"
            className="u-field-label-menu-item"
            role="menuitem"
            onClick={(event) => {
              // preventDefault so this works even when nested in a <label>.
              event.preventDefault()
              reset()
            }}
          >
            <ResetLabelIcon className="u-field-label-menu-icon" />
            <span>{resetLabel}</span>
            <span className="u-field-label-menu-shortcut">Option + click</span>
          </button>
          {menuNote ? (
            <div className="u-field-label-menu-note">
              {typeof menuNote === 'function' ? menuNote(() => setOpen(false)) : menuNote}
            </div>
          ) : null}
        </div>
      ) : null}
    </span>
    </Tooltip>
  )
}
