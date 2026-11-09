import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import './SegmentedControl.css'
import Tooltip from './Tooltip'
import { useHighlight } from '../style-panel/lib/computed-style'
import { ChevronDownIcon } from '../icons/index.ts'
import VariableConnect from '../style-panel/VariableConnect'
import { panelBounds } from '../style-panel/lib/panel-box'
import { popupBox } from './Select'
import type { ReactNode } from 'react'

export type SegmentedOption<T extends string> = {
  value: T
  label: ReactNode
  /** Accessible label when `label` is an icon or otherwise not descriptive text. */
  ariaLabel?: string
  /** Rich tooltip shown after a short hover (with a down-arrow to this segment). */
  tooltip?: ReactNode
  /** Label shown in the field-variant dropdown menu (required for `variant="field"`). */
  menuLabel?: string
}

// ── Field-variant helpers ─────────────────────────────────────────────────────

function parseImportant(input: string): { value: string; important: boolean } {
  const match = input.match(/!\s*important\s*$/i)
  if (match) return { value: input.slice(0, match.index).trim(), important: true }
  return { value: input.trim(), important: false }
}
const joinImportant = (v: string, imp: boolean) => (imp ? `${v} !important` : v)

function FieldInput({ value, important, busy, inputRef, ariaLabel, onCommit, onLiveCommit, onClear }: {
  value: string
  important: boolean
  busy: boolean
  inputRef: React.RefObject<HTMLInputElement | null>
  ariaLabel?: string
  onCommit: (value: string, important: boolean) => void
  onLiveCommit?: (value: string, important: boolean) => void
  onClear?: () => void
}) {
  const [draft, setDraft] = useState(joinImportant(value, important))
  const focused = useRef(false)
  const liveTimer = useRef<number | null>(null)
  useEffect(() => { if (!focused.current) setDraft(joinImportant(value, important)) }, [value, important])
  const cancelLive = () => { if (liveTimer.current != null) { window.clearTimeout(liveTimer.current); liveTimer.current = null } }
  useEffect(() => cancelLive, [])
  const scheduleLive = (text: string) => {
    if (!onLiveCommit) return
    cancelLive()
    liveTimer.current = window.setTimeout(() => {
      liveTimer.current = null
      const trimmed = text.trim()
      if (!trimmed) return
      const parsed = parseImportant(trimmed)
      onLiveCommit(parsed.value, parsed.important)
    }, 100)
  }
  const commit = () => {
    const trimmed = draft.trim()
    if (!trimmed) { onClear?.(); return }
    const parsed = parseImportant(trimmed)
    if (parsed.value && (parsed.value !== value.trim() || parsed.important !== important)) {
      onCommit(parsed.value, parsed.important)
    }
  }
  return (
    <input
      ref={inputRef}
      className="u-segmented-input"
      value={draft}
      onChange={(e) => { setDraft(e.target.value); scheduleLive(e.target.value) }}
      onFocus={() => { focused.current = true }}
      onBlur={() => { focused.current = false; cancelLive(); commit() }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
      disabled={busy}
      spellCheck={false}
      aria-label={ariaLabel ?? 'Value'}
      placeholder="custom value"
    />
  )
}

function FieldMenuItem({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={selected}
      className={`u-segmented-menu-item${selected ? ' is-selected' : ''}`}
      onClick={onClick}
    >
      {label}
    </button>
  )
}

// ── Prop types ────────────────────────────────────────────────────────────────

type BaseProps<T extends string> = {
  variant?: undefined
  options: ReadonlyArray<SegmentedOption<T>>
  value: T
  onChange: (value: T) => void
  ariaLabel?: string
  className?: string
  /** 'fill' (default) — equal-width segments; 'hug' — content-width segments. */
  widthMode?: 'fill' | 'hug'
  /** Dim and block interaction while still showing the current value. */
  disabled?: boolean
}

export type SegmentedFieldOption = SegmentedOption<string> & { menuLabel: string }

type FieldVariantProps = {
  variant: 'field'
  options: ReadonlyArray<SegmentedFieldOption>
  /** The raw authored value (may be '' when unset). */
  value: string
  important: boolean
  /** CSS property for computed-value highlight (passed to useHighlight). */
  prop?: string
  /** Shown when the property is unset and the page can't be asked. */
  fallback: string
  busy: boolean
  onCommit: (value: string, important: boolean) => void
  /** Called with 100 ms debounce as the user types in the custom field. */
  onLiveCommit?: (value: string, important: boolean) => void
  /** Called when the user empties the custom field and blurs. */
  onClear?: () => void
  /** Offer the project's variables on the custom field (filtered by `prop`); a
   *  picked variable commits as the value. */
  variablePicker?: boolean
  ariaLabel?: string
  className?: string
  widthMode?: 'fill' | 'hug'
}

type Props<T extends string> = BaseProps<T> | FieldVariantProps

// ── Component ─────────────────────────────────────────────────────────────────

/**
 * Segmented tab control with a sliding indicator. The indicator is measured
 * from the active button's real geometry so it lands correctly under CSS zoom
 * (offsetLeft/offsetWidth, not getBoundingClientRect).
 *
 * Pass `variant="field"` to enable the field variant: a trailing dropdown
 * gives a "Custom" escape hatch (and, while custom, a back-to-option menu).
 */
export default function SegmentedControl<T extends string>(props: Props<T>) {
  const isField = props.variant === 'field'
  const { options, ariaLabel, className, widthMode = 'fill' } = props

  // ── Field-variant derived state (hooks must be called unconditionally) ──
  // eslint-disable-next-line local/no-unvalidated-assertion
  const fValue   = isField ? (props as FieldVariantProps).value   : ''
  // eslint-disable-next-line local/no-unvalidated-assertion
  const fProp    = isField ? ((props as FieldVariantProps).prop ?? '') : ''
  // eslint-disable-next-line local/no-unvalidated-assertion
  const fFallback = isField ? (props as FieldVariantProps).fallback : ''
  // eslint-disable-next-line local/no-unvalidated-assertion
  const fOptVals = isField ? (props as FieldVariantProps).options.map(o => o.value) : []
  // eslint-disable-next-line local/no-unvalidated-assertion
  const fImportant = isField ? (props as FieldVariantProps).important : false

  const current = fValue.trim().toLowerCase()
  const supported = new Set(fOptVals)
  const customMode = isField && !((supported.has(current) || !current) && !fImportant)



  // useHighlight is always called; for non-field mode it returns '' (prop='', authored='')
  const active = useHighlight(current, fProp, fOptVals, fFallback)

  // ── Indicator measurement ──
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonsRef = useRef<Array<HTMLButtonElement | null>>([])
  const [indicator, setIndicator] = useState<{ x: number; width: number } | null>(null)
  const [animated, setAnimated] = useState(false)

  // eslint-disable-next-line local/no-unvalidated-assertion
  const selectedValue = isField ? active : (props as BaseProps<T>).value
  const selectedIndex = customMode ? -1 : options.findIndex(o => o.value === selectedValue)

  useLayoutEffect(() => {
    const root = rootRef.current
    const button = selectedIndex >= 0 ? buttonsRef.current[selectedIndex] : null
    if (!root || !button) { setIndicator(null); return }
    // Use layout offsets, not getBoundingClientRect: under a CSS `zoom` ancestor,
    // rects come back in scaled coords but the inline px styles below are
    // re-zoomed, which double-scales the indicator. Offsets are zoom-independent.
    const measure = () => setIndicator({ x: button.offsetLeft, width: button.offsetWidth })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    observer.observe(button)
    return () => observer.disconnect()
  }, [selectedIndex, options.length, widthMode])


  useEffect(() => {
    const id = window.requestAnimationFrame(() => setAnimated(true))
    return () => window.cancelAnimationFrame(id)
  }, [])



  // ── Field-variant: dropdown + focus management ──
  const [open, setOpen] = useState(false)
  const [dropUp, setDropUp] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const wantFocus = useRef(false)
  // eslint-disable-next-line local/no-unvalidated-assertion
  const fBusy = isField ? (props as FieldVariantProps).busy : false


  useEffect(() => {
    if (!open) return
    // eslint-disable-next-line local/no-unvalidated-assertion
    const onDown = (e: MouseEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    // widget-local: Escape closes the field-variant's dropdown menu.
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])


  // Keep the right-anchored menu (`right: 0` in SegmentedControl.css) inside the
  // panel: shift it sideways when an edge would run off (a narrow column), and open
  // it upwards when it would overflow the bottom and there is more room above.
  useLayoutEffect(() => {
    const el = menuRef.current
    const root = rootRef.current
    if (!open || !el || !root) return
    const margin = 8
    const bounds = panelBounds(root)
    const rootRect = root.getBoundingClientRect()
    const naturalLeft = rootRect.right - el.offsetWidth
    const naturalRight = rootRect.right
    const shift = naturalLeft < bounds.left + margin ? (bounds.left + margin) - naturalLeft
      : naturalRight > bounds.right - margin ? (bounds.right - margin) - naturalRight
        : 0
    el.style.transform = shift ? `translateX(${shift}px)` : ''
    // The shared above/below rule, measured against the panel rather than the window.
    const box = popupBox({ top: rootRect.top - bounds.top, bottom: rootRect.bottom - bounds.top }, el.offsetHeight, bounds.height)
    setDropUp(box.top === undefined)
  }, [open, customMode])

  useEffect(() => {
    if (customMode && wantFocus.current && !fBusy) {
      wantFocus.current = false
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [customMode, fBusy])


  const pick = (next: string) => {
    // eslint-disable-next-line local/no-unvalidated-assertion
    const fp = props as FieldVariantProps
    setOpen(false)
    // Always commit: the shown value may be inherited from another selector, and
    // clicking it should still write it to the picked one.
    fp.onCommit(next, false)
  }
  const enterCustom = () => {
    // eslint-disable-next-line local/no-unvalidated-assertion
    const fp = props as FieldVariantProps
    setOpen(false)
    wantFocus.current = true
    fp.onCommit('unset', false)
  }




  // ── Render ──
  // eslint-disable-next-line local/no-unvalidated-assertion
  const disabled = isField ? fBusy : ((props as BaseProps<T>).disabled ?? false)


  const containerClass = [
    'u-segmented',
    widthMode === 'hug' ? 'is-hug' : '',
    !isField && disabled ? 'is-disabled' : '',
    isField && customMode ? 'is-custom' : '',
    className,
  ].filter(Boolean).join(' ')

  // Field variant, custom mode: a free-value input in place of the segments,
  // optionally offering the project's variables.
  let customField: ReactNode = null
  if (isField && customMode) {
    // eslint-disable-next-line local/no-unvalidated-assertion
    const fp = props as FieldVariantProps
    const input = (
      <FieldInput
        value={fValue}
        important={fImportant}
        busy={fBusy}
        inputRef={inputRef}
        {...(ariaLabel !== undefined ? { ariaLabel } : {})}
        onCommit={fp.onCommit}
        onLiveCommit={fp.onLiveCommit}
        onClear={fp.onClear}
      />
    )
    customField = fp.variablePicker ? (
      <VariableConnect
        ariaLabel={`Connect ${ariaLabel ?? 'value'} to a variable`}
        disabled={fBusy}
        prop={fp.prop}
        onPick={(binding) => fp.onCommit(binding, false)}
      >
        {input}
      </VariableConnect>
    ) : input
  }

  return (
    <div
      ref={rootRef}
      className={containerClass}
      role={isField ? 'group' : 'radiogroup'}
      aria-label={ariaLabel}
      aria-disabled={!isField && disabled ? true : undefined}
    >
      <span
        className={`u-segmented-indicator${animated ? ' is-animated' : ''}`}
        aria-hidden="true"
        style={
          indicator
            ? { transform: `translateX(${indicator.x}px)`, width: `${indicator.width}px` }
            : { opacity: 0 }
        }
      />

      {customField ?? (
        options.map((option, index) => (
          <Tooltip key={option.value} content={option.tooltip ?? null} side="top" align="center">
            <button
              ref={(el) => { buttonsRef.current[index] = el }}
              type="button"
              role="radio"
              aria-checked={option.value === selectedValue}
              aria-label={option.ariaLabel}
              className={`u-segmented-button${option.value === selectedValue ? ' is-selected' : ''}`}
              disabled={disabled}
              onClick={() => {
                if (isField) {
                  pick(option.value)
                } else {
                  // eslint-disable-next-line local/no-unvalidated-assertion
                  (props as BaseProps<T>).onChange(option.value as T)
                }
              }}
            >
              {option.label}
            </button>
          </Tooltip>
        ))
      )}

      {isField && (
        <>
          <button
            type="button"
            className="u-segmented-arrow"
            aria-haspopup="menu"
            aria-expanded={open}
            aria-label="More options"
            disabled={fBusy}
            onClick={() => setOpen(v => !v)}
          >
            <ChevronDownIcon />
          </button>

          {open && (
            <div ref={menuRef} className={`u-segmented-menu${dropUp ? ' is-up' : ''}`} role="menu">
              {customMode ? (
                // eslint-disable-next-line local/no-unvalidated-assertion
                (props as FieldVariantProps).options.map(o => (
                  <FieldMenuItem key={o.value} label={o.menuLabel} selected={current === o.value} onClick={() => pick(o.value)} />
                ))
              ) : (
                <FieldMenuItem label="Custom" selected={false} onClick={enterCustom} />
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
