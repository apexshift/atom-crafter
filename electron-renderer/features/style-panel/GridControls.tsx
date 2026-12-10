import Button from '../../primitives/ui/Button.tsx'
import { useEffect, useRef, useState } from 'react'
import { useStyleFieldDraft } from './useStyleFieldDraft'
import type { CSSProperties, ReactNode } from 'react'
import {
  RowWrapIcon, ColumnWrapIcon,
  AlignSelfStartIcon, AlignSelfCenterIcon, AlignSelfEndIcon, AlignSelfStretchIcon, AlignColBaselineIcon,
  AlignItemsStartIcon, AlignItemsCenterIcon, AlignItemsEndIcon, AlignItemsStretchIcon, AlignItemsBaselineIcon,
  ContentStartColIcon, ContentCenterColIcon, ContentEndColIcon, ContentStretchColIcon,
  ContentSpaceBetweenColIcon, ContentSpaceAroundColIcon,
  ContentStartRowIcon, ContentCenterRowIcon, ContentEndRowIcon, ContentStretchRowIcon,
  ContentSpaceBetweenRowIcon, ContentSpaceAroundRowIcon,
  ChevronUpIcon, ChevronDownIcon, DenseIcon, CustomizeIcon,
} from '../../primitives/icons/index.ts'
import { GroupLabel } from './TypographySection'
import FieldLabel from './components/FieldLabel'
import { PropertyLabelTip } from './components/PropertyLabelTip'
import Select, { type SelectOption } from '../../primitives/ui/Select'
import SegmentedControl, { type SegmentedOption, type SegmentedFieldOption } from '../../primitives/ui/SegmentedControl'
import Tooltip from '../../primitives/ui/Tooltip'
import GridSettings from './GridSettings'
import VariableConnect from './VariableConnect'
import type { ResolvedProp } from './lib/resolved'
import { useHighlight } from './lib/computed-style'
import { commitInPlace } from './lib/commit-in-place'

// The grid controls in the Layout section (shown when Display is grid). Mirrors
// Layout: Columns/Rows track counts, Direction (+ dense), Align (justify-items X /
// align-items Y), and Justify/Align CONTENT. Gap is the shared GapControl in the
// Layout section, so it isn't repeated here. Resolved-model API (blue when the
// picked selector sets it, clear menu on the label).

type SetProp = (prop: string, value: string, important: boolean) => void
type LiveSetProp = (prop: string, value: string | null, important: boolean) => void
type ClearProp = (prop: string | string[]) => void
type Read = (prop: string) => ResolvedProp | undefined

// ── value lists ──
// grid-auto-flow direction glyphs (the editor's flow-wrap icons): row fills across then
// wraps down; column fills down then wraps across.
const GRID_FLOW: ReadonlyArray<SegmentedOption<string>> = [
  { value: 'row', label: <RowWrapIcon />, ariaLabel: 'Horizontal', tooltip: 'Horizontal' },
  { value: 'column', label: <ColumnWrapIcon />, ariaLabel: 'Vertical', tooltip: 'Vertical' },
]
// Item alignment (justify-items = X, align-items = Y), the editor's order.
const GRID_ITEM_ALIGN = ['start', 'center', 'end', 'stretch', 'baseline']
const GRID_CONTENT = ['start', 'center', 'end', 'stretch', 'space-between', 'space-around', 'space-evenly']

// Box alignment has flex-flavoured synonyms for the same positions, and the Flex
// settings block writes those (`justify-content: flex-start` is valid on a grid
// container and behaves as `start`). Fold them onto the grid spelling for DISPLAY, so
// a value authored there — or by hand — still lands on a preset instead of dropping
// the control into its raw-value input. The declaration itself is left alone until
// the user picks something.
const GRID_SYNONYMS: Record<string, string> = {
  'flex-start': 'start',
  'flex-end': 'end',
  'self-start': 'start',
  'self-end': 'end',
  left: 'start',
  right: 'end',
  normal: 'stretch',
}
const gridKeyword = (value: string) => GRID_SYNONYMS[value] ?? value
// A content value as the bar shows it: a preset (synonyms folded onto the grid
// spelling) or, for anything else, the value as written.
const contentValue = (value: string) => {
  const keyword = gridKeyword(value.toLowerCase())
  return GRID_CONTENT.includes(keyword) ? keyword : value
}

// the editor's grid align glyphs keyed by grid keyword.
const X_ALIGN_ICONS: Record<string, ReactNode> = {
  start: <AlignSelfStartIcon />,
  center: <AlignSelfCenterIcon />,
  end: <AlignSelfEndIcon />,
  stretch: <AlignSelfStretchIcon />,
  baseline: <AlignColBaselineIcon />,
}
const Y_ALIGN_ICONS: Record<string, ReactNode> = {
  start: <AlignItemsStartIcon />,
  center: <AlignItemsCenterIcon />,
  end: <AlignItemsEndIcon />,
  stretch: <AlignItemsStretchIcon />,
  baseline: <AlignItemsBaselineIcon />,
}
// Axis-aware labels: start/end read Left/Right on X, Top/Bottom on Y .
const X_ALIGN_LABELS: Record<string, string> = { start: 'Left', center: 'Center', end: 'Right', stretch: 'Stretch', baseline: 'Baseline' }
const Y_ALIGN_LABELS: Record<string, string> = { start: 'Top', center: 'Center', end: 'Bottom', stretch: 'Stretch', baseline: 'Baseline' }

const LABELS: Record<string, string> = {
  'space-between': 'Space between', 'space-around': 'Space around', 'space-evenly': 'Space evenly',
  start: 'Start', end: 'End', center: 'Center', stretch: 'Stretch',
}
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)

const CONTENT_COL_ICONS: Record<string, ReactNode> = {
  start: <ContentStartColIcon />,
  center: <ContentCenterColIcon />,
  end: <ContentEndColIcon />,
  stretch: <ContentStretchColIcon />,
  'space-between': <ContentSpaceBetweenColIcon />,
  'space-around': <ContentSpaceAroundColIcon />,
}
const CONTENT_ROW_ICONS: Record<string, ReactNode> = {
  start: <ContentStartRowIcon />,
  center: <ContentCenterRowIcon />,
  end: <ContentEndRowIcon />,
  stretch: <ContentStretchRowIcon />,
  'space-between': <ContentSpaceBetweenRowIcon />,
  'space-around': <ContentSpaceAroundRowIcon />,
}
const contentOptions = (vertical: boolean): ReadonlyArray<SegmentedFieldOption> => {
  // vertical → align-content (Rows); otherwise justify-content (Columns). The tooltip
  // names the property, like a classic panel ("Justify Content: Center").
  const propName = vertical ? 'Align Content' : 'Justify Content'
  const icons = vertical ? CONTENT_ROW_ICONS : CONTENT_COL_ICONS
  return GRID_CONTENT.map((v) => {
    const name = `${propName}: ${LABELS[v] ?? cap(v)}`
    const icon = icons[v] ?? (vertical ? CONTENT_ROW_ICONS['space-around'] : CONTENT_COL_ICONS['space-around'])
    return { value: v, label: icon, ariaLabel: name, tooltip: name, menuLabel: LABELS[v] ?? cap(v) }
  })
}

// ── grid-template track counting ──
function splitTracks(value: string): string[] {
  const parts: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of value.trim()) {
    if (ch === '(' || ch === '[') { depth += 1; cur += ch }
    else if (ch === ')' || ch === ']') { depth = Math.max(0, depth - 1); cur += ch }
    else if (/\s/.test(ch) && depth === 0) { if (cur) { parts.push(cur); cur = '' } }
    else cur += ch
  }
  if (cur) parts.push(cur)
  return parts
}
// Number of tracks a grid-template value defines — expands `repeat(n, …)`, ignores
// [line-name] tokens. 0 when unset / none.
function countTracks(value: string): number {
  const v = value.trim().toLowerCase()
  if (!v || v === 'none') return 0
  let count = 0
  for (const t of splitTracks(v)) {
    if (t.startsWith('[')) continue
    const rep = t.match(/^repeat\(\s*(\d+)\s*,(.*)\)$/i)
    if (rep) count += parseInt(rep[1], 10) * Math.max(1, splitTracks(rep[2]).filter((x) => !x.startsWith('[')).length)
    else count += 1
  }
  return count
}
// Default size for a newly-created track: a column fills its share but can shrink to
// nothing (so content can't blow the grid out), a row is content-sized.
const NEW_COLUMN = 'minmax(0, 1fr)'
const NEW_ROW = 'auto'

// The count stepper writes N UNIFORM tracks of the axis default in the editor's compact
// `repeat()` form — e.g. 2 columns → `repeat(2, minmax(0, 1fr))`. It's the "how many
// tracks" control, so it normalises ALL tracks, not just newly-added ones; per-track
// custom sizes are set/kept in the Configure-grid modal instead (its "+" preserves them).
const repeatTracks = (n: number, cell: string) => `repeat(${Math.max(1, n)}, ${cell})`

// grid-auto-flow is a direction (row | column) optionally packed `dense`.
function parseFlow(value: string): { dir: string; dense: boolean } {
  const v = value.toLowerCase()
  return { dir: v.includes('column') ? 'column' : 'row', dense: v.includes('dense') }
}
const buildFlow = (dir: string, dense: boolean) => (dense ? `${dir} dense` : dir)

const ChevUp = () => <ChevronUpIcon size={12} />
const ChevDown = () => <ChevronDownIcon size={12} />

// Whether a grid-template value is N equal tracks (representable by the count stepper):
// a single `repeat(n, <one track>)`, or N identical explicit tracks. Anything else (mixed
// sizes) is "custom" and belongs in the Configure-grid modal.
const isUniformTracks = (value: string) => {
  const t = splitTracks(value.trim()).filter((x) => !x.startsWith('['))
  if (t.length === 0) return false
  if (t.length === 1) {
    const rep = t[0].match(/^repeat\(\s*\d+\s*,(.*)\)$/i)
    if (rep) return splitTracks(rep[1]).filter((x) => !x.startsWith('[')).length === 1
  }
  return t.every((x) => x === t[0])
}

// A raw grid-template field (custom mode): commit the typed track list on blur/Enter.
function TemplateField({ value, busy, ariaLabel, onCommit }: { value: string; busy: boolean; ariaLabel: string; onCommit: (v: string) => void }) {
  const [text, setText] = useState(value)
  const focused = useRef(false)
  useStyleFieldDraft(focused, value, setText)
  return (
    <VariableConnect code ariaLabel={`Connect ${ariaLabel} to a variable`} disabled={busy} prop="grid-template-columns" onPick={(binding) => onCommit(binding)}>
      <input
        className="u-input embed-editor_size-input"
        value={text}
        spellCheck={false}
        disabled={busy}
        aria-label={ariaLabel}
        placeholder="1fr 1fr"
        onChange={(e) => setText(e.target.value)}
        onFocus={() => { focused.current = true }}
        onBlur={() => { focused.current = false; onCommit(text.trim()) }}
        onKeyDown={(e) => { if (e.key === 'Enter') commitInPlace(e.currentTarget) }}
      />
    </VariableConnect>
  )
}

// grid-auto-flow is a preset when every token is row / column / dense; anything else
// (a CSS-wide keyword, var(), …) is a custom value edited in the text field.
function isPresetFlow(value: string): boolean {
  const v = value.trim().toLowerCase()
  if (!v) return true
  return v.split(/\s+/).every((t) => t === 'row' || t === 'column' || t === 'dense')
}
function parseImportant(input: string): { value: string; important: boolean } {
  const m = input.match(/!\s*important\s*$/i)
  return m ? { value: input.slice(0, m.index).trim(), important: true } : { value: input.trim(), important: false }
}

// The grid Direction control: the row/column segments (with Horizontal/Vertical
// tooltips) + a dense toggle, plus a chevron menu with a "Custom" escape hatch that
// swaps the bar for a free-value grid-auto-flow field (mirrors the other button lists).
function GridDirectionControl({ value, busy, onSet, onCommitCustom }: {
  value: string
  busy: boolean
  onSet: (value: string) => void
  onCommitCustom: (value: string, important: boolean) => void
}) {
  const { dir, dense } = value ? parseFlow(value) : { dir: 'row', dense: false }
  const [forceCustom, setForceCustom] = useState(false)
  const customMode = forceCustom || (!!value.trim() && !isPresetFlow(value))
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const wantFocus = useRef(false)
  const [draft, setDraft] = useState(value)
  const focused = useRef(false)
  useStyleFieldDraft(focused, value, setDraft)

  useEffect(() => {
    if (!open) return
    // eslint-disable-next-line local/no-unvalidated-assertion
    const onDown = (e: MouseEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey) // widget-local: Escape closes the grid-flow menu.
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  // Focus the field after switching to Custom, once its `unset` write settles.
  useEffect(() => {
    if (customMode && wantFocus.current && !busy) {
      wantFocus.current = false
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [customMode, busy])

  const enterCustom = () => { setOpen(false); setForceCustom(true); wantFocus.current = true; onCommitCustom('unset', false) }
  const pickPreset = (d: string) => { setOpen(false); setForceCustom(false); onSet(buildFlow(d, dense)) }
  const commitCustom = () => { const p = parseImportant(draft); if (p.value) onCommitCustom(p.value, p.important) }

  return (
    <div ref={rootRef} className="embed-editor_grid-direction">
      {/* The segments (or custom field) + the dropdown arrow share one pill so the
          arrow belongs to the direction control; the dense toggle sits outside it. */}
      <div className={`embed-editor_grid-dir-bar ${customMode ? 'is-custom' : ''}`}>
        {customMode ? (
          <input
            ref={inputRef}
            className="u-segmented-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onFocus={() => { focused.current = true }}
            onBlur={() => { focused.current = false; commitCustom() }}
            onKeyDown={(e) => { if (e.key === 'Enter') commitInPlace(e.currentTarget) }}
            disabled={busy}
            spellCheck={false}
            placeholder="e.g. row dense"
            aria-label="Grid auto flow"
          />
        ) : (
          <SegmentedControl value={dir} options={GRID_FLOW} ariaLabel="Grid direction" disabled={busy} onChange={(d) => onSet(buildFlow(d, dense))} />
        )}
        <button type="button" className="u-segmented-arrow" aria-haspopup="menu" aria-expanded={open} aria-label="More direction options" disabled={busy} onClick={() => setOpen((v) => !v)}>
          <ChevDown />
        </button>
        {open ? (
          <div className="u-segmented-menu" role="menu">
            {customMode ? (
              <>
                <button type="button" role="menuitem" className="u-segmented-menu-item" onClick={() => pickPreset('row')}>Horizontal</button>
                <button type="button" role="menuitem" className="u-segmented-menu-item" onClick={() => pickPreset('column')}>Vertical</button>
              </>
            ) : (
              <button type="button" role="menuitem" className="u-segmented-menu-item" onClick={enterCustom}>Custom</button>
            )}
          </div>
        ) : null}
      </div>
      {!customMode ? (
        <Button active={dense} disabled={busy} aria-pressed={dense} title="Dense — backfill earlier gaps in the grid" onClick={() => onSet(buildFlow(dir, !dense))} icon={<DenseIcon />} />
      ) : null}
    </div>
  )
}

// A whole-number track-count field with ▲▼ steppers (the editor's Columns/Rows inputs).
function CountField({ value, busy, ariaLabel, onCommit }: { value: number; busy: boolean; ariaLabel: string; onCommit: (n: number) => void }) {
  const [text, setText] = useState(value > 0 ? String(value) : '')
  const focused = useRef(false)
  useStyleFieldDraft(focused, value > 0 ? String(value) : '', setText)
  const clampN = (n: number) => Math.min(500, Math.max(1, n))
  const commit = (t: string) => {
    const n = parseInt(t, 10)
    if (Number.isNaN(n)) { setText(value > 0 ? String(value) : ''); return }
    onCommit(clampN(n))
  }
  // Step from the DISPLAYED value and update it immediately: while the input is focused
  // (arrow-key stepping) the `value`→`text` sync is suppressed, so without this the field
  // would freeze on the old number even though the write went through. Basing the step on
  // `text` also keeps rapid presses correct while the native write round-trips.
  const step = (delta: number) => {
    const base = parseInt(text, 10)
    const next = clampN((Number.isNaN(base) ? (value || 0) : base) + delta)
    setText(String(next))
    onCommit(next)
  }
  return (
    <div className="embed-editor_grid-count">
      <input
        className="u-input embed-editor_size-input"
        value={text}
        inputMode="numeric"
        spellCheck={false}
        disabled={busy}
        aria-label={ariaLabel}
        placeholder="0"
        onChange={(e) => setText(e.target.value)}
        onFocus={() => { focused.current = true }}
        onBlur={() => { focused.current = false; commit(text) }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { commitInPlace(e.currentTarget); return }
          if (e.key === 'ArrowUp') { e.preventDefault(); step(1) }
          else if (e.key === 'ArrowDown') { e.preventDefault(); step(-1) }
        }}
      />
      <div className="embed-editor_grid-count-steppers">
        <button type="button" tabIndex={-1} disabled={busy} aria-label="Increase" onClick={() => step(1)}><ChevUp /></button>
        <button type="button" tabIndex={-1} disabled={busy} aria-label="Decrease" onClick={() => step(-1)}><ChevDown /></button>
      </div>
    </div>
  )
}

// The item-alignment preview box (the editor's grid Align widget): a 3×3 grid of click
// targets under a single item that lays out with the real justify-items (screen X) and
// align-items (screen Y). Clicking a target sets both to start/center/end; Stretch is
// picked from the axis dropdowns and shows the item filling that axis. Reuses the flex
// AlignControl's box CSS (dots + well) with a grid preview.
function GridAlignBox({ justifyItems, alignItems, busy, onSet }: {
  justifyItems: string
  alignItems: string
  busy: boolean
  onSet: (prop: string, value: string) => void
}) {
  // Grid's initial justify-items / align-items behave as stretch, so an unset control
  // shows a full-bleed item.
  const ji = justifyItems || 'stretch'
  const ai = alignItems || 'stretch'
  // A small fixed square (the control keeps it ~20px) so the surrounding dots stay visible;
  // a stretched axis drops to auto so the item fills that direction into a bar.
  const itemStyle: CSSProperties = {
    width: ji === 'stretch' ? 'auto' : '16px',
    height: ai === 'stretch' ? 'auto' : '16px',
  }
  const positions = ['start', 'center', 'end']
  return (
    <div className="embed-editor_align-box">
      <div className="embed-editor_align-dots">
        {positions.map((ry) => positions.map((cx) => (
          <button
            key={`${ry}-${cx}`}
            type="button"
            className="embed-editor_align-dot"
            disabled={busy}
            aria-label={`Align ${cap(cx)} ${cap(ry)}`}
            onClick={() => { onSet('justify-items', cx); onSet('align-items', ry) }}
          >
            <span />
          </button>
        )))}
      </div>
      <div className="embed-editor_grid-align-preview" style={{ justifyItems: ji, alignItems: ai }} aria-hidden="true">
        <span className="embed-editor_grid-align-item" style={itemStyle} />
      </div>
    </div>
  )
}

const AXIS_CUSTOM = '__custom__'

// The free-text field shown in Custom mode: commits on blur, clears the property when
// emptied (mirrors the flex align axis; no live channel here).
function GridAxisCustomInput({ value, busy, ariaLabel, autoFocus, onCommit, onClear }: {
  value: string
  busy: boolean
  ariaLabel: string
  autoFocus: boolean
  onCommit: (value: string) => void
  onClear: () => void
}) {
  const [draft, setDraft] = useState(value)
  const focused = useRef(false)
  useStyleFieldDraft(focused, value, setDraft)
  const commit = () => { const t = draft.trim(); if (t) onCommit(t); else onClear() }
  return (
    <input
      className="u-select-custom-input"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onFocus={() => { focused.current = true }}
      onBlur={() => { focused.current = false; commit() }}
      onKeyDown={(e) => { if (e.key === 'Enter') commitInPlace(e.currentTarget) }}
      disabled={busy}
      spellCheck={false}
      placeholder="unset"
      aria-label={ariaLabel}
      autoFocus={autoFocus}
    />
  )
}

// One grid align axis (X = justify-items, Y = align-items): the icon dropdown plus a
// trailing "Custom" option that seeds `unset` and swaps in a free-value field for any
// keyword the presets don't cover (matching the flex Align axes). The X / Y label owns
// clear / provenance for that axis's property, so the two reset independently.
function GridAlignAxis({ axis, prop, value, busy, read, onSet, onPreview, onClear, onProvenance, onSelectSelector }: {
  axis: 'X' | 'Y'
  prop: string
  value: string
  busy: boolean
  read: Read
  onSet: (value: string) => void
  /** Live-preview the hovered option; `null` restores the committed value. */
  onPreview: (value: string | null) => void
  onClear: () => void
  onProvenance: (prop: string, anchor: DOMRect) => void
  onSelectSelector: (selector: string, prop?: string) => void
}) {
  const [forceCustom, setForceCustom] = useState(false)
  const present = Boolean(value)
  const shown = gridKeyword(value)
  const known = GRID_ITEM_ALIGN.includes(shown)
  const customMode = forceCustom || (present && !known)
  // Unset → what the page computes for this element before falling back to grid's
  // own `stretch` default.
  const shownAlign = useHighlight('', present ? '' : prop, GRID_ITEM_ALIGN, 'stretch')
  const labels = axis === 'X' ? X_ALIGN_LABELS : Y_ALIGN_LABELS
  const icons = axis === 'X' ? X_ALIGN_ICONS : Y_ALIGN_ICONS
  // eslint-disable-next-line local/no-unvalidated-assertion
  const options: SelectOption<string>[] = GRID_ITEM_ALIGN.map((v) => ({ value: v, label: labels[v], icon: icons[v] as ReactNode }))
  options.push({ value: AXIS_CUSTOM, label: 'Custom' })
  const pick = (v: string) => {
    if (v === AXIS_CUSTOM) { setForceCustom(true); onSet('unset'); return }
    setForceCustom(false)
    onSet(v)
  }
  return (
    <div className="embed-editor_align-axis">
      <GroupLabel
        label={axis}
        props={[prop]}
        read={read}
        busy={busy}
        onClear={onClear}
        onProvenance={onProvenance}
        onSelectSelector={onSelectSelector}
      />
      {/* Grid's initial justify-items / align-items behave as stretch, so an unset axis
          shows Stretch (the editor's default). Clear via this axis's X / Y label. */}
      <Select
        value={customMode ? AXIS_CUSTOM : (known ? shown : shownAlign)}
        options={options}
        ariaLabel={`Align ${axis}`}
        disabled={busy}
        hideTriggerIcon
        onChange={pick}
        onPreview={(v) => onPreview(v === AXIS_CUSTOM ? null : v)}
        customInput={customMode ? (
          <GridAxisCustomInput
            value={value}
            busy={busy}
            ariaLabel={`Align ${axis}`}
            autoFocus={forceCustom}
            onCommit={(v) => onSet(v)}
            onClear={() => { setForceCustom(false); onClear() }}
          />
        ) : undefined}
      />
    </div>
  )
}

export default function GridControls({ read, busy, setProp, clearProp, liveSetProp, onProvenance, onSelectSelector }: {
  read: Read; busy: boolean; setProp: SetProp; clearProp: ClearProp; liveSetProp: LiveSetProp
  onProvenance: (prop: string, anchor: DOMRect) => void
  onSelectSelector: (selector: string, prop?: string) => void
}) {
  // The declaration this row shows: the picked selector's own, else the winner's.
  const shownDecl = (prop: string) => {
    const r = read(prop)
    if (!r) return undefined
    return r.source === 'selected' && r.selectedValue ? r.selectedValue : r.winner
  }
  const val = (prop: string) => shownDecl(prop)?.value.trim() ?? ''
  const isImportant = (prop: string) => shownDecl(prop)?.important ?? false

  const colsRaw = val('grid-template-columns')
  const rowsRaw = val('grid-template-rows')
  const cols = countTracks(colsRaw)
  const rows = countTracks(rowsRaw)
  const flow = val('grid-auto-flow')
  // The inline row shows raw grid-template fields (instead of count steppers) when a
  // track list isn't just N equal 1fr tracks — those can't be represented as a count.
  // The gear opens the full Grid settings modal for per-track sizing / reordering.
  const nonUniform = (!!colsRaw && !isUniformTracks(colsRaw)) || (!!rowsRaw && !isUniformTracks(rowsRaw))
  const customTracks = nonUniform
  const [settingsOpen, setSettingsOpen] = useState(false)
  const columnsShown = contentValue(val('justify-content'))
  const rowsShown = contentValue(val('align-content'))
  const columnsResolved = useHighlight(columnsShown.trim().toLowerCase(), 'justify-content', GRID_CONTENT, 'stretch')
  const rowsResolved = useHighlight(rowsShown.trim().toLowerCase(), 'align-content', GRID_CONTENT, 'stretch')

  const alignAxis = (axis: 'X' | 'Y', prop: string) => (
    <GridAlignAxis
      axis={axis}
      prop={prop}
      value={val(prop).toLowerCase()}
      busy={busy}
      read={read}
      onSet={(v) => setProp(prop, v, false)}
      onPreview={(v) => liveSetProp(prop, v, false)}
      onClear={() => clearProp(prop)}
      onProvenance={onProvenance}
      onSelectSelector={onSelectSelector}
    />
  )
  // Content distribution as a classic icon segmented control. `vertical` rotates
  // the glyphs for the Rows (align-content) axis; the row's label owns clear/provenance.
  const contentRow = (label: string, prop: string, vertical: boolean, resolvedValue: string) => (
    <div className="embed-editor_size-row">
      <GroupLabel label={label} props={[prop]} read={read} busy={busy} onClear={() => clearProp(prop)} onProvenance={onProvenance} onSelectSelector={onSelectSelector} />
      <SegmentedControl
        variant="field"
        options={contentOptions(vertical)}
        value={contentValue(val(prop))}
        resolvedValue={resolvedValue}
        important={isImportant(prop)}
        prop={prop}
        fallback="stretch"
        busy={busy}
        ariaLabel={label}
        onCommit={(v, imp) => setProp(prop, v, imp)}
        onClear={() => clearProp(prop)}
      />
    </div>
  )

  return (
    <>
      <div className="embed-editor_size-row embed-editor_bg-row-top">
        <GroupLabel label="Grid" props={['grid-template-columns', 'grid-template-rows']} read={read} busy={busy} onClear={() => clearProp(['grid-template-columns', 'grid-template-rows'])} onProvenance={onProvenance} onSelectSelector={onSelectSelector} />
        <div className="embed-editor_grid-tracks">
          <div className="embed-editor_gap-cell">
            {/* Always the track COUNT — changing it adds/removes tracks while keeping the
                earlier tracks' sizes. Per-track values live behind the configure gear. */}
            <CountField value={cols} busy={busy} ariaLabel="Grid columns" onCommit={(n) => setProp('grid-template-columns', repeatTracks(n, NEW_COLUMN), false)} />
            <GroupLabel label="Columns" props={['grid-template-columns']} read={read} busy={busy} onClear={() => clearProp('grid-template-columns')} onProvenance={onProvenance} onSelectSelector={onSelectSelector} />
          </div>
          <div className="embed-editor_gap-cell">
            <CountField value={rows} busy={busy} ariaLabel="Grid rows" onCommit={(n) => setProp('grid-template-rows', repeatTracks(n, NEW_ROW), false)} />
            <GroupLabel label="Rows" props={['grid-template-rows']} read={read} busy={busy} onClear={() => clearProp('grid-template-rows')} onProvenance={onProvenance} onSelectSelector={onSelectSelector} />
          </div>
          <Tooltip content="Configure grid" side="top" align="center">
            <Button className="embed-editor_grid-gear" active={customTracks}
              disabled={busy}
              aria-label="Configure grid"
              onClick={() => setSettingsOpen(true)} icon={<CustomizeIcon />} />
          </Tooltip>
        </div>
      </div>

      <div className="embed-editor_size-row">
        <GroupLabel label="Direction" props={['grid-auto-flow']} read={read} busy={busy} onClear={() => clearProp('grid-auto-flow')} onProvenance={onProvenance} onSelectSelector={onSelectSelector} />
        <GridDirectionControl
          value={flow}
          busy={busy}
          onSet={(v) => setProp('grid-auto-flow', v, false)}
          onCommitCustom={(v, important) => setProp('grid-auto-flow', v, important)}
        />
      </div>

      <div className="embed-editor_size-row embed-editor_bg-row-top embed-editor_align-row">
        {/* Inert caption — the X / Y labels below own clear / provenance per axis. */}
        <FieldLabel className="embed-editor_size-label" active={false} disabled={busy} onReset={() => {}} tooltip={<PropertyLabelTip props={['justify-items', 'align-items']} />} responsiveProps={['justify-items', 'align-items']}>Align</FieldLabel>
        <div className="embed-editor_align">
          <GridAlignBox justifyItems={gridKeyword(val('justify-items').toLowerCase())} alignItems={gridKeyword(val('align-items').toLowerCase())} busy={busy} onSet={(p, v) => setProp(p, v, false)} />
          <div className="embed-editor_align-axes">
            {alignAxis('X', 'justify-items')}
            {alignAxis('Y', 'align-items')}
          </div>
        </div>
      </div>

      {contentRow('Columns', 'justify-content', false, columnsResolved)}
      {contentRow('Rows', 'align-content', true, rowsResolved)}

      {settingsOpen ? (
        <GridSettings read={read} busy={busy} setProp={setProp} clearProp={clearProp} onProvenance={onProvenance} onSelectSelector={onSelectSelector} onClose={() => setSettingsOpen(false)} />
      ) : null}
    </>
  )
}
