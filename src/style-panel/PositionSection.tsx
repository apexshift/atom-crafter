import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import Select from './components/Select'
import FieldLabel from './components/FieldLabel'
import { CloseIcon, ChevronDownIcon, RelativeIcon, AbsoluteIcon, FixedIcon, StickyIcon, FloatLeftIcon, FloatRightIcon, ClearLeftIcon, ClearRightIcon, ClearBothIcon } from '../icons/index.ts'
import { PropTip, ProvenanceLabel } from './components/PropTip'
import { useHighlight } from './lib/computed-style'
import useScrub from './components/useScrub'
import ProvenanceList from './ProvenanceList'
import VariableConnect from './VariableConnect'
import { SpacingFill, useSpacingBox } from './SpacingBox'
import { handleArrowStep } from './lib/number-step'
import type { ResolvedProp } from './lib/resolved'
import SegmentPill from './components/SegmentPill'
import { commitInPlace } from './lib/commit-in-place'

// The Position section: a position-type dropdown (with a Custom escape hatch), an
// inset box (top/right/bottom/left, like the spacing box), a z-index field, and
// Float + Clear segmented controls (each with a chevron menu → Custom). All controls
// read the resolved model and write the picked selector, live as you type.

type SetProp = (prop: string, value: string, important: boolean) => void
type ClearProp = (prop: string | string[]) => void
type LiveSetProp = (prop: string, value: string | null, important: boolean) => void
type Read = (prop: string) => ResolvedProp | undefined

type Props = {
  read: Read
  busy: boolean
  setProp: SetProp
  clearProp: ClearProp
  liveSetProp: LiveSetProp
  onProvenance: (prop: string, anchor: DOMRect) => void
  onSelectSelector: (selector: string, prop?: string) => void
}


// ─────────────────────────── Helpers ───────────────────────────

function parseImportant(input: string): { value: string; important: boolean } {
  const match = input.match(/!\s*important\s*$/i)
  if (match) return { value: input.slice(0, match.index).trim(), important: true }
  return { value: input.trim(), important: false }
}
const joinImportant = (value: string, important: boolean) => (important ? `${value} !important` : value)

type Display = { present: boolean; value: string; important: boolean }
function displayOf(resolved: ResolvedProp | undefined): Display {
  if (!resolved) return { present: false, value: '', important: false }
  const source = resolved.source === 'selected' && resolved.selectedValue ? resolved.selectedValue : resolved.winner
  return { present: true, value: source.value, important: source.important }
}
const effVal = (read: Read, prop: string) => displayOf(read(prop)).value.trim().toLowerCase()

// ─────────────────────────── Live text field ───────────────────────────

// A plain inline input that live-updates as you type/step and commits (or clears) on
// blur — shared by the inset sides and z-index.
function LiveField({ prop, placeholder, ariaLabel, read, busy, setProp, clearProp, liveSetProp }: {
  prop: string
  placeholder: string
  ariaLabel: string
} & Props) {
  const d = displayOf(read(prop))
  const external = d.present ? joinImportant(d.value, d.important) : ''
  const [draft, setDraft] = useState(external)
  const focused = useRef(false)
  const timer = useRef<number | null>(null)
  useEffect(() => { if (!focused.current) setDraft(external) }, [external])
  const cancel = () => { if (timer.current != null) { window.clearTimeout(timer.current); timer.current = null } }
  useEffect(() => cancel, [])
  // Undelayed live write for the scrub, which throttles its own — see useScrub.
  const liveNow = (text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return
    const parsed = parseImportant(trimmed)
    liveSetProp(prop, parsed.value, parsed.important)
  }
  const live = (text: string) => {
    cancel()
    timer.current = window.setTimeout(() => { timer.current = null; liveNow(text) }, 100)
  }
  const commit = (text = draft) => {
    const trimmed = text.trim()
    if (!trimmed) { clearProp(prop); return }
    const parsed = parseImportant(trimmed)
    setProp(prop, parsed.value, parsed.important)
  }
  const scrub = useScrub({
    value: draft,
    disabled: busy,
    onPreview: setDraft,
    onInput: liveNow,
    onCommit: (text) => { setDraft(text); commit(text) },
  })
  return (
    <VariableConnect code ariaLabel={`Connect ${ariaLabel} to a variable`} disabled={busy} prop={prop} onPick={(binding) => setProp(prop, binding, false)}>
    <input
      {...scrub.input}
      className="u-input embed-editor_position-input"
      value={draft}
      placeholder={placeholder}
      spellCheck={false}
      disabled={busy}
      onChange={(event) => { setDraft(event.target.value); live(event.target.value) }}
      onFocus={() => { focused.current = true }}
      onBlur={() => { focused.current = false; cancel(); commit() }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') { commitInPlace(event.currentTarget); return }
        const stepped = handleArrowStep(event)
        if (!stepped) return
        event.preventDefault()
        const el = event.currentTarget
        el.value = stepped.text
        el.setSelectionRange(stepped.caret, stepped.caret)
        setDraft(stepped.text)
        live(stepped.text)
      }}
      aria-label={ariaLabel}
    />
    </VariableConnect>
  )
}

// ─────────────────────────── Position dropdown ───────────────────────────

const POSITION_PRESETS: ReadonlyArray<{ value: string; label: string; icon: ReactNode }> = [
  { value: 'static', label: 'Static', icon: <CloseIcon /> },
  { value: 'relative', label: 'Relative', icon: <RelativeIcon /> },
  { value: 'absolute', label: 'Absolute', icon: <AbsoluteIcon /> },
  { value: 'fixed', label: 'Fixed', icon: <FixedIcon /> },
  { value: 'sticky', label: 'Sticky', icon: <StickyIcon /> },
]
const POSITION_PRESET_VALUES = new Set(POSITION_PRESETS.map((p) => p.value))
const CUSTOM = '__custom__'

// The editable field shown inside the position dropdown's trigger in custom mode.
function PositionCustomField({ read, busy, setProp }: { read: Read; busy: boolean; setProp: SetProp }) {
  const d = displayOf(read('position'))
  const external = d.present ? joinImportant(d.value, d.important) : ''
  const [draft, setDraft] = useState(external)
  const focused = useRef(false)
  useEffect(() => { if (!focused.current) setDraft(external) }, [external])
  const commit = () => {
    const parsed = parseImportant(draft)
    if (parsed.value && (parsed.value !== d.value.trim() || parsed.important !== d.important)) setProp('position', parsed.value, parsed.important)
  }
  return (
    <VariableConnect ariaLabel="Connect Position to a variable" disabled={busy} prop="position" onPick={(binding) => setProp('position', binding, false)}>
    <input
      className="embed-editor_value-input embed-editor_display-input"
      value={draft}
      placeholder="custom value"
      spellCheck={false}
      disabled={busy}
      onChange={(event) => setDraft(event.target.value)}
      onFocus={() => { focused.current = true }}
      onBlur={() => { focused.current = false; commit() }}
      onKeyDown={(event) => { if (event.key === 'Enter') commitInPlace(event.currentTarget) }}
      aria-label="Position value"
    />
    </VariableConnect>
  )
}

function PositionControl({ read, busy, setProp, liveSetProp }: { read: Read; busy: boolean; setProp: SetProp; liveSetProp: LiveSetProp }) {
  const current = effVal(read, 'position')
  const isPreset = POSITION_PRESET_VALUES.has(current)
  // Unset → what the page computes (a `*` rule the panel can't see, a UA default),
  // then `static`.
  const shownPosition = useHighlight(current, 'position', POSITION_PRESETS.map((p) => p.value), 'static')
  // Custom whenever position is a free value (var()/unset/…) or !important, or the user
  // explicitly entered custom (kept until a preset is picked).
  const [forceCustom, setForceCustom] = useState(false)
  // …or until the property goes away. Picking Custom seeds `unset`, so custom mode
  // survives on that value; clearing it from the row label leaves nothing for the
  // free-value field to be about, and it read as "custom value" over an empty field.
  useEffect(() => { if (!current) setForceCustom(false) }, [current])
  const custom = forceCustom || (!!current && !isPreset) || displayOf(read('position')).important
  return (
    <Select
      className="embed-editor_position-select"
      value={custom ? CUSTOM : shownPosition}
      options={[
        ...POSITION_PRESETS.map((p) => ({ value: p.value, label: p.label, icon: p.icon })),
        { value: CUSTOM, label: 'Custom' },
      ]}
      customInput={custom ? <PositionCustomField read={read} busy={busy} setProp={setProp} /> : undefined}
      disabled={busy}
      onChange={(next) => {
        if (next === CUSTOM) { setForceCustom(true); setProp('position', 'unset', false) }
        else { setForceCustom(false); setProp('position', next, false) }
      }}
      onPreview={(next) => liveSetProp('position', next === CUSTOM ? null : next, false)}
      ariaLabel="Position"
    />
  )
}

// ─────────────────────────── Inset box (top/right/bottom/left) ───────────────────────────

// ─────────────────────────── Inset presets ───────────────────────────
//
// Pinning a positioned element to a corner, an edge, or the whole box is four
// declarations to write by hand and one to pick from here. Without them the
// inset box is the only way in, and it asks for each side separately — so
// "fill the parent" means typing 0 four times, and "stick to the bottom right"
// means knowing that the OTHER two sides have to be cleared or the element
// stretches instead of moving.
//
// Each preset is exactly that pair of facts: the sides it sets to 0, and the
// sides it clears. Everything else about the element is left alone.

const INSET_SIDES = ['top', 'right', 'bottom', 'left'] as const
type InsetSide = (typeof INSET_SIDES)[number]

// A hint of the element's box, and the part of it being pinned.
function InsetIcon({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="3" y="3" width="10" height="10" rx="1.5" stroke="currentColor" opacity="0.4" />
      <rect x={x} y={y} width={w} height={h} rx="0.75" fill="currentColor" />
    </svg>
  )
}

const INSET_PRESETS: ReadonlyArray<{ value: string; label: string; sides: readonly InsetSide[]; icon: ReactNode }> = [
  { value: 'top-left', label: 'Top left', sides: ['top', 'left'], icon: <InsetIcon x={3.5} y={3.5} w={4} h={4} /> },
  { value: 'top-right', label: 'Top right', sides: ['top', 'right'], icon: <InsetIcon x={8.5} y={3.5} w={4} h={4} /> },
  { value: 'bottom-left', label: 'Bottom left', sides: ['bottom', 'left'], icon: <InsetIcon x={3.5} y={8.5} w={4} h={4} /> },
  { value: 'bottom-right', label: 'Bottom right', sides: ['bottom', 'right'], icon: <InsetIcon x={8.5} y={8.5} w={4} h={4} /> },
  { value: 'left', label: 'Left edge', sides: ['top', 'bottom', 'left'], icon: <InsetIcon x={3.5} y={3.5} w={3} h={9} /> },
  { value: 'right', label: 'Right edge', sides: ['top', 'bottom', 'right'], icon: <InsetIcon x={9.5} y={3.5} w={3} h={9} /> },
  { value: 'bottom', label: 'Bottom edge', sides: ['left', 'right', 'bottom'], icon: <InsetIcon x={3.5} y={9.5} w={9} h={3} /> },
  { value: 'top', label: 'Top edge', sides: ['left', 'right', 'top'], icon: <InsetIcon x={3.5} y={3.5} w={9} h={3} /> },
  { value: 'full', label: 'Fill', sides: ['top', 'right', 'bottom', 'left'], icon: <InsetIcon x={3.5} y={3.5} w={9} h={9} /> },
]

function InsetPresets({ read, busy, setProp, clearProp }: Props) {
  // Which sides are pinned right now — by whether they are SET at all, not by
  // whether they are still 0. Nudging a corner to `12px` has not stopped it
  // being pinned to that corner, and the row should go on saying so.
  const pinned = INSET_SIDES.filter((side) => {
    const v = (effVal(read, side) || '').trim().toLowerCase()
    return v !== '' && v !== 'auto'
  })
  const current =
    INSET_PRESETS.find(
      (p) => p.sides.length === pinned.length && p.sides.every((side) => pinned.includes(side))
    )?.value ?? ''

  const apply = (preset: (typeof INSET_PRESETS)[number]) => {
    // Clear the others FIRST: an element that has `left` set and then gains
    // `right` stretches between them rather than moving, so a preset that only
    // added sides would give a different result from the one its icon shows.
    const others = INSET_SIDES.filter((side) => !preset.sides.includes(side))
    if (others.length) clearProp(others as unknown as string[])
    preset.sides.forEach((side) => setProp(side, '0', false))
  }

  return (
    <div className="embed-editor_inset-presets" role="radiogroup" aria-label="Pin to">
      {INSET_PRESETS.map((preset) => (
        <button
          key={preset.value}
          type="button"
          role="radio"
          aria-checked={current === preset.value}
          className={`embed-editor_inset-preset ${current === preset.value ? 'is-selected' : ''}`}
          disabled={busy}
          title={preset.label}
          aria-label={preset.label}
          onClick={() => apply(preset)}
        >
          {preset.icon}
        </button>
      ))}
    </div>
  )
}

// The inset box: Webflow's position frame (a single band, no nesting) driven by the
// shared SpacingBox — draggable side handles, click-to-edit labels, and a popover
// editor, exactly like the margin/padding box. Each side maps to the plain
// top/right/bottom/left property; unset reads "Auto".
function InsetBox(props: Props) {
  const { label, fillHandlers, editor } = useSpacingBox(props, { emptyLabel: 'Auto' })
  return (
    <div className="embed-editor_spacing">
      <div className="embed-editor_position-inset">
        <SpacingFill
          frame="position"
          propFor={(side) => side}
          read={props.read}
          busy={props.busy}
          setProp={props.setProp}
          liveSetProp={props.liveSetProp}
          {...fillHandlers}
        />
        {label('top', 'top')}
        {label('right', 'right')}
        {label('bottom', 'bottom')}
        {label('left', 'left')}
        <div className="embed-editor_spacing-content" />
      </div>
      {editor}
    </div>
  )
}

// ─────────────────────────── Float / Clear segmented controls ───────────────────────────

function MenuItem({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <button type="button" role="menuitemradio" aria-checked={selected} className={`embed-editor_display-menu-item ${selected ? 'is-selected' : ''}`} onClick={onClick}>
      {label}
    </button>
  )
}

type Seg = { value: string; icon: ReactNode; label: string }

// An icon segmented bar (Float / Clear) + a chevron menu whose only item enters a
// Custom free-value mode (var()/unset), and offers the presets to switch back —
// mirroring the Overflow / Display controls.
function SegmentedIconControl({ prop, ariaLabel, segments, current, busy, setProp, liveSetProp, clearProp }: {
  prop: string
  ariaLabel: string
  segments: readonly Seg[]
  current: string
} & Props & { read?: Read }) {
  const supported = new Set(segments.map((s) => s.value))
  const customMode = !supported.has(current)
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const wantFocus = useRef(false)
  const [draft, setDraft] = useState('')
  const focused = useRef(false)

  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => { if (!rootRef.current?.contains(event.target as Node)) setOpen(false) }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey) // widget-local: Escape closes the segmented control's Custom menu.
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])
  useEffect(() => { if (customMode && !focused.current) setDraft(current) }, [customMode, current])
  useEffect(() => {
    if (customMode && wantFocus.current && !busy) { wantFocus.current = false; inputRef.current?.focus(); inputRef.current?.select() }
  }, [customMode, busy])

  const pick = (next: string) => { setOpen(false); if (next !== current) setProp(prop, next, false) }
  const enterCustom = () => { setOpen(false); wantFocus.current = true; setProp(prop, 'unset', false) }
  const commitCustom = () => {
    const trimmed = draft.trim()
    if (!trimmed) { clearProp(prop); return }
    const parsed = parseImportant(trimmed)
    setProp(prop, parsed.value, parsed.important)
  }

  return (
    <div ref={rootRef} className={`embed-editor_display ${customMode ? 'is-custom' : ''}`} role="group" aria-label={ariaLabel}>
      <SegmentPill />
      {customMode ? (
        <VariableConnect code ariaLabel={`Connect ${ariaLabel} to a variable`} disabled={busy} prop={prop} onPick={(binding) => setProp(prop, binding, false)}>
        <input
          ref={inputRef}
          className="embed-editor_value-input embed-editor_display-input"
          value={draft}
          placeholder="custom value"
          spellCheck={false}
          disabled={busy}
          onChange={(event) => { setDraft(event.target.value); const t = event.target.value.trim(); if (t) { const p = parseImportant(t); liveSetProp(prop, p.value, p.important) } }}
          onFocus={() => { focused.current = true }}
          onBlur={() => { focused.current = false; commitCustom() }}
          onKeyDown={(event) => { if (event.key === 'Enter') commitInPlace(event.currentTarget) }}
          aria-label={`${ariaLabel} value`}
        />
        </VariableConnect>
      ) : (
        segments.map((seg) => (
          <button
            key={seg.value}
            type="button"
            role="radio"
            aria-checked={current === seg.value}
            className={`embed-editor_display-seg ${current === seg.value ? 'is-selected' : ''}`}
            disabled={busy}
            title={seg.label}
            aria-label={seg.label}
            onClick={() => pick(seg.value)}
          >
            {seg.icon}
          </button>
        ))
      )}
      <button
        type="button"
        className="embed-editor_display-arrow"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More ${ariaLabel} options`}
        disabled={busy}
        onClick={() => setOpen((value) => !value)}
      >
        <ChevronDownIcon />
      </button>
      {open ? (
        <div className="embed-editor_display-menu" role="menu">
          {customMode
            ? segments.map((seg) => <MenuItem key={seg.value} label={seg.label} selected={current === seg.value} onClick={() => pick(seg.value)} />)
            : <MenuItem label="Custom" selected={false} onClick={enterCustom} />}
        </div>
      ) : null}
    </div>
  )
}

const FLOAT_SEGS: readonly Seg[] = [
  { value: 'none', icon: <CloseIcon />, label: 'None' },
  { value: 'left', icon: <FloatLeftIcon />, label: 'Float left' },
  { value: 'right', icon: <FloatRightIcon />, label: 'Float right' },
]
const CLEAR_SEGS: readonly Seg[] = [
  { value: 'none', icon: <CloseIcon />, label: 'None' },
  { value: 'left', icon: <ClearLeftIcon />, label: 'Clear left' },
  { value: 'right', icon: <ClearRightIcon />, label: 'Clear right' },
  { value: 'both', icon: <ClearBothIcon />, label: 'Clear both' },
]

// ─────────────────────────── Section ───────────────────────────

// A row's label, driven by the resolved model like the Size/Layout labels: blue +
// clearable when the picked selector sets the prop, orange when another selector does,
// dim when unset. Reuses the shared size-label styling.
function RowLabel({ label, prop, read, busy, clearProp, onProvenance, onSelectSelector }: {
  label: string
  prop: string
  read: Read
  busy: boolean
  clearProp: ClearProp
  onProvenance: (prop: string, anchor: DOMRect) => void
  onSelectSelector: (selector: string, prop?: string) => void
}) {
  const resolved = read(prop)
  const isSelected = resolved?.source === 'selected'
  const contributors = resolved?.contributors ?? []
  // Set by ANOTHER selector → orange, click opens the provenance popover.
  if (resolved && !isSelected) {
    return (
      <ProvenanceLabel label={label} props={[prop]} busy={busy} onProvenance={onProvenance} />
    )
  }
  // Blue (picked selector sets it) or dim (unset). The clear menu also lists every
  // selector that sets this property and which one wins — click a row to jump to it.
  return (
    <FieldLabel
      className="embed-editor_size-label"
      active={!!isSelected}
      disabled={busy}
      onReset={() => clearProp(prop)}
      resetLabel="Clear"
      tooltip={<PropTip props={[prop]} />}
      menuNote={contributors.length ? (close) => <ProvenanceList contributors={contributors} prop={prop} onSelect={(sel, p) => { onSelectSelector(sel, p); close() }} /> : undefined}
    >
      {label}
    </FieldLabel>
  )
}

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="embed-editor_position-row">
      {label}
      {children}
    </div>
  )
}

export default function PositionSection(props: Props) {
  const { read } = props

  const rowLabel = (label: string, prop: string) => (
    <RowLabel label={label} prop={prop} read={read} busy={props.busy} clearProp={props.clearProp} onProvenance={props.onProvenance} onSelectSelector={props.onSelectSelector} />
  )

  return (
    <div className="embed-editor_position">
      <Row label={rowLabel('Position', 'position')}><PositionControl read={read} busy={props.busy} setProp={props.setProp} liveSetProp={props.liveSetProp} /></Row>

      {/* Always there, whatever `position` says — the same reasoning as the
          inset box below it, which has never hidden either. A row that comes
          and goes as the dropdown changes is a row you have to find again, and
          picking a pin is a perfectly good way to say what you were going to
          set the position to anyway. */}
      <InsetPresets {...props} />

      <InsetBox {...props} />

      {/* Always shown, like the presets and the inset box above it. It used to
          appear only once the element was positioned, which meant the field
          moved in and out of the panel as the dropdown changed — and reading
          "Auto" from a field that is there is clearer than inferring it from a
          field that isn't. */}
      <Row label={rowLabel('z-index', 'z-index')}><LiveField prop="z-index" placeholder="Auto" ariaLabel="z-index" {...props} /></Row>

      <Row label={rowLabel('Float', 'float')}>
        <SegmentedIconControl prop="float" ariaLabel="Float" segments={FLOAT_SEGS} current={effVal(read, 'float') || 'none'} {...props} />
      </Row>
      <Row label={rowLabel('Clear', 'clear')}>
        <SegmentedIconControl prop="clear" ariaLabel="Clear" segments={CLEAR_SEGS} current={effVal(read, 'clear') || 'none'} {...props} />
      </Row>
    </div>
  )
}
