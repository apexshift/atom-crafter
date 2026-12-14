import Button from '../../primitives/ui/Button.tsx'
import { useRef, useState } from 'react'
import { delay, useDomListener, useExternalSync, type Cancel } from '../../framework'
import { useStylePanelContext } from './StylePanelContext'
import { StyleSectionRegistry } from './StyleSectionRegistry'
import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'
import { ChevronDownIcon, HideIcon, ShowIcon, CropIcon, ScrollIcon, BorderBoxIcon, ContentBoxIcon, MoreIcon } from '../../primitives/icons/index.ts'
import FieldLabel from './components/FieldLabel'
import { PropertyLabelTip, ProvenanceLabel } from './components/PropertyLabelTip'
import SegmentedControl, { type SegmentedFieldOption } from '../../primitives/ui/SegmentedControl'
import { useHighlight } from './lib/computed-style'
import Select, { type SelectOption } from '../../primitives/ui/Select'
import useScrub, { type ScrubHandlers } from './components/useScrub'
import { consumeChooserHold, useStyleFieldDraft } from './useStyleFieldDraft'
import { handleArrowStep } from './lib/number-step'
import ProvenanceList from './ProvenanceList'
import VariableConnect from './VariableConnect'
import type { Contributor, ResolvedProp } from './lib/resolved'
import { splitTopLevelSpaces } from './lib/background'
import { commitInPlace } from './lib/commit-in-place'
import Tooltip from '../../primitives/ui/Tooltip'
import { overrideOf, type Override } from './lib/overridden-by'
import { OverrideNote } from './OverrideNote'

// The Size section of the style panel. Every control is always rendered (classic panels
// parity), driven by the resolved model: a property is blue when the picked
// selector sets it, orange when another selector does (click the label for
// provenance), or empty when unset. Text fields update the CSS live as you type
// (liveSetProp) and run the authoritative commit on blur. All writes target the
// picked selector (creating its rule on first edit, handled by the parent).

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
  /** Switch the panel's pick to the given selector (click the override note tag). */
  onSelectSelector: (selector: string, prop?: string) => void
}

type Display = { present: boolean; isSelected: boolean; override: Override | null; value: string; important: boolean }

function displayOf(resolved: ResolvedProp | undefined): Display {
  if (!resolved) return { present: false, isSelected: false, override: null, value: '', important: false }
  const isSelected = resolved.source === 'selected'
  const source = isSelected && resolved.selectedValue ? resolved.selectedValue : resolved.winner
  return {
    present: true,
    isSelected,
    override: overrideOf(resolved),
    value: source.value,
    important: source.important,
  }
}

function parseImportant(input: string): { value: string; important: boolean } {
  const match = input.match(/!\s*important\s*$/i)
  if (match) return { value: input.slice(0, match.index).trim(), important: true }
  return { value: input.trim(), important: false }
}

const cap = (value: string) => value.charAt(0).toUpperCase() + value.slice(1)

// A size control's label: blue (picked selector sets it) → FieldLabel with a
// clear menu; orange (another selector) → a button opening provenance; unset →
// a dim caption. When the picked selector sets it but a more specific selector
// wins, the label goes red + struck through and its menu names the winner.
function SizeLabel({ label, prop, d, contributors, busy, scrubProps, onClear, onProvenance, onSelectSelector }: {
  label: string
  prop: string
  d: Display
  contributors: Contributor[]
  busy: boolean
  scrubProps?: ScrubHandlers
  onClear: () => void
  onProvenance: (prop: string, anchor: DOMRect) => void
  onSelectSelector: (selector: string, prop?: string) => void
}) {
  if (d.present && !d.isSelected) {
    return <ProvenanceLabel label={label} props={[prop]} busy={busy} onProvenance={onProvenance} contributors={contributors} />
  }
  return (
    <FieldLabel
      className={`embed-editor_size-label ${d.override ? 'is-overridden' : ''}`}
      active={d.isSelected}
      disabled={busy}
      onReset={onClear}
      resetLabel="Clear"
      tooltip={<PropertyLabelTip props={[prop]} />}
      title={d.override?.label}
      responsiveProps={[prop]}
      menuNote={(close) => <><OverrideNote override={d.override} onSelect={(sel) => { onSelectSelector(sel, prop); close() }} /><ProvenanceList contributors={contributors} prop={prop} onSelect={(sel, p) => { onSelectSelector(sel, p); close() }} /></>}
      scrubProps={scrubProps}
    >
      {label}
    </FieldLabel>
  )
}

// ─────────────────── Live text field (plain input) ───────────────────

function LivePropField({ prop, label, placeholder, read, busy, setProp, clearProp, liveSetProp, onProvenance, onSelectSelector }: {
  prop: string
  label: string
  placeholder: string
} & Props) {
  const d = displayOf(read(prop))
  const external = d.present ? (d.important ? `${d.value} !important` : d.value) : ''
  const [draft, setDraft] = useState(external)
  const focused = useRef(false)
  const liveTimer = useRef<Cancel | null>(null)

  useStyleFieldDraft(focused, external, setDraft)

  const cancelLive = () => {
    if (liveTimer.current != null) { liveTimer.current(); liveTimer.current = null }
  }
  useExternalSync(() => cancelLive, [])

  // Undelayed live write for the scrub, which does its own throttling — a debounce reset
  // by every mouse move would never fire mid-drag.
  const liveNow = (text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return
    const parsed = parseImportant(trimmed)
    liveSetProp(prop, parsed.value, parsed.important)
  }

  const scheduleLive = (text: string) => {
    cancelLive()
    liveTimer.current = delay(() => { liveTimer.current = null; liveNow(text) }, 100)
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
    <>
      <SizeLabel label={label} prop={prop} d={d} contributors={read(prop)?.contributors ?? []} busy={busy} scrubProps={scrub.label} onClear={() => clearProp(prop)} onProvenance={onProvenance} onSelectSelector={onSelectSelector} />
      <VariableConnect code ariaLabel={`Connect ${label} to a variable`} disabled={busy} prop={prop} onPick={(binding) => setProp(prop, binding, false)}>
      <input
        {...scrub.input}
        className="u-input embed-editor_size-input"
        data-prop={prop}
        value={draft}
        onChange={(event) => { setDraft(event.target.value); scheduleLive(event.target.value) }}
        onFocus={() => { focused.current = true }}
        onBlur={(event) => {
          focused.current = false
          cancelLive()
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
          scheduleLive(stepped.text)
        }}
        disabled={busy}
        spellCheck={false}
        placeholder={placeholder}
        aria-label={label}
      />
      </VariableConnect>
    </>
  )
}

const LENGTH_FIELDS: ReadonlyArray<{ prop: string; label: string; placeholder: string }> = [
  { prop: 'width', label: 'Width', placeholder: 'Auto' },
  { prop: 'height', label: 'Height', placeholder: 'Auto' },
  { prop: 'min-width', label: 'Min W', placeholder: '0px' },
  { prop: 'min-height', label: 'Min H', placeholder: '0px' },
  { prop: 'max-width', label: 'Max W', placeholder: 'None' },
  { prop: 'max-height', label: 'Max H', placeholder: 'None' },
]

// ─────────────────────────── Overflow ───────────────────────────

const OVERFLOW_OPTIONS: ReadonlyArray<SegmentedFieldOption> = [
  { value: 'visible', label: <ShowIcon />, ariaLabel: 'Visible', menuLabel: 'Visible', tooltip: <><strong>Visible</strong> shows content that overflows its container.</> },
  { value: 'hidden',  label: <HideIcon />, ariaLabel: 'Hidden',  menuLabel: 'Hidden',  tooltip: <><strong>Hidden</strong> hides overflowing content without adding a scrollbar.</> },
  { value: 'clip',    label: <CropIcon />, ariaLabel: 'Clip',    menuLabel: 'Clip',    tooltip: <><strong>Clip</strong> clips content to the element's padding box, similar to <strong>hidden</strong>, but it also prevents any scrolling of the overflowed content, including programmatic scrolling.</> },
  { value: 'scroll',  label: <ScrollIcon />, ariaLabel: 'Scroll', menuLabel: 'Scroll', tooltip: <><strong>Scroll</strong> always displays a scrollbar for overflowing content.</> },
  { value: 'auto',    label: 'Auto',       menuLabel: 'Auto',    tooltip: <><strong>Auto</strong> only displays a scrollbar when content overflows.</> },
]

// One overflow control row bound to a single property. `fallback` is the value it
// shows when its own longhand isn't set (the main `overflow` value), so Overflow
// X / Y mirror the shorthand until overridden.
function OverflowRow({ label, prop, d, contributors, fallback, toggle, busy, setProp, clearProp, liveSetProp, onProvenance, onSelectSelector }: {
  label: string
  prop: string
  d: Display
  contributors: Contributor[]
  fallback: string
  /** Optional disclosure control rendered next to the label (main row only). */
  toggle?: ReactNode
  busy: boolean
  setProp: SetProp
  clearProp: ClearProp
  liveSetProp: LiveSetProp
  onProvenance: (prop: string, anchor: DOMRect) => void
  onSelectSelector: (selector: string, prop?: string) => void
}) {
  const authored = d.present ? d.value : ''
  const shownFallback = fallback || 'visible'
  const resolvedValue = useHighlight(authored.trim().toLowerCase(), prop, OVERFLOW_OPTIONS.map((option) => option.value), shownFallback)
  const labelEl = (
    <SizeLabel
      label={label}
      prop={prop}
      d={d}
      contributors={contributors}
      busy={busy}
      onClear={() => clearProp(prop)}
      onProvenance={onProvenance}
      onSelectSelector={onSelectSelector}
    />
  )
  return (
    <div className="embed-editor_size-row">
      {toggle ? <div className="embed-editor_overflow-head">{labelEl}{toggle}</div> : labelEl}
      <SegmentedControl
        variant="field"
        options={OVERFLOW_OPTIONS}
        value={authored}
        resolvedValue={resolvedValue}
        important={d.important}
        prop={prop}
        fallback={shownFallback}
        busy={busy}
        ariaLabel="Overflow"
        onCommit={(next, imp) => setProp(prop, next, imp)}
        onLiveCommit={(next, imp) => liveSetProp(prop, next, imp)}
        onClear={() => clearProp(prop)}
      />
    </div>
  )
}

function OverflowField({ read, busy, setProp, clearProp, liveSetProp, onProvenance, onSelectSelector }: Props) {
  const shorthand = displayOf(read('overflow'))
  const x = displayOf(read('overflow-x'))
  const y = displayOf(read('overflow-y'))
  // The main overflow value drives Overflow X / Y until they're individually set.
  const mainValue = shorthand.present ? shorthand.value.toLowerCase() : ''
  const rowProps = { busy, setProp, clearProp, liveSetProp, onProvenance, onSelectSelector }

  // Overflow X / Y hide behind a disclosure, opened by default when either is set.
  const [expanded, setExpanded] = useState(x.present || y.present)
  const [axesPresent, setAxesPresent] = useState({ x: x.present, y: y.present })
  if (axesPresent.x !== x.present || axesPresent.y !== y.present) {
    setAxesPresent({ x: x.present, y: y.present })
    if (x.present || y.present) setExpanded(true)
  }

  const toggle = (
    <button
      type="button"
      className={`embed-editor_overflow-toggle ${expanded ? 'is-open' : ''}`}
      onClick={() => setExpanded((open) => !open)}
      aria-expanded={expanded}
      aria-label={expanded ? 'Hide overflow X and Y' : 'Show overflow X and Y'}
      title="Per-axis overflow (X / Y)"
    >
      <ChevronDownIcon />
    </button>
  )

  return (
    <>
      <OverflowRow label="Overflow" prop="overflow" d={shorthand} contributors={read('overflow')?.contributors ?? []} fallback="" toggle={toggle} {...rowProps} />
      {expanded ? (
        <>
          <OverflowRow label="Overflow X" prop="overflow-x" d={x} contributors={read('overflow-x')?.contributors ?? []} fallback={mainValue} {...rowProps} />
          <OverflowRow label="Overflow Y" prop="overflow-y" d={y} contributors={read('overflow-y')?.contributors ?? []} fallback={mainValue} {...rowProps} />
        </>
      ) : null}
    </>
  )
}

// ─────────────────────────── Box sizing ───────────────────────────

const BOX_OPTIONS: ReadonlyArray<SegmentedFieldOption> = [
  {
    value: 'border-box',
    label: <BorderBoxIcon />,
    ariaLabel: 'Border box',
    menuLabel: 'Border box',
    tooltip: (
      <><strong>Border-box</strong> makes the width and height of the element include the content, padding, and border. The overall dimensions of the box do not increase regardless of padding and border sizes.</>
    ),
  },
  {
    value: 'content-box',
    label: <ContentBoxIcon />,
    ariaLabel: 'Content box',
    menuLabel: 'Content box',
    tooltip: (
      <><strong>Content-box</strong> makes the width and height of the element include only the content. Padding and border sizes are added to the outside of the box's dimensions.</>
    ),
  },
]

// ─────────────────────────── Aspect ratio ───────────────────────────

const RATIO_PRESETS: ReadonlyArray<{ value: string; label: string }> = [
  { value: '2.39 / 1', label: 'Anamorphic (2.39:1)' },
  { value: '2 / 1', label: 'Univisium/Netflix (2:1)' },
  { value: '16 / 9', label: 'Widescreen (16:9)' },
  { value: '3 / 2', label: 'Landscape (3:2)' },
  { value: '2 / 3', label: 'Portrait (2:3)' },
  { value: '1 / 1', label: 'Square (1:1)' },
]

// Parse an aspect-ratio value into width/height numbers (single number → n/1).
function parseRatio(value: string): { w: string; h: string } | null {
  const v = value.trim().toLowerCase()
  if (!v || v === 'auto') return null
  if (v.includes('/')) {
    const [w, h] = v.split('/').map((part) => part.trim())
    if (w && /^[\d.]+$/.test(w) && (!h || /^[\d.]+$/.test(h))) return { w, h: h || '1' }
    return null
  }
  return /^[\d.]+$/.test(v) ? { w: v, h: '1' } : null
}

// Which dropdown option the value represents: 'auto', a preset value, 'custom'
// (a non-preset numeric ratio → the W:H pair) or 'other' (a free value like
// unset / var(--x) / calc(…) → the plain text field).
function ratioKeyOf(value: string): string {
  const v = value.trim().toLowerCase()
  if (!v || v === 'auto') return 'auto'
  const parsed = parseRatio(value)
  if (!parsed) return 'other'
  const match = RATIO_PRESETS.find((preset) => preset.value === `${parsed.w} / ${parsed.h}`)
  return match ? match.value : 'custom'
}

// A number-only field (no unit) that live-updates as you type and on ↑/↓.
function RatioNumberInput({ value, busy, ariaLabel, onLive, onCommit }: {
  value: string
  busy: boolean
  ariaLabel: string
  onLive: (value: string) => void
  onCommit: (value: string) => void
}) {
  const [draft, setDraft] = useState(value)
  const focused = useRef(false)
  useStyleFieldDraft(focused, value, setDraft)
  const sanitize = (raw: string) => raw.replace(/[^\d.]/g, '')
  const scrub = useScrub({
    value: draft,
    disabled: busy,
    onPreview: setDraft,
    onInput: onLive,
    onCommit: (text) => { setDraft(text); onCommit(text) },
  })

  return (
    <input
      {...scrub.input}
      className="u-input embed-editor_ratio-input"
      value={draft}
      inputMode="decimal"
      onChange={(event) => { const next = sanitize(event.target.value); setDraft(next); onLive(next) }}
      onFocus={() => { focused.current = true }}
      onBlur={() => { focused.current = false; onCommit(draft) }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') { commitInPlace(event.currentTarget); return }
        const stepped = handleArrowStep(event)
        if (!stepped) return
        event.preventDefault()
        const el = event.currentTarget
        el.value = stepped.text
        el.setSelectionRange(stepped.caret, stepped.caret)
        setDraft(stepped.text)
        onLive(stepped.text)
      }}
      disabled={busy}
      spellCheck={false}
      aria-label={ariaLabel}
    />
  )
}

// Free-text value field for the Ratio "Other" mode — mirrors the Display/Overflow
// custom fields. Any value (unset, var(--x), calc(…), …) live-updates as you type
// and commits on blur; emptying it clears the property. Focuses itself when the
// mode is first entered (once the seeding write clears `busy`) — and only then.
export function RatioOtherInput({ value, busy, prop, autoFocus = false, onCommit, onLiveCommit, onClear, ariaLabel = 'Aspect ratio value', placeholder = 'unset, var(--x)…' }: {
  value: string
  busy: boolean
  /** The CSS property being edited — filters the variable list to what fits it. */
  prop: string
  /** Take the caret — true only when this mode was just chosen from the menu. */
  autoFocus?: boolean
  onCommit: (value: string, important: boolean) => void
  onLiveCommit: (value: string, important: boolean) => void
  onClear: () => void
  ariaLabel?: string
  placeholder?: string
}) {
  const [draft, setDraft] = useState(value)
  const focused = useRef(false)
  const liveTimer = useRef<Cancel | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const didFocus = useRef(false)

  useStyleFieldDraft(focused, value, setDraft)
  const cancelLive = () => { if (liveTimer.current != null) { liveTimer.current(); liveTimer.current = null } }
  useExternalSync(() => cancelLive, [])

  // Only when this field was ASKED for — picking "Other" from the menu, where
  // the next thing anyone does is type. It used to focus on mount whatever
  // brought it here, and the other thing that brings it here is selecting an
  // element whose ratio is already a free value (`var(--_visual-ratio)`): the
  // field appeared, took the caret, and selected its text, so clicking an
  // element on the canvas left you typing into the style panel.
  useExternalSync(() => {
    if (!autoFocus || didFocus.current || busy) return
    didFocus.current = true
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [autoFocus, busy])

  const scheduleLive = (text: string) => {
    cancelLive()
    liveTimer.current = delay(() => {
      liveTimer.current = null
      const trimmed = text.trim()
      if (!trimmed) return
      const parsed = parseImportant(trimmed)
      onLiveCommit(parsed.value, parsed.important)
    }, 100)
  }

  const commit = () => {
    const trimmed = draft.trim()
    if (!trimmed) { onClear(); return }
    const parsed = parseImportant(trimmed)
    onCommit(parsed.value, parsed.important)
  }

  // Wrapped like every other field in the panel: a `var(--x)` in here is the
  // same thing it is in Width or Gap, and it should read as the same chip. This
  // one was a bare <input>, so the one place a variable is MOST likely to be —
  // the field you land in precisely because the value is not a plain one — was
  // the one place it was shown as raw text.
  return (
    <VariableConnect
      code
      ariaLabel={`Connect ${ariaLabel} to a variable`}
      disabled={busy}
      prop={prop}
      onPick={(binding) => onCommit(binding, false)}
    >
    <input
      ref={inputRef}
      className="u-select-custom-input"
      value={draft}
      onChange={(event) => { setDraft(event.target.value); scheduleLive(event.target.value) }}
      onFocus={() => { focused.current = true }}
      onBlur={(event) => {
        focused.current = false
        cancelLive()
        if (consumeChooserHold(event.currentTarget)) { setDraft(value); return }
        commit()
      }}
      onKeyDown={(event) => { if (event.key === 'Enter') commitInPlace(event.currentTarget) }}
      disabled={busy}
      spellCheck={false}
      placeholder={placeholder}
      aria-label={ariaLabel}
    />
    </VariableConnect>
  )
}

function AspectRatioField({ read, busy, setProp, clearProp, liveSetProp, onProvenance, onSelectSelector }: Props) {
  const d = displayOf(read('aspect-ratio'))
  const current = d.present ? d.value : ''
  const derivedKey = d.present ? ratioKeyOf(current) : 'auto'
  // Custom (W:H pair) and Other (free text) stick once chosen — even when the
  // value happens to match a preset (1 / 1 vs Square) — until a preset/Auto is
  // picked. Everything else derives straight from the value.
  const [forced, setForced] = useState<'custom' | 'other' | null>(null)
  // Whether "Other" was just chosen here, as opposed to the value simply being
  // one the bar can't show. Only the first of those wants the caret.
  const askedForOther = useRef(false)
  const key = forced ?? derivedKey
  const parsed = parseRatio(current) ?? { w: '1', h: '1' }

  const options: SelectOption<string>[] = [
    { value: 'auto', label: 'Auto' },
    ...RATIO_PRESETS.map((preset) => ({ value: preset.value, label: preset.label })),
    { value: 'custom', label: 'Custom' },
    { value: 'other', label: 'Other' },
  ]

  const onSelect = (choice: string) => {
    // "Auto" writes the explicit `aspect-ratio: auto` (the CSS initial value);
    // removing the property is the label's Clear action, not this.
    askedForOther.current = false
    if (choice === 'auto') { setForced(null); setProp('aspect-ratio', 'auto', false); return }
    if (choice === 'custom') {
      setForced('custom')
      const p = parseRatio(current)
      setProp('aspect-ratio', p ? `${p.w} / ${p.h}` : '1 / 1', false)
      return
    }
    if (choice === 'other') {
      setForced('other')
      askedForOther.current = true
      // Keep an existing free value; otherwise seed with `unset` to type over.
      if (ratioKeyOf(current) !== 'other') setProp('aspect-ratio', 'unset', false)
      return
    }
    setForced(null)
    setProp('aspect-ratio', choice, false)
  }

  const write = (w: string, h: string, live: boolean) => {
    const value = `${w || '0'} / ${h || '0'}`
    if (live) liveSetProp('aspect-ratio', value, false)
    else setProp('aspect-ratio', value, false)
  }

  return (
    <>
      <div className="embed-editor_size-row">
        <SizeLabel label="Ratio" prop="aspect-ratio" d={{ ...d, value: current }} contributors={read('aspect-ratio')?.contributors ?? []} busy={busy} onClear={() => { setForced(null); clearProp('aspect-ratio') }} onProvenance={onProvenance} onSelectSelector={onSelectSelector} />
        <Select
          className="embed-editor_ratio-select"
          value={key}
          options={options}
          ariaLabel="Aspect ratio"
          disabled={busy}
          onChange={onSelect}
          onPreview={(choice) => liveSetProp('aspect-ratio', choice === 'custom' || choice === 'other' ? null : choice, false)}
          customInput={key === 'other' ? (
            <RatioOtherInput
              value={d.present ? (d.important ? `${current} !important` : current) : ''}
              busy={busy}
              prop="aspect-ratio"
              autoFocus={askedForOther.current}
              onCommit={(value, important) => setProp('aspect-ratio', value, important)}
              onLiveCommit={(value, important) => liveSetProp('aspect-ratio', value, important)}
              onClear={() => { setForced(null); clearProp('aspect-ratio') }}
            />
          ) : undefined}
        />
      </div>
      {key === 'custom' ? (
        <div className="embed-editor_ratio-custom">
          <div className="embed-editor_ratio-pair">
            <div className="embed-editor_ratio-cell">
              <RatioNumberInput value={parsed.w} busy={busy} ariaLabel="Ratio width" onLive={(w) => write(w, parsed.h, true)} onCommit={(w) => write(w, parsed.h, false)} />
              <span className="embed-editor_ratio-caption">Width</span>
            </div>
            <span className="embed-editor_ratio-colon">:</span>
            <div className="embed-editor_ratio-cell">
              <RatioNumberInput value={parsed.h} busy={busy} ariaLabel="Ratio height" onLive={(h) => write(parsed.w, h, true)} onCommit={(h) => write(parsed.w, h, false)} />
              <span className="embed-editor_ratio-caption">Height</span>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}

function BoxSizingField({ read, busy, setProp, clearProp, liveSetProp, onProvenance, onSelectSelector }: Props) {
  const d = displayOf(read('box-sizing'))
  const authored = d.present ? d.value : ''
  const resolvedValue = useHighlight(authored.trim().toLowerCase(), 'box-sizing', BOX_OPTIONS.map((option) => option.value), 'border-box')
  return (
    <div className="embed-editor_size-row">
      <SizeLabel label="Box size" prop="box-sizing" d={d} contributors={read('box-sizing')?.contributors ?? []} busy={busy} onClear={() => clearProp('box-sizing')} onProvenance={onProvenance} onSelectSelector={onSelectSelector} />
      <SegmentedControl
        variant="field"
        options={BOX_OPTIONS}
        value={authored}
        resolvedValue={resolvedValue}
        important={d.important}
        prop="box-sizing"
        fallback="border-box"
        busy={busy}
        ariaLabel="Box sizing"
        onCommit={(next, imp) => setProp('box-sizing', next, imp)}
        onLiveCommit={(next, imp) => liveSetProp('box-sizing', next, imp)}
        onClear={() => clearProp('box-sizing')}
      />
    </div>
  )
}

// ─────────────────────── Image fit (object-fit / object-position) ───────────────────────

const FIT_OPTIONS: SelectOption<string>[] = [
  { value: 'fill', label: 'Fill' },
  { value: 'contain', label: 'Contain' },
  { value: 'cover', label: 'Cover' },
  { value: 'none', label: 'None' },
  { value: 'scale-down', label: 'Scale Down' },
]
const FIT_CUSTOM = '__custom__'

const OBJ_POS_PCT = ['0%', '50%', '100%']
// Which of the 3 grid columns/rows a position token lands on (−1 = a custom offset).
// Empty → center: object-position's initial value is 50% 50%, so an unset position
// reads as centered (unlike background-position, which defaults to the top-left).
function objPosAxis(token: string): number {
  const t = token.trim().toLowerCase()
  if (t === '' || t === 'center' || t === '50%') return 1
  if (t === 'left' || t === 'top' || t === '0' || t === '0%' || t === '0px') return 0
  if (t === 'right' || t === 'bottom' || t === '100%') return 2
  return -1
}

// A position offset field. The same field the rest of the panel uses — it was its
// own smaller control with a bordered box and an inline "%" chip, which made this
// popup read as a different app. The input holds the RAW value, so any unit works
// (10px, 50%, unset, var(--x)…); a bare number still commits as a percentage, which
// is what the placeholder says.
function PosInput({ value, busy, label, onLive, onCommit }: {
  value: string; busy: boolean; label: string; onLive: (v: string) => void; onCommit: (v: string) => void
}) {
  const [draft, setDraft] = useState(value)
  const focused = useRef(false)
  useStyleFieldDraft(focused, value, setDraft)
  const isBareNum = (s: string) => /^-?[\d.]+$/.test(s.trim())
  const norm = (t: string) => { const s = t.trim(); return s === '' ? '' : isBareNum(s) ? `${s}%` : s }
  const scrub = useScrub({
    value: draft,
    disabled: busy,
    onPreview: setDraft,
    onInput: (text) => onLive(norm(text)),
    onCommit: (text) => { setDraft(text); onCommit(norm(text)) },
  })
  return (
    <VariableConnect
      code
      ariaLabel={`Connect ${label} to a variable`}
      disabled={busy}
      prop="object-position"
      onPick={(binding) => onCommit(binding)}
    >
      <input
        {...scrub.input}
        className="u-input embed-editor_size-input"
        value={draft}
        placeholder="50%"
        aria-label={label}
        disabled={busy}
        spellCheck={false}
        onChange={(e) => { setDraft(e.target.value); onLive(norm(e.target.value)) }}
        onFocus={() => { focused.current = true }}
        onBlur={() => { focused.current = false; onCommit(norm(draft)) }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { commitInPlace(e.currentTarget); return }
          const stepped = handleArrowStep(e)
          if (!stepped) return
          e.preventDefault()
          const el = e.currentTarget
          el.value = stepped.text
          el.setSelectionRange(stepped.caret, stepped.caret)
          setDraft(stepped.text)
          onLive(norm(stepped.text))
        }}
      />
    </VariableConnect>
  )
}

// Popup shell over the panel — the same darkening backdrop the transform / shadow
// editors use; closes on backdrop click or Escape.
function PositionModal({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  // widget-local: Escape closes the position modal.
  useDomListener(() => window, 'keydown', (e) => { if (e instanceof KeyboardEvent && e.key === 'Escape') onClose() })
  return createPortal(
    <div className="embed-editor_bg-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="embed-editor_bg-modal embed-editor_pos-modal u-surface-surface" role="dialog" aria-modal="true" aria-label="Object position">
        {children}
      </div>
    </div>,
    document.body,
  )
}

function ImageFitField({ read, busy, setProp, clearProp, liveSetProp, onProvenance, onSelectSelector }: Props) {
  const fit = displayOf(read('object-fit'))
  const posD = displayOf(read('object-position'))
  const [posOpen, setPosOpen] = useState(false)
  const [forceCustom, setForceCustom] = useState(false)
  // "Custom" as the last option: seed `unset` and reveal a free-text field for any
  // value (a var()/keyword/etc. presets don't offer in the preset list).
  const fitValue = fit.value.trim().toLowerCase()
  const knownFit = FIT_OPTIONS.some((o) => o.value === fitValue)
  const fitCustom = forceCustom || (fit.present && fitValue !== '' && !knownFit)
  // Chosen from the menu, as opposed to a value the list can't show — the field
  // is the same either way, but only the first wants the caret.
  const askedForCustom = useRef(false)
  const pickFit = (v: string) => {
    if (v === FIT_CUSTOM) { setForceCustom(true); askedForCustom.current = true; setProp('object-fit', 'unset', false); return }
    askedForCustom.current = false
    setForceCustom(false)
    setProp('object-fit', v, false)
  }

  const posRaw = posD.present ? posD.value.trim() : ''
  const posParts = splitTopLevelSpaces(posRaw).filter(Boolean)
  const px = posParts[0] ?? ''
  const py = posParts[1] ?? ''
  const posSet = posRaw !== '' && posRaw.toLowerCase() !== 'unset'
  const activeCol = objPosAxis(px)
  const activeRow = objPosAxis(py)

  const writePos = (value: string, live: boolean) => {
    if (live) { if (value) liveSetProp('object-position', value, false); return }
    if (value) setProp('object-position', value, false); else clearProp('object-position')
  }

  return (
    <>
      <div className="embed-editor_size-row">
        <SizeLabel label="Image fit" prop="object-fit" d={fit} contributors={read('object-fit')?.contributors ?? []} busy={busy} onClear={() => clearProp('object-fit')} onProvenance={onProvenance} onSelectSelector={onSelectSelector} />
        <div className="embed-editor_imgfit-controls">
          <Select
            className="embed-editor_imgfit-select"
            value={fitCustom ? FIT_CUSTOM : (fit.present ? fitValue : 'fill')}
            options={[...FIT_OPTIONS, { value: FIT_CUSTOM, label: 'Custom' }]}
            ariaLabel="Object fit"
            disabled={busy}
            onChange={pickFit}
            onPreview={(v) => liveSetProp('object-fit', v === FIT_CUSTOM ? null : v, false)}
            customInput={fitCustom ? (
              <RatioOtherInput
                value={fit.present ? (fit.important ? `${fit.value} !important` : fit.value) : ''}
                busy={busy}
                prop="object-fit"
                autoFocus={askedForCustom.current}
                ariaLabel="Object fit value"
                onCommit={(v, important) => setProp('object-fit', v, important)}
                onLiveCommit={(v, important) => liveSetProp('object-fit', v, important)}
                onClear={() => { setForceCustom(false); clearProp('object-fit') }}
              />
            ) : undefined}
          />
          <Tooltip content={posOpen ? null : 'Object position settings'} side="top" align="center">
            <Button className="embed-editor_imgfit-more" active={posSet}
              disabled={busy}
              aria-haspopup="dialog"
              aria-expanded={posOpen}
              aria-label="Object position settings"
              onClick={() => setPosOpen((o) => !o)} icon={<MoreIcon size={16} />} />
          </Tooltip>
        </div>
      </div>
      {posOpen ? (
        <PositionModal onClose={() => setPosOpen(false)}>
          <div className="embed-editor_imgfit-pos">
            <FieldLabel
              className="embed-editor_imgfit-pos-label"
              active={posSet}
              disabled={busy}
              onReset={() => clearProp('object-position')}
              resetLabel="Clear"
              tooltip={<PropertyLabelTip props={['object-position']} />}
              responsiveProps={['object-position']}
            >
              Position
            </FieldLabel>
            <div className="embed-editor_bg-position">
            <div className="embed-editor_bg-posgrid" role="group" aria-label="Object position preset">
              {[0, 1, 2].flatMap((row) => [0, 1, 2].map((col) => (
                <button
                  key={`${row}-${col}`}
                  type="button"
                  className={`embed-editor_bg-poscell ${activeCol === col && activeRow === row ? 'is-active' : ''}`}
                  disabled={busy}
                  aria-label={`${['Left', 'Center', 'Right'][col]} ${['top', 'center', 'bottom'][row]}`}
                  onClick={() => writePos(`${OBJ_POS_PCT[col]} ${OBJ_POS_PCT[row]}`, false)}
                />
              )))}
            </div>
            {/* Divs, not labels. The field these hold is the rich token editor with
                the real <input> hidden behind it — and a <label> hands a click to the
                control it wraps, so clicking into the editor focused that hidden input
                instead and the caret vanished the instant it appeared. The inputs carry
                their own aria-label. */}
            <div className="embed-editor_bg-posfields">
              <div className="embed-editor_bg-posfield">
                <span className="embed-editor_bg-posfield-cap">Left</span>
                <PosInput value={px} busy={busy} label="Object position left"
                  onLive={(v) => writePos(`${v || '50%'} ${py || '50%'}`, true)}
                  onCommit={(v) => writePos((v || py) ? `${v || '50%'} ${py || '50%'}` : '', false)} />
              </div>
              <div className="embed-editor_bg-posfield">
                <span className="embed-editor_bg-posfield-cap">Top</span>
                <PosInput value={py} busy={busy} label="Object position top"
                  onLive={(v) => writePos(`${px || '50%'} ${v || '50%'}`, true)}
                  onCommit={(v) => writePos((px || v) ? `${px || '50%'} ${v || '50%'}` : '', false)} />
              </div>
            </div>
          </div>
          </div>
        </PositionModal>
      ) : null}
    </>
  )
}

// ─────────────────────────── Section ───────────────────────────

export default function SizeSection() {
  const props: Props = useStylePanelContext()
  return (
    <div className="embed-editor_size">
      <div className="embed-editor_size-grid">
        {LENGTH_FIELDS.map((field) => (
          <div key={field.prop} className="embed-editor_size-cell">
            <LivePropField prop={field.prop} label={field.label} placeholder={field.placeholder} {...props} />
          </div>
        ))}
      </div>
      <OverflowField {...props} />
      <AspectRatioField {...props} />
      <BoxSizingField {...props} />
      <ImageFitField {...props} />
    </div>
  )
}

StyleSectionRegistry.register({
  id: 'size',
  priority: 40,
  component: SizeSection,
  visibleFor: () => true,
})
