import { useState } from 'react'
import type { ReactNode } from 'react'
import { ChevronRightIcon } from '../../primitives/icons/index.ts'
import FieldLabel from './components/FieldLabel'
import { PropertyLabelTip, ProvenanceLabel, orangeProvenanceNote } from './components/PropertyLabelTip'
import Select, { type SelectOption } from '../../primitives/ui/Select'
import SegmentedControl, { type SegmentedFieldOption } from '../../primitives/ui/SegmentedControl'
import DisplayControl from './DisplayControl'
import DirectionControl from './DirectionControl'
import AlignControl from './AlignControl'
import GapControl from './GapControl'
import GridControls from './GridControls'
import { GroupLabel } from './TypographySection'
import ProvenanceList from './ProvenanceList'
import { useHighlight } from './lib/computed-style'
import type { ResolvedProp } from './lib/resolved'
import { overrideOf } from './lib/overridden-by'
import { OverrideNote } from './OverrideNote'
import { useStylePanelContext } from './StylePanelContext'
import { StyleSectionRegistry } from './StyleSectionRegistry'

// Layout props owned by dedicated controls — kept out of the generic fall-through rows.
// Gap covers all three spellings: the modern longhands, the legacy `grid-*` aliases, and the shorthand.
export const LAYOUT_CONTROL_PROPS = new Set([
  'display', 'vertical-align', 'flex-flow', 'flex-direction', 'flex-wrap',
  'gap', 'row-gap', 'column-gap', 'grid-gap', 'grid-row-gap', 'grid-column-gap',
])

// The flex Align control X/Y dropdowns write these — kept out of generic fall-through rows.
export const ALIGN_PROPS = new Set(['justify-content', 'align-items'])

// Grid props owned by the dedicated GridControls block — kept out of generic fall-through rows.
export const GRID_CONTROL_PROPS = new Set([
  'grid-template-columns', 'grid-template-rows', 'grid-template-areas',
  'grid-auto-flow', 'grid-auto-columns', 'grid-auto-rows',
  'justify-items', 'align-items', 'justify-content', 'align-content',
])

// All common display values for the computed-style query — broader than DisplayControl's four
// segments so we accurately reflect what the page renders as when no authored value is declared.
const DISPLAY_COMPUTED_VALUES = ['block', 'flex', 'grid', 'inline', 'none', 'contents', 'inline-block', 'inline-flex', 'inline-grid'] as const

// The effective (winner, else selected) value of a resolved prop, lowercased.
function effectiveValue(resolved: ResolvedProp | undefined): string {
  if (!resolved) return ''
  const v = resolved.source === 'selected' && resolved.selectedValue ? resolved.selectedValue.value : resolved.winner.value
  return v.trim().toLowerCase()
}

// The effective raw value + !important flag (not lowercased) — for free-value fields.
function rawEffective(resolved: ResolvedProp | undefined): { value: string; important: boolean } {
  if (!resolved) return { value: '', important: false }
  const src = resolved.source === 'selected' && resolved.selectedValue ? resolved.selectedValue : resolved.winner
  return { value: src.value, important: src.important }
}

// Which layout-mode disclosure a Display value implies. `grid` wins over `inline` for
// `inline-grid`, `flex` over `inline` for `inline-flex`; a custom value matches by substring.
function layoutMode(display: string): 'grid' | 'flex' | 'inline' | null {
  const v = display.toLowerCase()
  if (v.includes('grid')) return 'grid'
  if (v.includes('flex')) return 'flex'
  if (v.includes('inline')) return 'inline'
  return null
}

// A collapsible disclosure: a full-width header whose chevron rotates open to reveal its rows.
function LayoutDisclosure({ label, open, onToggle, children }: {
  label: string; open: boolean; onToggle: () => void; children: ReactNode
}) {
  return (
    <div className={`embed-editor_disclosure ${open ? 'is-open' : ''}`}>
      <button type="button" className="embed-editor_disclosure-btn" aria-expanded={open} onClick={onToggle}>
        <span className={`embed-editor_disclosure-arrow ${open ? 'is-open' : ''}`} aria-hidden="true"><ChevronRightIcon /></span>
        <span className="embed-editor_disclosure-label">{label}</span>
      </button>
      {open ? <div className="embed-editor_disclosure-body">{children}</div> : null}
    </div>
  )
}

const VALIGN_OPTIONS: readonly SelectOption<string>[] = [
  { value: 'baseline', label: 'Baseline' },
  { value: 'sub', label: 'Sub' },
  { value: 'super', label: 'Super' },
  { value: 'top', label: 'Top' },
  { value: 'text-top', label: 'Text top' },
  { value: 'middle', label: 'Middle' },
  { value: 'bottom', label: 'Bottom' },
  { value: 'text-bottom', label: 'Text bottom' },
]
const VALIGN_VALUES = new Set(VALIGN_OPTIONS.map((option) => option.value))
const VALIGN_DISPLAYS = new Set(['inline', 'inline-block', 'inline-flex', 'inline-grid', 'inline-table', 'table-cell'])

function VerticalAlignRow({ resolved, dimmed, busy, setProp, clearProp, onProvenance, onSelectSelector }: {
  resolved: ResolvedProp | undefined
  dimmed: boolean
  busy: boolean
  setProp: (prop: string, value: string, important: boolean) => void
  clearProp: (prop: string | string[]) => void
  onProvenance: (prop: string, anchor: DOMRect) => void
  onSelectSelector: (selector: string, prop?: string) => void
}) {
  const prop = 'vertical-align'
  const isSelected = resolved?.source === 'selected'
  const src = resolved ? (isSelected && resolved.selectedValue ? resolved.selectedValue : resolved.winner) : null
  const raw = src ? src.value.trim() : ''
  const matched = VALIGN_VALUES.has(raw.toLowerCase()) ? raw.toLowerCase() : undefined
  const overridden = overrideOf(resolved)

  const options: SelectOption<string>[] = matched == null && raw
    ? [...VALIGN_OPTIONS, { value: raw, label: raw }]
    : [...VALIGN_OPTIONS]

  return (
    <div
      className={`embed-editor_size-row ${dimmed ? 'is-inactive' : ''}`}
      title={dimmed ? 'Align Y applies when Display is inline or table-cell' : undefined}
    >
      {!resolved ? (
        <FieldLabel className="embed-editor_size-label" active={false} disabled={busy} onReset={() => {}} tooltip={<PropertyLabelTip props={[prop]} />} responsiveProps={[prop]}>Align Y</FieldLabel>
      ) : isSelected ? (
        <FieldLabel
          className={`embed-editor_size-label ${overridden ? 'is-overridden' : ''}`}
          active
          disabled={busy}
          onReset={() => clearProp(prop)}
          resetLabel="Remove property"
          tooltip={<PropertyLabelTip props={[prop]} />}
          title={overridden?.label}
          responsiveProps={[prop]}
          menuNote={(close) => <><OverrideNote override={overridden} onSelect={(sel) => { onSelectSelector(sel, prop); close() }} /><ProvenanceList contributors={resolved.contributors} prop={prop} onSelect={(sel, p) => { onSelectSelector(sel, p); close() }} /></>}
        >
          Align Y
        </FieldLabel>
      ) : (
        <ProvenanceLabel
          label="Align Y"
          props={[prop]}
          busy={busy}
          onProvenance={onProvenance}
          contributors={resolved.contributors}
          note={orangeProvenanceNote(
            resolved.contributors,
            `Set by ${resolved.winner.selectorText} — click to see all selectors`,
          )}
        />
      )}
      <Select
        value={matched ?? (raw || 'baseline')}
        options={options}
        onChange={(value) => setProp(prop, value, false)}
        ariaLabel="Align Y"
        disabled={busy}
      />
    </div>
  )
}

function DisplayRow({ resolved, busy, setProp, clearProp, onProvenance, onSelectSelector }: {
  resolved: ResolvedProp | undefined
  busy: boolean
  setProp: (prop: string, value: string, important: boolean) => void
  clearProp: (prop: string | string[]) => void
  onProvenance: (prop: string, anchor: DOMRect) => void
  onSelectSelector: (selector: string, prop?: string) => void
}) {
  const isSelected = resolved?.source === 'selected'
  const shown = useHighlight('', resolved ? '' : 'display', DISPLAY_COMPUTED_VALUES, 'block')
  const current = resolved
    ? (isSelected && resolved.selectedValue ? resolved.selectedValue : { value: resolved.winner.value, important: resolved.winner.important })
    : { value: shown, important: false }
  return (
    <div className="embed-editor_size-row">
      {!resolved ? (
        <FieldLabel className="embed-editor_size-label" active={false} disabled={busy} onReset={() => {}} tooltip={<PropertyLabelTip props={['display']} />} responsiveProps={['display']}>Display</FieldLabel>
      ) : isSelected ? (
        <FieldLabel
          className="embed-editor_size-label"
          active
          disabled={busy}
          onReset={() => clearProp('display')}
          resetLabel="Remove property"
          tooltip={<PropertyLabelTip props={['display']} />}
          responsiveProps={['display']}
          menuNote={(close) => <ProvenanceList contributors={resolved.contributors} prop="display" onSelect={(sel, p) => { onSelectSelector(sel, p); close() }} />}
        >
          Display
        </FieldLabel>
      ) : (
        <ProvenanceLabel
          label="Display"
          props={['display']}
          busy={busy}
          onProvenance={onProvenance}
          contributors={resolved.contributors}
          note={orangeProvenanceNote(
            resolved.contributors,
            `Set by ${resolved.winner.selectorText} — click to see all selectors`,
          )}
        />
      )}
      <DisplayControl value={current.value} important={current.important} busy={busy} onCommit={(value, important) => setProp('display', value, important)} />
    </div>
  )
}

type FlexRowProps = {
  read: (prop: string) => ResolvedProp | undefined
  busy: boolean
  setProp: (prop: string, value: string, important: boolean) => void
  clearProp: (prop: string | string[]) => void
  onProvenance: (prop: string, anchor: DOMRect) => void
  onSelectSelector: (selector: string, prop?: string) => void
}

const WRAP_OPTIONS: ReadonlyArray<SegmentedFieldOption> = [
  { value: 'nowrap',       label: 'None', menuLabel: 'No wrap',      ariaLabel: 'No wrap'      },
  { value: 'wrap',         label: 'Wrap', menuLabel: 'Wrap',         ariaLabel: 'Wrap'         },
  { value: 'wrap-reverse', label: 'Rev',  menuLabel: 'Wrap reverse', ariaLabel: 'Wrap reverse' },
]

function DirectionRow({ read, busy, setProp, clearProp, onProvenance, onSelectSelector }: FlexRowProps) {
  const dir = rawEffective(read('flex-direction'))
  const wrap = rawEffective(read('flex-wrap'))
  const wrapResolved = useHighlight(wrap.value.trim().toLowerCase(), 'flex-wrap', WRAP_OPTIONS.map((option) => option.value), 'nowrap')
  return (
    <>
      <div className="embed-editor_size-row">
        <GroupLabel
          label="Direction"
          props={['flex-flow', 'flex-direction']}
          read={read}
          busy={busy}
          onClear={() => clearProp(['flex-flow', 'flex-direction'])}
          onProvenance={onProvenance}
          onSelectSelector={onSelectSelector}
        />
        <DirectionControl
          value={dir.value}
          important={dir.important}
          busy={busy}
          onCommit={(value, important) => setProp('flex-direction', value, important)}
        />
      </div>
      <div className="embed-editor_size-row">
        <GroupLabel
          label="Wrap"
          props={['flex-flow', 'flex-wrap']}
          read={read}
          busy={busy}
          onClear={() => clearProp(['flex-flow', 'flex-wrap'])}
          onProvenance={onProvenance}
          onSelectSelector={onSelectSelector}
        />
        <SegmentedControl
          variant="field"
          options={WRAP_OPTIONS}
          value={wrap.value}
          resolvedValue={wrapResolved}
          important={wrap.important}
          prop="flex-wrap"
          fallback="nowrap"
          busy={busy}
          ariaLabel="Flex wrap"
          onCommit={(value, important) => setProp('flex-wrap', value, important)}
        />
      </div>
    </>
  )
}

function AlignRow({ read, busy, setProp, clearProp, liveSetProp, onProvenance, onSelectSelector }: {
  read: (prop: string) => ResolvedProp | undefined
  busy: boolean
  setProp: (prop: string, value: string, important: boolean) => void
  clearProp: (prop: string | string[]) => void
  liveSetProp: (prop: string, value: string | null, important: boolean) => void
  onProvenance: (prop: string, anchor: DOMRect) => void
  onSelectSelector: (selector: string, prop?: string) => void
}) {
  const flexDirValue = effectiveValue(read('flex-direction')) || effectiveValue(read('flex-flow'))
  const column = flexDirValue.includes('column')
  return (
    <div className="embed-editor_size-row embed-editor_align-row">
      <FieldLabel className="embed-editor_size-label" active={false} disabled={busy} onReset={() => {}} tooltip={<PropertyLabelTip props={['justify-content', 'align-items']} />} responsiveProps={['justify-content', 'align-items']}>Align</FieldLabel>
      <AlignControl
        justify={effectiveValue(read('justify-content'))}
        align={effectiveValue(read('align-items'))}
        column={column}
        busy={busy}
        read={read}
        onSet={(prop, value) => setProp(prop, value, false)}
        onLive={(prop, value) => liveSetProp(prop, value, false)}
        onClear={(prop) => clearProp(prop)}
        onProvenance={onProvenance}
        onSelectSelector={onSelectSelector}
      />
    </div>
  )
}

// Flex / Grid / Inline settings as collapsible disclosures. All three always render
// (nothing is hidden by Display); changing Display auto-opens the matching one and
// closes the others, while each stays hand-toggleable between Display changes.
function LayoutModeSections() {
  const { read, busy, setProp, clearProp, liveSetProp, onProvenance, onSelectSelector, activeSelector } = useStylePanelContext()
  const display = effectiveValue(read('display'))
  const mode = layoutMode(display)
  const [open, setOpen] = useState({ flex: mode === 'flex', grid: mode === 'grid', inline: mode === 'inline' })
  const [seenMode, setSeenMode] = useState(mode)
  if (seenMode !== mode) {
    setSeenMode(mode)
    setOpen({ flex: mode === 'flex', grid: mode === 'grid', inline: mode === 'inline' })
  }
  const toggle = (key: 'flex' | 'grid' | 'inline') => setOpen((o) => ({ ...o, [key]: !o[key] }))
  const hasGridGap = ['row-gap', 'column-gap', 'grid-row-gap', 'grid-column-gap', 'gap']
    .some((prop) => read(prop) != null)
  return (
    <>
      <LayoutDisclosure label="Flex settings" open={open.flex} onToggle={() => toggle('flex')}>
        <DirectionRow read={read} busy={busy} setProp={setProp} clearProp={clearProp} onProvenance={onProvenance} onSelectSelector={onSelectSelector} />
        <AlignRow read={read} busy={busy} setProp={setProp} clearProp={clearProp} liveSetProp={liveSetProp} onProvenance={onProvenance} onSelectSelector={onSelectSelector} />
      </LayoutDisclosure>
      <LayoutDisclosure label="Grid settings" open={open.grid} onToggle={() => toggle('grid')}>
        <GridControls read={read} busy={busy} setProp={setProp} clearProp={clearProp} liveSetProp={liveSetProp} onProvenance={onProvenance} onSelectSelector={onSelectSelector} />
      </LayoutDisclosure>
      <GapControl
        key={activeSelector}
        show={mode === 'flex' || mode === 'grid' || hasGridGap}
        read={read} busy={busy} setProp={setProp} clearProp={clearProp} liveSetProp={liveSetProp}
        onProvenance={onProvenance} onSelectSelector={onSelectSelector}
      />
      <LayoutDisclosure label="Inline settings" open={open.inline} onToggle={() => toggle('inline')}>
        <VerticalAlignRow
          resolved={read('vertical-align')}
          dimmed={!VALIGN_DISPLAYS.has(display || 'block')}
          busy={busy} setProp={setProp} clearProp={clearProp}
          onProvenance={onProvenance} onSelectSelector={onSelectSelector}
        />
      </LayoutDisclosure>
    </>
  )
}

export default function LayoutSection() {
  const { read, busy, setProp, clearProp, onProvenance, onSelectSelector } = useStylePanelContext()
  return (
    <>
      <DisplayRow
        resolved={read('display')}
        busy={busy}
        setProp={setProp}
        clearProp={clearProp}
        onProvenance={onProvenance}
        onSelectSelector={onSelectSelector}
      />
      <LayoutModeSections />
    </>
  )
}

StyleSectionRegistry.register({
  id: 'layout',
  priority: 30,
  component: LayoutSection,
  visibleFor: () => true,
  controlledProps: new Set([...LAYOUT_CONTROL_PROPS, ...ALIGN_PROPS, ...GRID_CONTROL_PROPS]),
})
