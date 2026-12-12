import { useRef, useState } from 'react'
import { delay, useExternalSync, type Cancel } from '../../framework'
import type { ComponentType, CSSProperties, ReactNode } from 'react'
import {
  JustifyStartIcon, JustifyCenterIcon, JustifyEndIcon, JustifySpaceBetweenIcon, JustifySpaceAroundIcon,
  AlignItemsStartIcon, AlignItemsCenterIcon, AlignItemsEndIcon, AlignItemsStretchIcon, AlignItemsBaselineIcon,
  BaselineLetterIcon, BaselineArrowIcon,
} from '../../primitives/icons/index.ts'
import Select, { type SelectOption } from '../../primitives/ui/Select'
import { GroupLabel } from './TypographySection'
import type { ResolvedProp } from './lib/resolved'
import { useHighlight } from './lib/computed-style'
import { commitInPlace } from './lib/commit-in-place'
import { useStyleFieldDraft } from './useStyleFieldDraft'

// the editor's flex-alignment control: a live preview grid on the left (3×3 click
// targets under a real-flex bar preview) plus the X / Y axis dropdowns. The X axis
// is the horizontal screen direction, Y the vertical — each maps to justify-content
// or align-items depending on the flex-direction (main axis). All writes target the
// picked selector via `onSet`; each axis's own X / Y label owns clear / provenance for
// the one property it drives, so the two can be reset independently.

type Props = {
  /** Effective justify-content value (raw, '' when unset). */
  justify: string
  /** Effective align-items value (raw, '' when unset). */
  align: string
  /** flex-direction is column / column-reverse (main axis is vertical). */
  column: boolean
  busy: boolean
  /** Resolved model, for the X / Y labels' blue / orange / clear states. */
  read: (prop: string) => ResolvedProp | undefined
  onSet: (prop: string, value: string) => void
  /** Live preview; `null` = drop the preview and restore the committed value. */
  onLive: (prop: string, value: string | null) => void
  onClear: (prop: string) => void
  onProvenance: (prop: string, anchor: DOMRect) => void
  onSelectSelector: (selector: string, prop?: string) => void
}

const CUSTOM = '__custom__'

// ─────────────────────────── Icons ───────────────────────────
// justify-content — authored HORIZONTAL (bars packed left→right).
const JUSTIFY_ICONS: Record<string, ComponentType<{ style?: CSSProperties }>> = {
  'flex-start': JustifyStartIcon, center: JustifyCenterIcon, 'flex-end': JustifyEndIcon,
  'space-between': JustifySpaceBetweenIcon, 'space-around': JustifySpaceAroundIcon,
}
// align-items — authored VERTICAL (items on a horizontal line, aligned top→bottom).
const ALIGN_ICONS: Record<string, ComponentType<{ style?: CSSProperties }>> = {
  'flex-start': AlignItemsStartIcon, center: AlignItemsCenterIcon, 'flex-end': AlignItemsEndIcon,
  stretch: AlignItemsStretchIcon, baseline: AlignItemsBaselineIcon,
}

// The icon for a value on a given SCREEN axis. Glyphs are authored for their natural
// orientation (justify = horizontal, align = vertical). A column layout swaps which
// property drives each screen axis, so when a value set lands on the opposite axis we
// rotate the glyph 90° — it always reads along the axis it controls, like a classic panel.
function iconFor(value: string, prop: string, axis: 'x' | 'y'): ReactNode {
  const isJustify = prop === 'justify-content'
  const Icon = (isJustify ? JUSTIFY_ICONS : ALIGN_ICONS)[value]
  if (!Icon) return undefined
  const naturalAxis = isJustify ? 'x' : 'y'
  const rotate = axis === naturalAxis ? 0 : isJustify ? 90 : -90
  return rotate ? <Icon style={{ transform: `rotate(${rotate}deg)` }} /> : <Icon />
}

// Baseline has no spatial cross-axis layout, so the box shows two markers sitting on
// a baseline — a letter "A" and a down arrow, each with an underline tick — instead of
// item bars, matching classic panels. They're distributed by the OTHER axis (justify-content),
// so Space-between pushes them to the edges, Center sits them together, etc.
const BASELINE_A = <BaselineLetterIcon />
const BASELINE_ARROW = <BaselineArrowIcon />

const JUSTIFY_VALUES = ['flex-start', 'center', 'flex-end', 'space-between', 'space-around']
const ALIGN_VALUES = ['flex-start', 'center', 'flex-end', 'stretch', 'baseline']

// Map assorted spellings onto the canonical values used above.
function norm(value: string): string {
  const v = value.trim().toLowerCase()
  if (v === 'start' || v === 'self-start' || v === 'left') return 'flex-start'
  if (v === 'end' || v === 'self-end' || v === 'right') return 'flex-end'
  return v
}

// Labels track the screen axis, not the property: start/end read as Left/Right on
// the X axis and Top/Bottom on the Y axis.
function axisLabel(value: string, axis: 'x' | 'y'): string {
  switch (value) {
    case 'flex-start': return axis === 'x' ? 'Left' : 'Top'
    case 'flex-end': return axis === 'x' ? 'Right' : 'Bottom'
    case 'center': return 'Center'
    case 'space-between': return 'Space between'
    case 'space-around': return 'Space around'
    case 'space-evenly': return 'Space evenly'
    case 'stretch': return 'Stretch'
    case 'baseline': return 'Baseline'
    default: return value
  }
}

// The free-text field shown in Custom mode: live-updates while typing, commits on
// blur, and clears the property when emptied (mirrors the panel's other inputs).
function CustomInput({ value, busy, ariaLabel, autoFocus, onCommit, onLive, onClear }: {
  value: string
  busy: boolean
  ariaLabel: string
  autoFocus: boolean
  onCommit: (value: string) => void
  onLive: (value: string) => void
  onClear: () => void
}) {
  const [draft, setDraft] = useState(value)
  const focused = useRef(false)
  const liveTimer = useRef<Cancel | null>(null)
  useStyleFieldDraft(focused, value, setDraft)
  const cancelLive = () => { if (liveTimer.current != null) { liveTimer.current(); liveTimer.current = null } }
  useExternalSync(() => cancelLive, [])
  const scheduleLive = (text: string) => {
    cancelLive()
    liveTimer.current = delay(() => { liveTimer.current = null; const t = text.trim(); if (t) onLive(t) }, 100)
  }
  const commit = () => { const t = draft.trim(); if (t) onCommit(t); else onClear() }
  return (
    <input
      className="u-select-custom-input"
      value={draft}
      onChange={(event) => { setDraft(event.target.value); scheduleLive(event.target.value) }}
      onFocus={() => { focused.current = true }}
      onBlur={() => { focused.current = false; cancelLive(); commit() }}
      onKeyDown={(event) => { if (event.key === 'Enter') commitInPlace(event.currentTarget) }}
      disabled={busy}
      spellCheck={false}
      placeholder="unset"
      aria-label={ariaLabel}
      autoFocus={autoFocus}
    />
  )
}

// One axis dropdown. `prop` is the CSS property this axis edits (justify-content or
// align-items, per direction); `fallback` is the CSS default shown when unset. The
// last option is always "Custom", which seeds `unset` and reveals a free-text field
// for any other value.
function AxisSelect({ axis, label, prop, value, values, fallback, busy, read, onSet, onLive, onClear, onProvenance, onSelectSelector }: {
  axis: 'x' | 'y'
  label: string
  prop: string
  value: string
  values: string[]
  fallback: string
  busy: boolean
  read: (prop: string) => ResolvedProp | undefined
  onSet: (prop: string, value: string) => void
  /** Live preview; `null` = drop the preview and restore the committed value. */
  onLive: (prop: string, value: string | null) => void
  onClear: (prop: string) => void
  onProvenance: (prop: string, anchor: DOMRect) => void
  onSelectSelector: (selector: string, prop?: string) => void
}) {
  const [forceCustom, setForceCustom] = useState(false)
  const ariaLabel = axis === 'x' ? 'Horizontal alignment' : 'Vertical alignment'
  const present = Boolean(value.trim())
  const n = norm(value)
  const known = values.includes(n)
  // Unset → what the page computes for this element, which catches a rule the
  // panel's matcher can't see; `normal` and friends aren't options, so those fall
  // through to the CSS default below.
  const shownComputed = useHighlight('', present ? '' : prop, values, fallback)
  const customMode = forceCustom || (present && !known)
  const options: SelectOption<string>[] = values.map((v) => ({ value: v, label: axisLabel(v, axis), icon: iconFor(v, prop, axis) }))
  options.push({ value: CUSTOM, label: 'Custom' })

  const pick = (v: string) => {
    if (v === CUSTOM) { setForceCustom(true); onSet(prop, 'unset'); return }
    setForceCustom(false)
    onSet(prop, v)
  }
  // Hover scrub: preview the option under the pointer on the canvas, and put the
  // original back when the list closes without a pick. "Custom" has no value of its own
  // to show, so landing on it reverts rather than previewing `unset`.
  const preview = (v: string | null) => onLive(prop, v === CUSTOM ? null : v)

  return (
    <div className="embed-editor_align-axis">
      {/* The axis label — not the row's "Align" caption — carries this property's
          blue / orange state and its clear menu, so X and Y reset independently. */}
      <GroupLabel
        label={label}
        props={[prop]}
        read={read}
        busy={busy}
        onClear={() => onClear(prop)}
        onProvenance={onProvenance}
        onSelectSelector={onSelectSelector}
      />
      <Select
        value={customMode ? CUSTOM : (present ? n : shownComputed)}
        options={options}
        ariaLabel={ariaLabel}
        disabled={busy}
        hideTriggerIcon
        onChange={pick}
        onPreview={preview}
        customInput={customMode ? (
          <CustomInput
            value={value}
            busy={busy}
            ariaLabel={ariaLabel}
            autoFocus={forceCustom}
            onCommit={(val) => onSet(prop, val)}
            onLive={(val) => onLive(prop, val)}
            onClear={() => { setForceCustom(false); onClear(prop) }}
          />
        ) : undefined}
      />
    </div>
  )
}

// The preview square: a 3×3 grid of click targets (start / center / end on each
// axis) under a real-flex bar preview that lays out with the current values.
function AlignBox({ justify, align, column, busy, onSet }: Pick<Props, 'justify' | 'align' | 'column' | 'busy' | 'onSet'>) {
  const j = norm(justify) || 'flex-start'
  const a = norm(align) || 'stretch'
  const isBaseline = a === 'baseline'
  // Stretch → let the real align-items fill the cross axis (omit the size); every
  // other value → a short fixed-length bar that align-items then positions (the host
  // shows the children as small ticks unless they're stretched).
  const cross = a === 'stretch' ? undefined : '28%'
  const barStyle: CSSProperties = column ? { height: 2, width: cross } : { width: 2, height: cross }
  // Baseline aligns items to the first text baseline — i.e. the cross-axis start (the
  // top of a row) — so pin the A↓ glyph there (like a classic panel), while the other axis
  // (justify-content) still positions it left/center/right.
  const previewStyle: CSSProperties = { flexDirection: column ? 'column' : 'row', justifyContent: j, alignItems: isBaseline ? 'flex-start' : a }
  const positions = ['flex-start', 'center', 'flex-end']
  // Screen X → horizontal property, screen Y → vertical property (flip on column).
  const xProp = column ? 'align-items' : 'justify-content'
  const yProp = column ? 'justify-content' : 'align-items'
  return (
    <div className="embed-editor_align-box">
      <div className="embed-editor_align-dots">
        {positions.map((ry) => positions.map((cx) => (
          <button
            key={`${ry}-${cx}`}
            type="button"
            className="embed-editor_align-dot"
            disabled={busy}
            aria-label={`Align ${axisLabel(cx, 'x')} ${axisLabel(ry, 'y')}`}
            onClick={() => { onSet(xProp, cx); onSet(yProp, ry) }}
          >
            <span />
          </button>
        )))}
      </div>
      <div className="embed-editor_align-preview" style={previewStyle} aria-hidden="true">
        {isBaseline ? (
          <>
            <span className="embed-editor_align-baseline">{BASELINE_A}</span>
            <span className="embed-editor_align-baseline">{BASELINE_ARROW}</span>
          </>
        ) : (
          // Double-click the clustered bars → space-between; double-click a spread bar
          // → collapse the main axis to that bar's position (start / center / end).
          positions.map((pos, i) => (
            <span
              key={i}
              className="embed-editor_align-bar"
              style={barStyle}
              title={j === 'space-between' ? 'Double-click to align here' : 'Double-click for Space between'}
              onDoubleClick={() => onSet('justify-content', j === 'space-between' ? pos : 'space-between')}
            />
          ))
        )}
      </div>
    </div>
  )
}

export default function AlignControl({ justify, align, column, busy, read, onSet, onLive, onClear, onProvenance, onSelectSelector }: Props) {
  // X = horizontal screen axis, Y = vertical. In a column layout the main axis is
  // vertical, so justify/align swap which screen axis they drive.
  const xProp = column ? 'align-items' : 'justify-content'
  const yProp = column ? 'justify-content' : 'align-items'
  const xValues = column ? ALIGN_VALUES : JUSTIFY_VALUES
  const yValues = column ? JUSTIFY_VALUES : ALIGN_VALUES
  const xValue = column ? align : justify
  const yValue = column ? justify : align
  // CSS defaults: justify-content → flex-start, align-items → stretch.
  const xFallback = column ? 'stretch' : 'flex-start'
  const yFallback = column ? 'flex-start' : 'stretch'
  return (
    <div className="embed-editor_align">
      <AlignBox justify={justify} align={align} column={column} busy={busy} onSet={onSet} />
      <div className="embed-editor_align-axes">
        <AxisSelect axis="x" label="X" prop={xProp} value={xValue} values={xValues} fallback={xFallback} busy={busy} read={read} onSet={onSet} onLive={onLive} onClear={onClear} onProvenance={onProvenance} onSelectSelector={onSelectSelector} />
        <AxisSelect axis="y" label="Y" prop={yProp} value={yValue} values={yValues} fallback={yFallback} busy={busy} read={read} onSet={onSet} onLive={onLive} onClear={onClear} onProvenance={onProvenance} onSelectSelector={onSelectSelector} />
      </div>
    </div>
  )
}
