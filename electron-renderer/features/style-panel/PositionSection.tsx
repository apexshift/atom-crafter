import { useRef, useState } from 'react'
import { delay, useExternalSync, type Cancel } from '../../framework'
import type { ReactNode } from 'react'
import { useStylePanelContext } from './StylePanelContext'
import { StyleSectionRegistry } from './StyleSectionRegistry'
import Select from '../../primitives/ui/Select'
import FieldLabel from './components/FieldLabel'
import { CloseIcon, ChevronDownIcon, RelativeIcon, AbsoluteIcon, FixedIcon, StickyIcon, FloatLeftIcon, FloatRightIcon, ClearLeftIcon, ClearRightIcon, ClearBothIcon, InsetTopLeftIcon, InsetTopRightIcon, InsetBottomLeftIcon, InsetBottomRightIcon, InsetLeftIcon, InsetRightIcon, InsetBottomIcon, InsetTopIcon, InsetFullIcon } from '../../primitives/icons/index.ts'
import { PropertyLabelTip, ProvenanceLabel } from './components/PropertyLabelTip'
import { useHighlight } from './lib/computed-style'
import useScrub from './components/useScrub'
import ProvenanceList from './ProvenanceList'
import VariableConnect from './VariableConnect'
import { consumeChooserHold, useStyleFieldDraft } from './useStyleFieldDraft'
import { SpacingFill, useSpacingBox } from './SpacingBox'
import { handleArrowStep } from './lib/number-step'
import type { ResolvedProp } from './lib/resolved'
import SegmentedControl, { type SegmentedFieldOption } from '../../primitives/ui/SegmentedControl'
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
  const timer = useRef<Cancel | null>(null)
  useStyleFieldDraft(focused, external, setDraft)
  const cancel = () => { if (timer.current != null) { timer.current(); timer.current = null } }
  useExternalSync(() => cancel, [])
  // Undelayed live write for the scrub, which throttles its own — see useScrub.
  const liveNow = (text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return
    const parsed = parseImportant(trimmed)
    liveSetProp(prop, parsed.value, parsed.important)
  }
  const live = (text: string) => {
    cancel()
    timer.current = delay(() => { timer.current = null; liveNow(text) }, 100)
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
      onBlur={(event) => {
        focused.current = false
        cancel()
        if (consumeChooserHold(event.currentTarget)) { setDraft(external); return }
        commit()
      }}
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
  useStyleFieldDraft(focused, external, setDraft)
  const commit = () => {
    const parsed = parseImportant(draft)
    if (parsed.value && (parsed.value !== d.value.trim() || parsed.important !== d.important)) setProp('position', parsed.value, parsed.important)
  }
  return (
    <VariableConnect ariaLabel="Connect Position to a variable" disabled={busy} prop="position" onPick={(binding) => setProp('position', binding, false)}>
    <input
      className="u-select-custom-input"
      value={draft}
      placeholder="custom value"
      spellCheck={false}
      disabled={busy}
      onChange={(event) => setDraft(event.target.value)}
      onFocus={() => { focused.current = true }}
      onBlur={(event) => {
        focused.current = false
        if (consumeChooserHold(event.currentTarget)) { setDraft(external); return }
        commit()
      }}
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
  const [seenPosition, setSeenPosition] = useState(current)
  if (seenPosition !== current) {
    setSeenPosition(current)
    if (!current) setForceCustom(false)
  }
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

const INSET_PRESETS: ReadonlyArray<{ value: string; label: string; sides: readonly InsetSide[]; icon: ReactNode }> = [
  { value: 'top-left', label: 'Top left', sides: ['top', 'left'], icon: <InsetTopLeftIcon /> },
  { value: 'top-right', label: 'Top right', sides: ['top', 'right'], icon: <InsetTopRightIcon /> },
  { value: 'bottom-left', label: 'Bottom left', sides: ['bottom', 'left'], icon: <InsetBottomLeftIcon /> },
  { value: 'bottom-right', label: 'Bottom right', sides: ['bottom', 'right'], icon: <InsetBottomRightIcon /> },
  { value: 'left', label: 'Left edge', sides: ['top', 'bottom', 'left'], icon: <InsetLeftIcon /> },
  { value: 'right', label: 'Right edge', sides: ['top', 'bottom', 'right'], icon: <InsetRightIcon /> },
  { value: 'bottom', label: 'Bottom edge', sides: ['left', 'right', 'bottom'], icon: <InsetBottomIcon /> },
  { value: 'top', label: 'Top edge', sides: ['left', 'right', 'top'], icon: <InsetTopIcon /> },
  { value: 'full', label: 'Fill', sides: ['top', 'right', 'bottom', 'left'], icon: <InsetFullIcon /> },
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
    // eslint-disable-next-line local/no-unvalidated-assertion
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

// The inset box: the editor's position frame (a single band, no nesting) driven by the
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

const FLOAT_OPTIONS: ReadonlyArray<SegmentedFieldOption> = [
  { value: 'none',  label: <CloseIcon />,      ariaLabel: 'None',        menuLabel: 'None'        },
  { value: 'left',  label: <FloatLeftIcon />,   ariaLabel: 'Float left',  menuLabel: 'Float left'  },
  { value: 'right', label: <FloatRightIcon />,  ariaLabel: 'Float right', menuLabel: 'Float right' },
]
const CLEAR_OPTIONS: ReadonlyArray<SegmentedFieldOption> = [
  { value: 'none',  label: <CloseIcon />,      ariaLabel: 'None',        menuLabel: 'None'        },
  { value: 'left',  label: <ClearLeftIcon />,   ariaLabel: 'Clear left',  menuLabel: 'Clear left'  },
  { value: 'right', label: <ClearRightIcon />,  ariaLabel: 'Clear right', menuLabel: 'Clear right' },
  { value: 'both',  label: <ClearBothIcon />,   ariaLabel: 'Clear both',  menuLabel: 'Clear both'  },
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
      <ProvenanceLabel label={label} props={[prop]} busy={busy} onProvenance={onProvenance} contributors={contributors} />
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
      tooltip={<PropertyLabelTip props={[prop]} />}
      responsiveProps={[prop]}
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

export default function PositionSection() {
  const props: Props = useStylePanelContext()
  const { read } = props
  const floatValue = displayOf(read('float')).value
  const clearValue = displayOf(read('clear')).value
  const floatResolved = useHighlight(floatValue.trim().toLowerCase(), 'float', FLOAT_OPTIONS.map((option) => option.value), 'none')
  const clearResolved = useHighlight(clearValue.trim().toLowerCase(), 'clear', CLEAR_OPTIONS.map((option) => option.value), 'none')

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
        <SegmentedControl
          variant="field"
          options={FLOAT_OPTIONS}
          value={floatValue}
          resolvedValue={floatResolved}
          important={displayOf(read('float')).important}
          prop="float"
          fallback="none"
          busy={props.busy}
          ariaLabel="Float"
          onCommit={(value, important) => props.setProp('float', value, important)}
        />
      </Row>
      <Row label={rowLabel('Clear', 'clear')}>
        <SegmentedControl
          variant="field"
          options={CLEAR_OPTIONS}
          value={clearValue}
          resolvedValue={clearResolved}
          important={displayOf(read('clear')).important}
          prop="clear"
          fallback="none"
          busy={props.busy}
          ariaLabel="Clear"
          onCommit={(value, important) => props.setProp('clear', value, important)}
        />
      </Row>
    </div>
  )
}

StyleSectionRegistry.register({
  id: 'position',
  priority: 20,
  component: PositionSection,
  visibleFor: () => true,
})
