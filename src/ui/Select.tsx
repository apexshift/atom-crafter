import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { endDragNotes, hoverNote } from './sound.js'
import { useSoundHere } from './soundScope.jsx'
import { CheckIcon, ChevronDownIcon } from '../icons/index.ts'
import PopupSurface from './PopupSurface.tsx'
import { panelBounds } from '../style-panel/lib/panel-box.ts'
import { asPreview } from '../page/previewEdit.ts'
import './Select.css'
import '../style-panel/utilities.css'

export const POPUP_GAP = 4
const POPUP_EDGE = 8
const POPUP_MIN = 120
export function popupBox(
  rect: { top: number; bottom: number },
  wanted: number,
  winH: number,
): { top?: number; bottom?: number; maxHeight?: number } {
  const roomBelow = winH - rect.bottom - POPUP_GAP - POPUP_EDGE
  const roomAbove = rect.top - POPUP_GAP - POPUP_EDGE
  const up = wanted > roomBelow && roomAbove > roomBelow
  const room = Math.max(POPUP_MIN, up ? roomAbove : roomBelow)
  return {
    top: up ? undefined : rect.bottom + POPUP_GAP,
    bottom: up ? winH - rect.top + POPUP_GAP : undefined,
    maxHeight: wanted > room ? room : undefined,
  }
}

// Encapsulates the previewOriginRef pattern for Select callers that need live
// preview with revert-on-dismiss. Pass the same ref and the current committed
// value on every render; spread the result onto <Select onChange onPreview>.
export function selectPreviewHandlers(
  ref: { current: string | null },
  currentValue: string,
  apply: (v: string) => void,
): { onChange: (v: string) => void; onPreview: (v: string | null) => void } {
  return {
    // Previews write the hovered option so the canvas shows it, but aren't
    // undo steps (#762): only the pick is. Picking the value that was there
    // before the previews is a revert, not an edit.
    onChange(v) {
      const orig = ref.current; ref.current = null;
      if (orig !== null && v === orig) asPreview(() => apply(v));
      else apply(v);
    },
    onPreview(v) {
      if (v === null) {
        const orig = ref.current; ref.current = null;
        if (orig !== null) asPreview(() => apply(orig));
      } else {
        if (ref.current === null) ref.current = currentValue;
        asPreview(() => apply(v));
      }
    },
  };
}

export type SelectOption<T extends string> = {
  value: T
  /** Plain-text label — also used for type-ahead and search matching. */
  label: string
  /** Optional leading icon. */
  icon?: ReactNode
  /** Additional text used as a search hint (not displayed). */
  hint?: string
  /** Show a trailing status dot. */
  marked?: boolean
  /** Non-selectable group subheader. Its `value` just needs to be unique. */
  heading?: boolean
  /** Indent to show the option nests under the preceding heading. */
  indent?: boolean
  /** Visually dim the option (unset / placeholder). */
  dim?: boolean
  /** Trigger label override — use when the list label is context-scoped. */
  triggerLabel?: string
  /** Trigger icon override. Falls back to `icon`. */
  triggerIcon?: ReactNode
  /** Opaque tone token exposed as `data-tone` on the trigger when selected. */
  tone?: string
  /** Row-level action (edit pencil, etc.). Shown on the hovered row only. */
  action?: { icon: ReactNode; label: string; onSelect: () => void }
}

export type SelectProps<T extends string> = {
  value: T
  onChange: (value: T) => void
  options: SelectOption<T>[]
  ariaLabel?: string
  /** id of an external element that labels this control. */
  labelId?: string
  className?: string
  disabled?: boolean
  id?: string
  /** Editable field rendered in place of the value label. The chevron still
   *  opens the option list. */
  customInput?: ReactNode
  /** 'default' = pill trigger; 'link' = compact text-link trigger. */
  variant?: 'default' | 'link'
  /** Show a filter input pinned to the top of the open list. */
  searchable?: boolean
  /** Placeholder for the search input (searchable only). */
  searchPlaceholder?: string
  /** Render the trigger with its label only, even when the selected option
   *  has an icon. */
  hideTriggerIcon?: boolean
  /** Placeholder shown on the trigger when no option matches `value`. */
  placeholder?: string
  /** Extra class(es) added to the popup surface — use when a caller needs to
   *  style or identify the open list (e.g. a collection-specific menu skin). */
  menuClassName?: string
  /** Live-preview the highlighted option: called with a value as the pointer
   *  or arrow keys land on it, and with `null` when the list closes WITHOUT a
   *  pick (put the original back). A pick fires `onChange` instead. */
  onPreview?: (value: T | null) => void
}

// ── Positioning ────────────────────────────────────────────────────────────
//
// One helper unifies both positioning concerns:
//   1. Flip vertically (below unless above has more room) — via popupBox().
//   2. Stay horizontally inside the clipping panel (link variant only).
//
// The default variant always matches the trigger's width, so it is already
// inside the panel; the link variant has a natural width and may overhang.

type PopupPos = {
  left: number
  top?: number
  bottom?: number
  width?: number
  maxHeight?: number
}

function computePopupPos(
  triggerEl: HTMLElement,
  popupEl: HTMLElement | null,
  variant: 'default' | 'link',
  optionCount: number,
): PopupPos {
  const rect = triggerEl.getBoundingClientRect()

  const estimated = optionCount * 28 + 16
  const wanted = popupEl ? popupEl.scrollHeight : estimated
  const vert = popupBox(rect, wanted, window.innerHeight)

  if (variant === 'link') {
    const margin = 8
    const bounds = panelBounds(triggerEl)
    const naturalLeft = rect.left
    const popupWidth = popupEl ? popupEl.offsetWidth : 320
    const naturalRight = naturalLeft + popupWidth
    const clampedLeft =
      naturalRight > bounds.right - margin
        ? Math.max(bounds.left + margin, (bounds.right - margin) - popupWidth)
        : naturalLeft < bounds.left + margin
          ? bounds.left + margin
          : naturalLeft
    return { left: clampedLeft, ...vert }
  }

  return { left: rect.left, width: rect.width, ...vert }
}

// ── Component ──────────────────────────────────────────────────────────────

export default function Select<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  labelId,
  className,
  disabled,
  id,
  customInput,
  variant = 'default',
  searchable = false,
  searchPlaceholder = 'Search…',
  hideTriggerIcon = false,
  placeholder,
  menuClassName,
  onPreview,
}: SelectProps<T>) {
  const sounds = useSoundHere()
  const baseId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const popupRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const typeahead = useRef('')
  const typeaheadTimer = useRef<number | null>(null)

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [pos, setPos] = useState<PopupPos | null>(null)

  const selectedOption = useMemo(
    () =>
      options.find((o) => !o.heading && o.value === value) ??
      options.find((o) => !o.heading),
    [options, value],
  )

  // Filter while searching. A heading shows when any of its options match, or
  // when the heading label itself matches.
  const displayed = useMemo(() => {
    if (!searchable || !query.trim()) return options
    const q = query.trim().toLowerCase()
    const out: SelectOption<T>[] = []
    let heading: SelectOption<T> | null = null
    let headingMatches = false
    let headingPushed = false
    for (const option of options) {
      if (option.heading) {
        heading = option
        headingMatches = option.label.toLowerCase().includes(q)
        headingPushed = false
        if (headingMatches) { out.push(option); headingPushed = true }
        continue
      }
      const rowText = `${option.label} ${option.hint ?? ''}`.toLowerCase()
      if (headingMatches || rowText.includes(q)) {
        if (heading && !headingPushed) { out.push(heading); headingPushed = true }
        out.push(option)
      }
    }
    return out
  }, [options, query, searchable])

  const firstSelectable = Math.max(0, displayed.findIndex((o) => !o.heading))
  const lastSelectable = (() => {
    for (let i = displayed.length - 1; i >= 0; i -= 1) {
      if (!displayed[i].heading) return i
    }
    return 0
  })()

  const found = displayed.findIndex((o) => !o.heading && o.value === value)
  const selectedIndex = found >= 0 ? found : firstSelectable
  const [activeIndex, setActiveIndex] = useState(selectedIndex)

  const optionId = (index: number) => `${baseId}-opt-${index}`

  // ── Live preview ─────────────────────────────────────────────────────────

  const onPreviewRef = useRef(onPreview)
  onPreviewRef.current = onPreview
  const shownRef = useRef<T | null>(null)
  const emittedRef = useRef(false)

  const cancelPreview = useCallback(() => {
    shownRef.current = null
    if (!emittedRef.current) return
    emittedRef.current = false
    onPreviewRef.current?.(null)
  }, [])

  const cancelMenu = useCallback(() => {
    setOpen(false)
    cancelPreview()
  }, [cancelPreview])

  // Emit as the highlight moves.
  useEffect(() => {
    if (!open || !onPreviewRef.current) return
    const option = displayed[activeIndex]
    if (!option || option.heading) return
    if (shownRef.current === null) shownRef.current = value
    if (option.value === shownRef.current) return
    // eslint-disable-next-line local/no-unvalidated-assertion
    shownRef.current = option.value as T
    emittedRef.current = true
    // eslint-disable-next-line local/no-unvalidated-assertion
    onPreviewRef.current(option.value as T)
  }, [open, activeIndex, displayed, value])

  // Revert if unmounted while a preview is showing.
  useEffect(
    () => () => { if (emittedRef.current) onPreviewRef.current?.(null) },
    [],
  )

  // ── Sound ─────────────────────────────────────────────────────────────────

  const soundOpenedRef = useRef(false)
  useEffect(() => {
    if (!sounds) return
    if (!open) {
      if (soundOpenedRef.current) {
        soundOpenedRef.current = false
        endDragNotes()
      }
      return
    }
    if (!soundOpenedRef.current) {
      soundOpenedRef.current = true
      return
    }
    if (displayed[activeIndex]) hoverNote(activeIndex, displayed.length)
  }, [sounds, open, activeIndex, displayed])

  // ── Popup positioning ────────────────────────────────────────────────────

  useLayoutEffect(() => {
    const trigger = rootRef.current
    if (!open || !trigger) { if (!open) setPos(null); return }
    const next = computePopupPos(trigger, popupRef.current, variant, displayed.length)
    setPos((prev) => {
      if (
        prev &&
        prev.left === next.left &&
        prev.width === next.width &&
        prev.top === next.top &&
        prev.bottom === next.bottom &&
        prev.maxHeight === next.maxHeight
      ) return prev
      return next
    })
  }, [open, displayed.length, pos, variant])

  // ── Open / close ─────────────────────────────────────────────────────────

  const openMenu = useCallback(
    (index = selectedIndex) => {
      if (disabled) return
      let idx = clampIndex(index, displayed.length)
      if (displayed[idx]?.heading) {
        for (let k = 1; k <= displayed.length; k += 1) {
          const i = (idx + k) % displayed.length
          if (!displayed[i].heading) { idx = i; break }
        }
      }
      setActiveIndex(idx)
      shownRef.current = null
      emittedRef.current = false
      setOpen(true)
      window.requestAnimationFrame(() => {
        ;(searchable ? searchRef.current : listRef.current)?.focus({ preventScroll: true })
      })
    },
    [disabled, displayed, selectedIndex, searchable],
  )



  const choose = useCallback(
    (index: number) => {
      const option = displayed[index]
      if (!option || option.heading) return
      shownRef.current = null
      emittedRef.current = false
      // eslint-disable-next-line local/no-unvalidated-assertion
      onChange(option.value as T)
      setOpen(false)
      window.requestAnimationFrame(() => buttonRef.current?.focus({ preventScroll: true }))
    },
    [displayed, onChange],
  )

  const move = useCallback(
    (from: number, dir: number) => {
      const n = displayed.length
      if (n === 0) return
      for (let k = 1; k <= n; k += 1) {
        const i = (((from + dir * k) % n) + n) % n
        if (!displayed[i].heading) { setActiveIndex(i); return }
      }
    },
    [displayed],
  )

  const runTypeahead = useCallback(
    (key: string): boolean => {
      if (key.length !== 1 || !/\S/.test(key)) return false
      if (typeaheadTimer.current !== null) window.clearTimeout(typeaheadTimer.current)
      const q = `${typeahead.current}${key}`.toLowerCase()
      typeahead.current = q
      typeaheadTimer.current = window.setTimeout(() => {
        typeahead.current = ''
        typeaheadTimer.current = null
      }, 500)
      const start = (activeIndex + (q.length === 1 ? 1 : 0)) % displayed.length
      for (let i = 0; i < displayed.length; i += 1) {
        const index = (start + i) % displayed.length
        if (!displayed[index].heading && displayed[index].label.toLowerCase().startsWith(q)) {
          setActiveIndex(index)
          return true
        }
      }
      return false
    },
    [activeIndex, displayed],
  )

  // Keep active index in sync with selected value while closed.
  useEffect(() => {
    if (!open) setActiveIndex(selectedIndex)
  }, [selectedIndex, open])


  // Reset filter on close.
  useEffect(() => {
    if (!open) setQuery('')
  }, [open])




  // Re-highlight first match when query changes.
  useEffect(() => {
    if (open && searchable) setActiveIndex(firstSelectable)
  }, [query])


  // Close on outside pointer down.
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      // eslint-disable-next-line local/no-unvalidated-assertion
      if (rootRef.current?.contains(event.target as Node)) return
      // eslint-disable-next-line local/no-unvalidated-assertion
      if (popupRef.current?.contains(event.target as Node)) return
      cancelMenu()
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => window.removeEventListener('pointerdown', onPointerDown, true)
  }, [open, cancelMenu])

  // Scroll to keep active option visible.
  useEffect(() => {
    if (!open || activeIndex < 0) return
    const list = listRef.current ?? popupRef.current
    const el = list?.children[activeIndex]
    if (el instanceof HTMLElement) el.scrollIntoView({ block: 'nearest' })
  }, [open, activeIndex])

  // Focus search input when opened.
  useEffect(() => {
    if (!open || !searchable) return
    const t = window.setTimeout(() => searchRef.current?.focus(), 0)
    return () => window.clearTimeout(t)
  }, [open, searchable])

  // Cleanup typeahead timer on unmount.
  useEffect(
    () => () => { if (typeaheadTimer.current !== null) window.clearTimeout(typeaheadTimer.current) },
    [],
  )

  // ── Keyboard handlers ────────────────────────────────────────────────────

  const onButtonKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    switch (event.key) {
      case 'ArrowDown':
      case 'Enter':
      case ' ':
        event.preventDefault()
        openMenu()
        return
      case 'ArrowUp':
      case 'End':
        event.preventDefault()
        openMenu(lastSelectable)
        return
      case 'Home':
        event.preventDefault()
        openMenu(firstSelectable)
        return
      case 'Escape':
        if (open) {
          event.stopPropagation()
          event.preventDefault()
          cancelMenu()
        }
        return
      default:
        if (!searchable && runTypeahead(event.key)) {
          event.preventDefault()
          setOpen(true)
          window.requestAnimationFrame(() => listRef.current?.focus({ preventScroll: true }))
        }
    }
  }

  const onNavKey = (event: KeyboardEvent<HTMLElement>): boolean => {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault(); move(activeIndex, 1); return true
      case 'ArrowUp':
        event.preventDefault(); move(activeIndex, -1); return true
      case 'Home':
        event.preventDefault(); setActiveIndex(firstSelectable); return true
      case 'End':
        event.preventDefault(); setActiveIndex(lastSelectable); return true
      case 'Enter':
      case ' ':
        event.preventDefault(); choose(activeIndex); return true
      case 'Escape':
        event.stopPropagation(); event.preventDefault(); cancelMenu(); buttonRef.current?.focus({ preventScroll: true }); return true
      case 'Tab':
        cancelMenu(); return true
      default:
        return false
    }
  }

  const onListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === ' ') { event.preventDefault(); choose(activeIndex); return }
    if (onNavKey(event)) return
    if (runTypeahead(event.key)) event.preventDefault()
  }

  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === ' ') return
    onNavKey(event)
  }

  // ── Render ────────────────────────────────────────────────────────────────

  const triggerLabel = selectedOption ? (selectedOption.triggerLabel ?? selectedOption.label) : (placeholder ?? '')
  const triggerIcon = selectedOption?.triggerIcon ?? selectedOption?.icon

  const rootClass = [
    'u-select',
    variant === 'link' ? 'is-link' : '',
    open ? 'is-open' : '',
    disabled ? 'is-disabled' : '',
    className,
  ].filter(Boolean).join(' ')

  const popupStyle: React.CSSProperties = pos
    ? {
        left: pos.left,
        top: pos.top,
        bottom: pos.bottom,
        width: pos.width,
        maxHeight: pos.maxHeight,
      }
    : { left: 0 }

  return (
    <div ref={rootRef} className={rootClass}>
      {customInput != null ? (
        <div className="u-select-button is-custom">
          {customInput}
          <button
            ref={buttonRef}
            id={id}
            type="button"
            className="u-select-chevron-btn"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-label={ariaLabel}
            aria-labelledby={labelId}
            disabled={disabled}
            onClick={() => (open ? cancelMenu() : openMenu())}
            onKeyDown={onButtonKeyDown}
          >
            <ChevronDownIcon className="u-select-chevron" />
          </button>
        </div>
      ) : variant === 'link' ? (
        <button
          ref={buttonRef}
          id={id}
          type="button"
          className="u-select-link"
          data-tone={selectedOption?.tone}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={ariaLabel}
          aria-labelledby={labelId}
          disabled={disabled}
          onClick={() => (open ? cancelMenu() : openMenu())}
          onKeyDown={onButtonKeyDown}
        >
          {!hideTriggerIcon && triggerIcon != null ? <span className="u-select-icon">{triggerIcon}</span> : null}
          <span className="u-select-label">{triggerLabel}</span>
          <ChevronDownIcon className="u-select-chevron" />
        </button>
      ) : (
        <button
          ref={buttonRef}
          id={id}
          type="button"
          className="u-select-button"
          data-tone={selectedOption?.tone}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={ariaLabel}
          aria-labelledby={labelId}
          disabled={disabled}
          onClick={() => (open ? cancelMenu() : openMenu())}
          onKeyDown={onButtonKeyDown}
        >
          <span className="u-select-value">
            {!hideTriggerIcon && triggerIcon != null ? <span className="u-select-icon">{triggerIcon}</span> : null}
            <span className="u-select-label">{triggerLabel}</span>
          </span>
          <ChevronDownIcon className="u-select-chevron" />
        </button>
      )}

      {open ? (
        <PopupSurface
          ref={popupRef}
          className={['u-select-popup', menuClassName].filter(Boolean).join(' ')}
          style={popupStyle}
        >
          {searchable ? (
            <div className="u-select-search">
              <input
                ref={searchRef}
                type="text"
                className="u-select-search-input"
                placeholder={searchPlaceholder}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onSearchKeyDown}
                aria-label={ariaLabel ? `Search ${ariaLabel}` : 'Search'}
                spellCheck={false}
                autoComplete="off"
              />
            </div>
          ) : null}
          <div
            ref={listRef}
            role="listbox"
            tabIndex={-1}
            aria-label={ariaLabel}
            aria-labelledby={labelId}
            aria-activedescendant={optionId(activeIndex)}
            onKeyDown={searchable ? undefined : onListKeyDown}
            style={{ outline: 'none', display: 'contents' }}
          >
            {displayed.length === 0 ? (
              <div className="u-select-empty" role="presentation">No matches</div>
            ) : (
              displayed.map((option, index) => {
                if (option.heading) {
                  return (
                    <div key={option.value} className="u-select-heading" role="presentation">
                      {option.icon != null ? <span className="u-select-icon">{option.icon}</span> : null}
                      <span className="u-select-heading-label">{option.label}</span>
                    </div>
                  )
                }
                const isSelected = option.value === value
                const isActive = index === activeIndex
                return (
                  <div
                    key={option.value}
                    id={optionId(index)}
                    className={[
                      'u-select-option',
                      isActive ? 'is-active' : '',
                      isSelected ? 'is-selected' : '',
                      option.indent ? 'is-indented' : '',
                      option.dim ? 'is-dim' : '',
                    ].filter(Boolean).join(' ')}
                    role="option"
                    aria-selected={isSelected}
                    data-active={isActive || undefined}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => choose(index)}
                  >
                    <span className="u-select-check" aria-hidden="true">
                      {isSelected ? <CheckIcon size={14} /> : null}
                    </span>
                    {option.icon != null ? <span className="u-select-icon">{option.icon}</span> : null}
                    <span className="u-select-label">{option.label}</span>
                    {option.marked ? <span className="u-select-dot" aria-hidden="true" /> : null}
                    {option.action ? (
                      <button
                        type="button"
                        className="u-select-action"
                        title={option.action.label}
                        aria-label={option.action.label}
                        tabIndex={-1}
                        onClick={(e) => {
                          e.stopPropagation()
                          const run = option.action!.onSelect
                          cancelMenu()
                          run()
                        }}
                      >
                        {option.action.icon}
                      </button>
                    ) : null}
                  </div>
                )
              })
            )}
          </div>
        </PopupSurface>
      ) : null}
    </div>
  )
}

function clampIndex(index: number, length: number): number {
  if (length <= 0) return 0
  return Math.min(length - 1, Math.max(0, index))
}
