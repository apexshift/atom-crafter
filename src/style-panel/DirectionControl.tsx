import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import SegmentPill from './components/SegmentPill'
import { commitInPlace } from './lib/commit-in-place'
import Tooltip from '../shortcuts/Tooltip'
import {
  FlexRowIcon, FlexColumnIcon, FlexRowReverseIcon, FlexColumnReverseIcon,
  RowWrapIcon, RowWrapReverseIcon, RowReverseWrapIcon, RowReverseWrapReverseIcon,
  ColumnWrapIcon, ColumnWrapReverseIcon, ColumnReverseWrapIcon, ColumnReverseWrapReverseIcon,
  ChevronDownIcon,
} from '../icons/index.ts'

// The flex Direction / flow control — shown only when `display` is flex. Two fixed
// segments (→ single row, ↓ single column) plus a third slot that shows whichever
// non-standard flow is selected. The chevron opens a grouped menu of every
// direction × wrap combination and a Custom escape hatch (unset / var(), like the
// Display control). Standard picks write the `flex-direction` + `flex-wrap`
// longhands; Custom writes a free `flex-direction` value.

// ─────────────────────────── Flow model ───────────────────────────

const FLEX_DIRECTIONS = ['row', 'row-reverse', 'column', 'column-reverse']

type Flow = {
  /** Normalized `<direction> [wrap]` key — matches the parent's current-state string. */
  value: string
  direction: string
  wrap: string
  icon: ReactNode
  /** Menu-item label within its group. */
  label: string
  /** A single-row / single-column primary — shown as a fixed segment, and only
   *  listed in the menu while in custom mode (so you can return to it). */
  primary?: boolean
}

const dirPhrase: Record<string, string> = {
  row: 'left to right', 'row-reverse': 'right to left', column: 'top to bottom', 'column-reverse': 'bottom to top',
}
const flow = (direction: string, wrap: string, icon: ReactNode, label: string, primary = false): Flow => ({
  value: wrap === 'nowrap' ? direction : `${direction} ${wrap}`,
  direction,
  wrap,
  icon,
  label,
  primary,
})
const tipFor = (f: Flow) => `Stack children ${dirPhrase[f.direction]}, ${f.label.toLowerCase()}`

// The chevron menu, grouped by primary direction. The two `primary` rows double as
// the fixed → / ↓ segments.
const GROUPS: ReadonlyArray<{ header: string; options: Flow[] }> = [
  { header: 'Left to right', options: [
    flow('row', 'nowrap', <FlexRowIcon />, 'Single row', true),
    flow('row', 'wrap', <RowWrapIcon />, 'Wrap down'),
    flow('row', 'wrap-reverse', <RowWrapReverseIcon />, 'Wrap up'),
  ] },
  { header: 'Right to left', options: [
    flow('row-reverse', 'nowrap', <FlexRowReverseIcon />, 'Single row'),
    flow('row-reverse', 'wrap', <RowReverseWrapIcon />, 'Wrap down'),
    flow('row-reverse', 'wrap-reverse', <RowReverseWrapReverseIcon />, 'Wrap up'),
  ] },
  { header: 'Top to bottom', options: [
    flow('column', 'nowrap', <FlexColumnIcon />, 'Single column', true),
    flow('column', 'wrap', <ColumnWrapIcon />, 'Wrap right'),
    flow('column', 'wrap-reverse', <ColumnWrapReverseIcon />, 'Wrap left'),
  ] },
  { header: 'Bottom to top', options: [
    flow('column-reverse', 'nowrap', <FlexColumnReverseIcon />, 'Single column'),
    flow('column-reverse', 'wrap', <ColumnReverseWrapIcon />, 'Wrap right'),
    flow('column-reverse', 'wrap-reverse', <ColumnReverseWrapReverseIcon />, 'Wrap left'),
  ] },
]
const ALL = GROUPS.flatMap((group) => group.options)
const ROW = ALL.find((f) => f.value === 'row')!
const COLUMN = ALL.find((f) => f.value === 'column')!
const NONSTANDARD = ALL.filter((f) => !f.primary)
const DEFAULT_THIRD = NONSTANDARD[0] // Left to right, wrap down


// ─────────────────────────── Custom value helpers ───────────────────────────

function parseImportant(input: string): { value: string; important: boolean } {
  const match = input.match(/!\s*important\s*$/i)
  if (match) return { value: input.slice(0, match.index).trim(), important: true }
  return { value: input.trim(), important: false }
}
const joinImportant = (value: string, important: boolean) => (important ? `${value} !important` : value)

function CustomField({ value, important, busy, inputRef, onCommit }: {
  value: string
  important: boolean
  busy: boolean
  inputRef: React.RefObject<HTMLInputElement | null>
  onCommit: (value: string, important: boolean) => void
}) {
  const [draft, setDraft] = useState(joinImportant(value, important))
  const focused = useRef(false)
  useEffect(() => { if (!focused.current) setDraft(joinImportant(value, important)) }, [value, important])
  const commit = () => {
    const parsed = parseImportant(draft)
    if (parsed.value && (parsed.value !== value.trim() || parsed.important !== important)) onCommit(parsed.value, parsed.important)
  }
  return (
    <input
      ref={inputRef}
      className="embed-editor_value-input embed-editor_display-input"
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onFocus={() => { focused.current = true }}
      onBlur={() => { focused.current = false; commit() }}
      onKeyDown={(event) => { if (event.key === 'Enter') commitInPlace(event.currentTarget) }}
      disabled={busy}
      spellCheck={false}
      aria-label="Direction value"
      placeholder="custom value"
    />
  )
}

// ─────────────────────────── Control ───────────────────────────

export default function DirectionControl({ value, rawDirection, important, busy, onCommit, onCommitCustom }: {
  /** Normalized `<direction> [wrap]` string (standard highlighting). */
  value: string
  /** Raw `flex-direction` value — a free value (var()/unset/…) triggers custom mode. */
  rawDirection: string
  important: boolean
  busy: boolean
  onCommit: (direction: string, wrap: string) => void
  onCommitCustom: (value: string, important: boolean) => void
}) {
  const current = value.trim().toLowerCase() || 'row'
  const dir = rawDirection.trim().toLowerCase()
  // Custom whenever flex-direction is a free value, or carries !important.
  const customMode = important || (dir !== '' && !FLEX_DIRECTIONS.includes(dir))

  const thirdMatch = NONSTANDARD.find((f) => f.value === current)
  const third = thirdMatch ?? DEFAULT_THIRD

  const [open, setOpen] = useState(false)
  const [hovered, setHovered] = useState<Flow | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const wantFocus = useRef(false)

  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => { if (!rootRef.current?.contains(event.target as Node)) setOpen(false) }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey) // widget-local: Escape closes the flex-direction menu.
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])
  useEffect(() => { if (!open) setHovered(null) }, [open])

  // Focus the custom field once its `unset` write settles (input is disabled mid-save).
  useEffect(() => {
    if (customMode && wantFocus.current && !busy) {
      wantFocus.current = false
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [customMode, busy])

  const pick = (next: Flow) => { setOpen(false); if (customMode || next.value !== current) onCommit(next.direction, next.wrap) }
  const enterCustom = () => { setOpen(false); wantFocus.current = true; onCommitCustom('unset', false) }

  const seg = (f: Flow, active: boolean) => (
    <Tooltip content={tipFor(f)} className="u-segmented-popup" placement="right-start" delay={500}>
      <button
        type="button"
        role="radio"
        aria-checked={active}
        className={`embed-editor_display-seg ${active ? 'is-selected' : ''}`}
        disabled={busy}
        aria-label={tipFor(f)}
        onClick={() => pick(f)}
      >
        {f.icon}
      </button>
    </Tooltip>
  )

  return (
    <div ref={rootRef} className={`embed-editor_display ${customMode ? 'is-custom' : ''}`} role="group" aria-label="Direction">
      {customMode ? (
        <CustomField value={rawDirection} important={important} busy={busy} inputRef={inputRef} onCommit={onCommitCustom} />
      ) : (
        <>
          <SegmentPill />
          {seg(ROW, current === ROW.value)}
          {seg(COLUMN, current === COLUMN.value)}
          {seg(third, !!thirdMatch)}
        </>
      )}
      <button
        type="button"
        className="embed-editor_display-arrow"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More direction options"
        disabled={busy}
        onClick={() => setOpen((value) => !value)}
      >
        <ChevronDownIcon />
      </button>

      {open ? (
        <div className="embed-editor_direction-menu" role="menu">
          {GROUPS.map((group) => {
            // Primaries (single row / single column) live on the segments; only surface
            // them in the menu while in custom mode, so there's a way back to them.
            const options = customMode ? group.options : group.options.filter((option) => !option.primary)
            return (
              <div className="embed-editor_direction-group" key={group.header}>
                <div className="embed-editor_direction-header">{group.header}</div>
                {options.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    role="menuitemradio"
                    aria-checked={!customMode && current === option.value}
                    className={`embed-editor_direction-item ${!customMode && current === option.value ? 'is-selected' : ''}`}
                    onClick={() => pick(option)}
                    onMouseEnter={() => setHovered(option)}
                    onMouseLeave={() => setHovered(null)}
                  >
                    <span className="embed-editor_direction-item-icon">{option.icon}</span>
                    <span>{option.label}</span>
                  </button>
                ))}
              </div>
            )
          })}
          <div className="embed-editor_direction-group">
            <button
              type="button"
              role="menuitemradio"
              aria-checked={customMode}
              className={`embed-editor_direction-item ${customMode ? 'is-selected' : ''}`}
              onClick={enterCustom}
              onMouseEnter={() => setHovered(null)}
            >
              <span className="embed-editor_direction-item-icon" />
              <span>Custom</span>
            </button>
          </div>
          <div className="embed-editor_direction-footer">
            {hovered
              ? <><code>flex-direction: {hovered.direction}</code><code>flex-wrap: {hovered.wrap}</code></>
              : 'Hover an option to see direction and wrap values.'}
          </div>
        </div>
      ) : null}

    </div>
  )
}
