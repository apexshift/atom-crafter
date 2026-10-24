import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useStylePanelContext } from './StylePanelContext'
import { StyleSectionRegistry } from './StyleSectionRegistry'
import FieldLabel from './components/FieldLabel'
import { PropertyLabelTip, ProvenanceLabel } from './components/PropertyLabelTip'
import type { SegmentedOption } from './components/SegmentedControl'
import ColorSwatch from './components/ColorSwatch'
import { useLiveColor } from './lib/live-color'
import ProvenanceList from './ProvenanceList'
import VariableConnect from './VariableConnect'
import type { ResolvedProp } from './lib/resolved'
import { splitTopLevelSpaces } from './lib/background'
import { useHighlight } from './lib/computed-style'
import { commitInPlace } from './lib/commit-in-place'
import SharedLiveInput from './components/LiveInput'
import { CornerTlIcon, CornerTrIcon, CornerBlIcon, CornerBrIcon, ChevronDownIcon } from '../icons/index.ts'

// The Borders section: a corner-radius control (linked / per-corner) and a border
// control scoped to a side (all / top / right / bottom / left) with style, width,
// and color. Driven by the resolved model like the Size/Spacing sections — blue
// when the picked selector sets it, orange when another does, dim when unset.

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

type Display = { present: boolean; isSelected: boolean; overridden: boolean; winnerSelector: string; value: string; important: boolean }

function displayOf(resolved: ResolvedProp | undefined): Display {
  if (!resolved) return { present: false, isSelected: false, overridden: false, winnerSelector: '', value: '', important: false }
  const isSelected = resolved.source === 'selected'
  const source = isSelected && resolved.selectedValue ? resolved.selectedValue : resolved.winner
  return { present: true, isSelected, overridden: resolved.overridden, winnerSelector: resolved.winner.selectorText, value: source.value, important: source.important }
}

function parseImportant(input: string): { value: string; important: boolean } {
  const match = input.match(/!\s*important\s*$/i)
  if (match) return { value: input.slice(0, match.index).trim(), important: true }
  return { value: input.trim(), important: false }
}

const stripImportant = (value: string) => value.replace(/\s*!important\s*$/i, '').trim()
const joinImportant = (value: string, important: boolean) => (important ? `${value} !important` : value)

// ─────────────────── Provenance-aware label (mirrors SizeLabel) ───────────────────

function OverrideNote({ selector, onSelect }: { selector: string; onSelect: () => void }) {
  return (
    <div className="embed-editor_override-note">
      <span>Overridden by a more specific selector:</span>
      <button type="button" className="embed-editor_override-note-sel" title="Select this selector" onClick={onSelect}>{selector}</button>
    </div>
  )
}

function PropLabel({ label, prop, clearProps, className = '', read, busy, clearProp, onProvenance, onSelectSelector }: {
  label: ReactNode
  prop: string
  clearProps?: string[]
  /** Extra class on the label — the corner glyphs use it to size their pill. */
  className?: string
} & Pick<Props, 'read' | 'busy' | 'clearProp' | 'onProvenance' | 'onSelectSelector'>) {
  const resolved = read(prop)
  const d = displayOf(resolved)
  const contributors = resolved?.contributors ?? []
  // A grouped label (the four corners, all four edges) names every property it
  // writes in its tooltip; a single-property one just names its own.
  const tip = clearProps ?? [prop]
  if (d.present && !d.isSelected) {
    return <ProvenanceLabel label={label} props={tip} className={`embed-editor_size-label ${className}`} anchorProp={prop} busy={busy} onProvenance={onProvenance} />
  }
  return (
    <FieldLabel
      className={`embed-editor_size-label ${className} ${d.overridden ? 'is-overridden' : ''}`}
      active={d.isSelected}
      disabled={busy}
      onReset={() => clearProp(clearProps ?? prop)}
      resetLabel="Clear"
      tooltip={<PropertyLabelTip props={tip} />}
      title={d.overridden ? `Overridden by ${d.winnerSelector}` : undefined}
      menuNote={(close) => (
        <>
          {d.overridden ? <OverrideNote selector={d.winnerSelector} onSelect={() => { onSelectSelector(d.winnerSelector, prop); close() }} /> : null}
          <ProvenanceList contributors={contributors} prop={prop} onSelect={(sel, p) => { onSelectSelector(sel, p); close() }} />
        </>
      )}
    >
      {label}
    </FieldLabel>
  )
}

// ─────────────────── Live value field ───────────────────

// The panel's shared field (components/LiveInput), in this section's own box —
// the border rows lay their fields out beside a swatch, so the wrapper is theirs
// while the field itself is the same one every other row uses.
export function LiveInput(props: Omit<Parameters<typeof SharedLiveInput>[0], 'wrapClassName'>) {
  return <SharedLiveInput wrapClassName="embed-editor_field embed-editor_border-field" {...props} />
}

// ─────────────────────────── Icons ───────────────────────────

const CORNER_ICONS = { tl: CornerTlIcon, tr: CornerTrIcon, bl: CornerBlIcon, br: CornerBrIcon }
function CornerIcon({ corner }: { corner: 'tl' | 'tr' | 'bl' | 'br' }) {
  const Icon = CORNER_ICONS[corner]
  return <Icon />
}

// ─────────────────────────── Radius ───────────────────────────

const RADIUS = 'border-radius'
const CORNERS = [
  { prop: 'border-top-left-radius', corner: 'tl' as const, name: 'Top left' },
  { prop: 'border-top-right-radius', corner: 'tr' as const, name: 'Top right' },
  { prop: 'border-bottom-left-radius', corner: 'bl' as const, name: 'Bottom left' },
  { prop: 'border-bottom-right-radius', corner: 'br' as const, name: 'Bottom right' },
]

type Corners = { tl: string; tr: string; bl: string; br: string }

// Parse a `border-radius` shorthand into our four corners. Only the horizontal
// radii drive per-corner editing (the elliptical `/ y…` part, if present, is
// dropped). 1–4 values expand per spec: 1 → all; 2 → tl/br=a, tr/bl=b;
// 3 → tl=a, tr/bl=b, br=c; 4 → tl tr br bl.
function parseRadius(shorthand: string): Corners {
  const p = splitTopLevelSpaces(stripImportant(shorthand).split('/')[0]).filter(Boolean)
  return {
    tl: p[0] ?? '',
    tr: p[1] ?? p[0] ?? '',
    br: p[2] ?? p[0] ?? '',
    bl: p[3] ?? p[1] ?? p[0] ?? '',
  }
}

// The Radius control: one field per property — the `border-radius` shorthand first,
// then the four corner longhands. A corner left empty inherits the shorthand, which
// its placeholder shows; typing in it writes that corner's longhand (which wins over
// the shorthand in the cascade), and clearing it hands the corner back.
function RadiusControl(props: Props) {
  const { read, busy } = props
  const radiusD = displayOf(read(RADIUS))
  const fromShorthand = parseRadius(radiusD.value)
  const write = (prop: string) => ({
    onLive: (next: string) => {
      const t = next.trim()
      if (t) { const { value, important } = parseImportant(t); props.liveSetProp(prop, value, important) }
    },
    onCommit: (next: string) => {
      const t = next.trim()
      if (!t) { props.clearProp(prop); return }
      const { value, important } = parseImportant(t)
      props.setProp(prop, value, important)
    },
  })
  return (
    <>
      <div className="embed-editor_size-row">
        {/* This label belongs to the field beside it — the `border-radius` shorthand
            and nothing else; each corner glyph below owns its own longhand. */}
        <PropLabel label="Radius" prop={RADIUS} read={read} busy={busy} clearProp={props.clearProp} onProvenance={props.onProvenance} onSelectSelector={props.onSelectSelector} />
        <div className="embed-editor_radius-head">
          <LiveInput
            value={radiusD.present ? joinImportant(radiusD.value, radiusD.important) : ''}
            busy={busy}
            ariaLabel="Border radius"
            prop={RADIUS}
            {...write(RADIUS)}
          />
        </div>
      </div>
      <div className="embed-editor_radius-grid">
        {CORNERS.map((c) => {
          const d = displayOf(read(c.prop))
          return (
            <div className="embed-editor_radius-corner" key={c.prop}>
              {/* The corner glyph IS the label: blue when the picked selector sets this
                  corner, orange when another does, dim when it only inherits the
                  shorthand. Its menu clears just this corner. */}
              <PropLabel
                label={<><CornerIcon corner={c.corner} /><span className="u-sr-only">{c.name} radius</span></>}
                prop={c.prop}
                className="embed-editor_radius-corner-label"
                read={read}
                busy={busy}
                clearProp={props.clearProp}
                onProvenance={props.onProvenance}
                onSelectSelector={props.onSelectSelector}
              />
              <LiveInput
                value={d.present ? joinImportant(d.value, d.important) : ''}
                busy={busy}
                ariaLabel={`${c.name} radius`}
                placeholder={fromShorthand[c.corner] || '0'}
                prop={c.prop}
                {...write(c.prop)}
              />
            </div>
          )
        })}
      </div>
    </>
  )
}

// ─────────────────────────── Border side + style/width/color ───────────────────────────

const SIDES = ['all', 'top', 'right', 'bottom', 'left'] as const
type Side = (typeof SIDES)[number]
type Facet = 'style' | 'width' | 'color'
const EDGES = ['top', 'right', 'bottom', 'left'] as const

// Props the label clears — for 'all', all four edges plus any leftover shorthand.
const facetClear = (facet: Facet, side: Side): string[] =>
  side === 'all' ? [`border-${facet}`, ...EDGES.map((s) => `border-${s}-${facet}`)] : [`border-${side}-${facet}`]
// Representative property to read / label. A single side owns its edge longhand;
// "all" owns only the border facet shorthand. It must not borrow a side value — doing
// so makes the center selector show (and edit) Bottom when only Bottom is configured.
function facetRead(facet: Facet, side: Side, read: Read): { d: Display; prop: string } {
  const prop = side === 'all' ? `border-${facet}` : `border-${side}-${facet}`
  return { d: displayOf(read(prop)), prop }
}
const facetExternal = (d: Display) => (d.present ? (d.important ? `${d.value} !important` : d.value) : '')
function facetWrite(facet: Facet, side: Side, props: Props) {
  return (next: string, live: boolean) => {
    const trimmed = next.trim()
    if (!trimmed) { if (!live) props.clearProp(facetClear(facet, side)); return }
    const { value, important } = parseImportant(trimmed)
    const set = live ? props.liveSetProp : props.setProp
    if (side === 'all') {
      // Write the SINGLE `border-<facet>` shorthand — not the four edge longhands.
      // Webflow groups the sides, so setting them one at a time makes it drop/flash
      // the others (the read/write thrash the radius control avoids by writing one
      // `border-radius`). One property → one native write → no flicker.
      set(`border-${facet}`, value, important)
      // On commit, drop any stray per-side longhands so the shorthand stays the source
      // — but only when some exist, so a plain "all" edit stays a single write.
      if (!live) {
        const strays = EDGES.map((s) => `border-${s}-${facet}`).filter((p) => displayOf(props.read(p)).present)
        if (strays.length) props.clearProp(strays)
      }
    } else {
      set(`border-${side}-${facet}`, value, important)
    }
  }
}

// A blue edge means the picked selector actually sets that side. Keep this separate
// from `side` (the neutral raised button), which only says which side's fields are
// currently open. This lets Bottom remain visibly applied while All is being viewed.
function appliedBorderSides(read: Read): Set<Side> {
  const applied = new Set<Side>()
  const owns = (prop: string) => displayOf(read(prop)).isSelected
  if (['border', 'border-style', 'border-width', 'border-color'].some(owns)) applied.add('all')
  for (const side of EDGES) {
    if ([`border-${side}`, `border-${side}-style`, `border-${side}-width`, `border-${side}-color`].some(owns)) {
      applied.add(side)
    }
  }
  return applied
}

function SideSelector({ side, applied, onPick }: { side: Side; applied: ReadonlySet<Side>; onPick: (s: Side) => void }) {
  const btn = (s: Side, label: string) => (
    <button
      type="button"
      className={`embed-editor_border-side is-${s} ${side === s ? 'is-active' : ''} ${applied.has(s) ? 'is-applied' : ''}`}
      aria-pressed={side === s}
      aria-label={s === 'all' ? 'All borders' : `${label} border`}
      onClick={() => onPick(s)}
    >
      <span className="embed-editor_border-side-mark" />
    </button>
  )
  return (
    <div className="embed-editor_border-sides" role="group" aria-label="Border side">
      {btn('top', 'Top')}
      <div className="embed-editor_border-sides-mid">
        {btn('left', 'Left')}
        {btn('all', 'All')}
        {btn('right', 'Right')}
      </div>
      {btn('bottom', 'Bottom')}
    </div>
  )
}

const STYLE_OPTIONS: ReadonlyArray<SegmentedOption<string>> = [
  { value: 'none', label: '✕', ariaLabel: 'None' },
  { value: 'solid', label: <span className="embed-editor_border-style-line is-solid" />, ariaLabel: 'Solid' },
  { value: 'dashed', label: <span className="embed-editor_border-style-line is-dashed" />, ariaLabel: 'Dashed' },
  { value: 'dotted', label: <span className="embed-editor_border-style-line is-dotted" />, ariaLabel: 'Dotted' },
]
const STYLE_VALUES = new Set(STYLE_OPTIONS.map((o) => o.value))

function MenuItem({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <button type="button" role="menuitemradio" aria-checked={selected} className={`u-segmented-menu-item${selected ? ' is-selected' : ''}`} onClick={onClick}>
      {label}
    </button>
  )
}

// The border-style segmented bar (None / Solid / Dashed / Dotted) + a chevron menu
// whose Custom item enters a free-value mode (double / groove / var()…) and offers
// the presets to switch back — mirroring the Display / Float / Clear controls. Writes
// go through the side-aware `write` (which handles the `border-style` shorthand for
// "all" vs a per-side longhand).
function StyleControl({ value, prop, busy, write, clear }: {
  value: string
  /** The property this bar edits (side-aware) — its computed value highlights an
   *  unset control, so an inherited or UA style shows instead of an empty bar. */
  prop: string
  busy: boolean
  write: (value: string, live: boolean) => void
  clear: () => void
}) {
  const lower = value.trim().toLowerCase()
  // Unset → what the page draws: its computed border style, or `none` (the initial
  // value) when there's no canvas to ask.
  const shown = useHighlight(lower, prop, STYLE_OPTIONS.map((o) => o.value), 'none')
  const customMode = !!lower && !STYLE_VALUES.has(lower)
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const wantFocus = useRef(false)
  const [draft, setDraft] = useState('')
  const focused = useRef(false)
  const buttonsRef = useRef<Array<HTMLButtonElement | null>>([])
  const [indicator, setIndicator] = useState<{ x: number; width: number } | null>(null)
  const [animated, setAnimated] = useState(false)

  const selectedIndex = customMode ? -1 : STYLE_OPTIONS.findIndex(o => o.value === shown)

  useLayoutEffect(() => {
    const root = rootRef.current
    const button = selectedIndex >= 0 ? buttonsRef.current[selectedIndex] : null
    if (!root || !button) { setIndicator(null); return }
    const measure = () => setIndicator({ x: button.offsetLeft, width: button.offsetWidth })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    observer.observe(button)
    return () => observer.disconnect()
  }, [selectedIndex])

  useEffect(() => {
    const id = window.requestAnimationFrame(() => setAnimated(true))
    return () => window.cancelAnimationFrame(id)
  }, [])

  useEffect(() => {
    if (!open) return
    // eslint-disable-next-line local/no-unvalidated-assertion
    const onDown = (event: MouseEvent) => { if (!rootRef.current?.contains(event.target as Node)) setOpen(false) }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey) // widget-local: Escape closes the border-style menu.
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])
  useEffect(() => { if (customMode && !focused.current) setDraft(value) }, [customMode, value])
  useEffect(() => {
    if (customMode && wantFocus.current && !busy) { wantFocus.current = false; inputRef.current?.focus(); inputRef.current?.select() }
  }, [customMode, busy])

  const pick = (next: string) => { setOpen(false); if (next !== lower) write(next, false) }
  const enterCustom = () => { setOpen(false); wantFocus.current = true; write('unset', false) }
  const commitCustom = () => {
    const trimmed = draft.trim()
    if (!trimmed) { clear(); return }
    const { value: v, important } = parseImportant(trimmed)
    write(important ? `${v} !important` : v, false)
  }

  return (
    <div ref={rootRef} className={`u-segmented embed-editor_border-style${customMode ? ' is-custom' : ''}`} role={customMode ? 'group' : 'radiogroup'} aria-label="Border style">
      <span
        className={`u-segmented-indicator${animated ? ' is-animated' : ''}`}
        aria-hidden="true"
        style={indicator ? { transform: `translateX(${indicator.x}px)`, width: `${indicator.width}px` } : { opacity: 0 }}
      />
      {customMode ? (
        <VariableConnect ariaLabel="Connect border style to a variable" disabled={busy} prop="border-style" onPick={(binding) => write(binding, false)}>
        <input
          ref={inputRef}
          className="u-segmented-input"
          value={draft}
          placeholder="custom value"
          spellCheck={false}
          disabled={busy}
          onChange={(event) => { setDraft(event.target.value); const t = event.target.value.trim(); if (t) write(t, true) }}
          onFocus={() => { focused.current = true }}
          onBlur={() => { focused.current = false; commitCustom() }}
          onKeyDown={(event) => { if (event.key === 'Enter') commitInPlace(event.currentTarget) }}
          aria-label="Border style value"
        />
        </VariableConnect>
      ) : (
        STYLE_OPTIONS.map((seg, index) => (
          <button
            key={seg.value}
            ref={(el) => { buttonsRef.current[index] = el }}
            type="button"
            role="radio"
            aria-checked={shown === seg.value}
            className={`u-segmented-button${shown === seg.value ? ' is-selected' : ''}`}
            disabled={busy}
            title={seg.ariaLabel}
            aria-label={seg.ariaLabel}
            onClick={() => pick(seg.value)}
          >
            {seg.label}
          </button>
        ))
      )}
      <button
        type="button"
        className="u-segmented-arrow"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More border style options"
        disabled={busy}
        onClick={() => setOpen((v) => !v)}
      >
        <ChevronDownIcon />
      </button>
      {open ? (
        <div className="u-segmented-menu" role="menu">
          {customMode
            ? STYLE_OPTIONS.map((seg) => <MenuItem key={seg.value} label={seg.ariaLabel ?? seg.value} selected={shown === seg.value} onClick={() => pick(seg.value)} />)
            : <MenuItem label="Custom" selected={false} onClick={enterCustom} />}
        </div>
      ) : null}
    </div>
  )
}

export function ColorVariableInput({
  value,
  swatchValue = value,
  busy,
  ariaLabel,
  prop = 'color',
  onLive,
  onCommit,
  onVariablePick,
}: {
  value: string
  swatchValue?: string
  busy: boolean
  ariaLabel: string
  prop?: string
  onLive: (value: string) => void
  onCommit: (value: string) => void
  onVariablePick?: (binding: string) => void
}) {
  // A live drag writes to the canvas, not to the model this field reads — so the
  // value it emitted is what both show until the model catches up.
  const [shown, noteLive] = useLiveColor(value)
  return (
    <div className="embed-editor_border-color">
      <ColorSwatch
        value={stripImportant(shown === value ? swatchValue : shown)}
        busy={busy}
        ariaLabel={ariaLabel}
        onChange={(color, live) => {
          noteLive(live ? color : null)
          if (live) onLive(color)
          else onCommit(color)
        }}
      />
      <LiveInput
        value={shown}
        busy={busy}
        ariaLabel={ariaLabel}
        placeholder="black"
        prop={prop}
        onLive={onLive}
        onCommit={onCommit}
        onVariablePick={onVariablePick}
      />
    </div>
  )
}

function ColorField({ side, props }: { side: Side; props: Props }) {
  const value = facetExternal(facetRead('color', side, props.read).d)
  const write = facetWrite('color', side, props)
  return (
    <ColorVariableInput
      value={value}
      busy={props.busy}
      ariaLabel={`${side} border color`}
      prop="border-color"
      onLive={(next) => write(next, true)}
      onCommit={(next) => write(next, false)}
    />
  )
}

function BorderControl(props: Props) {
  const { busy } = props
  const [side, setSide] = useState<Side>('all')
  const applied = appliedBorderSides(props.read)
  const styleF = facetRead('style', side, props.read)
  const widthF = facetRead('width', side, props.read)
  const colorF = facetRead('color', side, props.read)
  const writeStyle = facetWrite('style', side, props)
  const writeWidth = facetWrite('width', side, props)

  return (
    <div className="embed-editor_border-body">
      <SideSelector side={side} applied={applied} onPick={setSide} />
      <div className="embed-editor_border-fields">
        <div className="embed-editor_size-row">
          <PropLabel label="Style" prop={styleF.prop} clearProps={facetClear('style', side)} {...props} />
          <StyleControl
            value={styleF.d.present ? styleF.d.value.trim() : ''}
            prop={styleF.prop}
            busy={busy}
            write={writeStyle}
            clear={() => props.clearProp(facetClear('style', side))}
          />
        </div>
        <div className="embed-editor_size-row">
          <PropLabel label="Width" prop={widthF.prop} clearProps={facetClear('width', side)} {...props} />
          <LiveInput value={facetExternal(widthF.d)} busy={busy} ariaLabel={`${side} border width`} prop="border-width" onLive={(v) => writeWidth(v, true)} onCommit={(v) => writeWidth(v, false)} />
        </div>
        <div className="embed-editor_size-row">
          <PropLabel label="Color" prop={colorF.prop} clearProps={facetClear('color', side)} {...props} />
          <ColorField side={side} props={props} />
        </div>
      </div>
    </div>
  )
}

export default function BordersSection() {
  const props: Props = useStylePanelContext()
  return (
    <div className="embed-editor_borders">
      <RadiusControl {...props} />
      <hr className="u-divider" />
      <div className="embed-editor_border-heading">Borders</div>
      <BorderControl {...props} />
    </div>
  )
}

StyleSectionRegistry.register({
  id: 'borders',
  priority: 80,
  component: BordersSection,
  visibleFor: () => true,
})
