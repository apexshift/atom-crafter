import { useState } from 'react'
import type { ReactNode } from 'react'
import Button from '../../primitives/ui/Button'
import { AxisSwitchIcon, LinkAllIcon, LinkOppositeIcon } from '../../primitives/icons/index.ts'
import LiveInput from './components/LiveInput'
import FieldLabel from './components/FieldLabel'
import { PropertyLabelTip, ProvenanceLabel } from './components/PropertyLabelTip'
import ProvenanceList from './ProvenanceList'
import { useStylePanelContext } from './StylePanelContext'
import { StyleSectionRegistry } from './StyleSectionRegistry'
import type { Contributor, ResolvedProp } from './lib/resolved'
import {
  axisMigration,
  inferSpacingAxisMode,
  inferSpacingLinkMode,
  linkedSides,
  planLinkedWrite,
  spacingProp,
  spacingSideLabel,
  type SpacingAxisMode,
  type SpacingKind,
  type SpacingLinkMode,
  type SpacingSide,
  type SpacingSideValue,
} from './lib/spacing-link'

// Bricks-style spacing grid: Margin and Padding each get a labelled group with
// top / left+right / bottom fields, link toggles, a physical↔logical switch,
// and the same blue / orange / magenta honesty chrome as Size and Borders.

type SetProp = (prop: string | string[], value: string, important: boolean) => void
type ClearProp = (prop: string | string[]) => void
type PatchProps = (
  sets: ReadonlyArray<{ prop: string; value: string; important: boolean }>,
  clear?: readonly string[],
) => void
type LiveSetProp = (
  prop: string | string[],
  value: string | null,
  important: boolean,
  clear?: readonly string[],
) => void
type Read = (prop: string) => ResolvedProp | undefined

type Display = {
  present: boolean
  isSelected: boolean
  overridden: boolean
  winnerSelector: string
  value: string
  important: boolean
}

function parseImportant(input: string): { value: string; important: boolean } {
  const match = input.match(/!\s*important\s*$/i)
  if (match) return { value: input.slice(0, match.index).trim(), important: true }
  return { value: input.trim(), important: false }
}

function displayOf(resolved: ResolvedProp | undefined): Display {
  if (!resolved) return { present: false, isSelected: false, overridden: false, winnerSelector: '', value: '', important: false }
  const isSelected = resolved.source === 'selected'
  const source = isSelected && resolved.selectedValue ? resolved.selectedValue : resolved.winner
  return {
    present: true,
    isSelected,
    overridden: resolved.overridden,
    winnerSelector: resolved.winner.selectorText,
    value: source.value,
    important: source.important,
  }
}

function sideEntry(read: Read, prop: string): SpacingSideValue {
  const d = displayOf(read(prop))
  return d.present
    ? { value: d.value.trim(), important: d.important }
    : { value: '', important: false }
}

function readSideEntries(read: Read, kind: SpacingKind, axis: SpacingAxisMode): Record<SpacingSide, SpacingSideValue> {
  return {
    top: sideEntry(read, spacingProp(kind, 'top', axis)),
    right: sideEntry(read, spacingProp(kind, 'right', axis)),
    bottom: sideEntry(read, spacingProp(kind, 'bottom', axis)),
    left: sideEntry(read, spacingProp(kind, 'left', axis)),
  }
}

function sideStrings(entries: Record<SpacingSide, SpacingSideValue>): Record<SpacingSide, string> {
  return {
    top: entries.top.value,
    right: entries.right.value,
    bottom: entries.bottom.value,
    left: entries.left.value,
  }
}

function OverrideNote({ selector, onSelect }: { selector: string; onSelect: () => void }) {
  return (
    <div className="embed-editor_override-note">
      <span>Overridden by a more specific selector:</span>
      <button type="button" className="embed-editor_override-note-sel" title="Select this selector" onClick={onSelect}>{selector}</button>
    </div>
  )
}

function SideLabel({
  label,
  prop,
  clearProps,
  d,
  contributors,
  busy,
  onClear,
  onProvenance,
  onSelectSelector,
}: {
  label: ReactNode
  prop: string
  clearProps: string[]
  d: Display
  contributors: Contributor[]
  busy: boolean
  onClear: () => void
  onProvenance: (prop: string, anchor: DOMRect) => void
  onSelectSelector: (selector: string, prop?: string) => void
}) {
  if (d.present && !d.isSelected) {
    return (
      <ProvenanceLabel
        label={label}
        props={clearProps}
        className="embed-editor_size-label embed-editor_spacing-side-label"
        anchorProp={prop}
        busy={busy}
        onProvenance={onProvenance}
        contributors={contributors}
      />
    )
  }
  return (
    <FieldLabel
      className={`embed-editor_size-label embed-editor_spacing-side-label ${d.overridden ? 'is-overridden' : ''}`}
      active={d.isSelected}
      disabled={busy}
      onReset={onClear}
      resetLabel="Clear"
      tooltip={<PropertyLabelTip props={clearProps} />}
      title={d.overridden ? `Overridden by ${d.winnerSelector}` : undefined}
      responsiveProps={clearProps}
      menuNote={(close) => (
        <>
          {d.overridden ? (
            <OverrideNote
              selector={d.winnerSelector}
              onSelect={() => { onSelectSelector(d.winnerSelector, prop); close() }}
            />
          ) : null}
          <ProvenanceList
            contributors={contributors}
            prop={prop}
            onSelect={(sel, p) => { onSelectSelector(sel, p); close() }}
          />
        </>
      )}
    >
      {label}
    </FieldLabel>
  )
}

function SpacingGroup({
  kind,
  read,
  busy,
  setProp,
  clearProp,
  patchProps,
  liveSetProp,
  onProvenance,
  onSelectSelector,
}: {
  kind: SpacingKind
  read: Read
  busy: boolean
  setProp: SetProp
  clearProp: ClearProp
  patchProps: PatchProps
  liveSetProp: LiveSetProp
  onProvenance: (prop: string, anchor: DOMRect) => void
  onSelectSelector: (selector: string, prop?: string) => void
}) {
  const physicalEntries = readSideEntries(read, kind, 'physical')
  const logicalEntries = readSideEntries(read, kind, 'logical')
  const physical = sideStrings(physicalEntries)
  const logical = sideStrings(logicalEntries)
  const inferredAxis = inferSpacingAxisMode(physical, logical)
  const [axisOverride, setAxisOverride] = useState<SpacingAxisMode | null>(null)
  const axis = axisOverride ?? inferredAxis

  const values = axis === 'physical' ? physical : logical
  const inferredLink = inferSpacingLinkMode(values)
  const [linkOverride, setLinkOverride] = useState<SpacingLinkMode | null>(null)
  const linkMode = linkOverride ?? inferredLink
  const label = kind === 'margin' ? 'Margin' : 'Padding'
  const min = kind === 'padding' ? 0 : undefined

  const currentEntries = () => readSideEntries(read, kind, axis)

  // Linked edits write optimised shorthands (`padding-inline`, `padding: 0 1rem`,
  // `padding: v`) and clear conflicting longhands in one patch.
  const applyPlan = (
    plan: ReturnType<typeof planLinkedWrite>,
    live: boolean,
  ) => {
    if (!plan.set.length) {
      if (!live && plan.clear.length) clearProp(plan.clear)
      return
    }
    if (live) {
      const first = plan.set[0]
      liveSetProp(
        plan.set.map((entry) => entry.prop),
        first.value,
        first.important,
        plan.clear,
      )
      return
    }
    patchProps(plan.set, plan.clear)
  }

  const writeSide = (side: SpacingSide, next: string, live: boolean) => {
    const trimmed = next.trim()
    const { value, important } = trimmed ? parseImportant(trimmed) : { value: '', important: false }
    applyPlan(
      planLinkedWrite(kind, axis, linkMode, side, value, important, currentEntries()),
      live,
    )
  }

  const setMode = (mode: SpacingLinkMode) => {
    if (linkMode === mode) {
      setLinkOverride('none')
      return
    }
    setLinkOverride(mode)
    const entries = currentEntries()
    const current = sideStrings(entries)
    if (mode === 'all') {
      const seed = current.top || current.right || current.bottom || current.left
      if (seed) {
        applyPlan(planLinkedWrite(kind, axis, 'all', 'top', seed, false, entries), false)
      }
      return
    }
    if (mode === 'opposite') {
      const synced: Record<SpacingSide, SpacingSideValue> = {
        top: { ...entries.top },
        right: { ...entries.right },
        bottom: { ...entries.bottom },
        left: { ...entries.left },
      }
      if (current.top || current.bottom) {
        const seed = current.top || current.bottom
        const important = entries.top.important || entries.bottom.important
        synced.top = { value: seed, important }
        synced.bottom = { value: seed, important }
      }
      if (current.left || current.right) {
        const seed = current.left || current.right
        const important = entries.left.important || entries.right.important
        synced.left = { value: seed, important }
        synced.right = { value: seed, important }
      }
      if (axis === 'physical') {
        const side: SpacingSide = (synced.left.value || synced.right.value) ? 'left' : 'top'
        const seed = synced[side].value
        if (seed) applyPlan(planLinkedWrite(kind, axis, 'opposite', side, seed, synced[side].important, synced), false)
        return
      }
      // Logical: one patch with both pair shorthands when both axes have values.
      const sets: { prop: string; value: string; important: boolean }[] = []
      const clear = new Set<string>()
      if (synced.top.value || synced.bottom.value) {
        const plan = planLinkedWrite(kind, axis, 'opposite', 'top', synced.top.value || synced.bottom.value, synced.top.important, synced)
        sets.push(...plan.set)
        plan.clear.forEach((prop) => clear.add(prop))
      }
      if (synced.left.value || synced.right.value) {
        const plan = planLinkedWrite(kind, axis, 'opposite', 'left', synced.left.value || synced.right.value, synced.left.important, synced)
        sets.push(...plan.set)
        plan.clear.forEach((prop) => clear.add(prop))
      }
      if (sets.length || clear.size) patchProps(sets, [...clear])
    }
  }

  const toggleAxis = () => {
    const next: SpacingAxisMode = axis === 'physical' ? 'logical' : 'physical'
    const fromEntries = axis === 'physical' ? physicalEntries : logicalEntries
    const { set, clear } = axisMigration(kind, axis, next, fromEntries)
    // Carry values across and drop the old axis — including pair shorthands
    // like `padding-inline` that opposite-link writes instead of longhands.
    if (set.length) patchProps(set, clear)
    setAxisOverride(next)
    setLinkOverride(null)
  }

  const field = (side: SpacingSide, className: string) => {
    const prop = spacingProp(kind, side, axis)
    // Prefer the side longhand for honesty; when only a shorthand is authored,
    // withBoxSides still surfaces the side through the resolved model.
    const resolved = read(prop)
    const d = displayOf(resolved)
    const shown = d.present ? (d.important ? `${d.value} !important` : d.value) : ''
    const tipProps = linkedSides(side, linkMode).map((s) => spacingProp(kind, s, axis))
    return (
      <div className={`embed-editor_spacing-cell ${className}`}>
        <SideLabel
          label={spacingSideLabel(side, axis)}
          prop={prop}
          clearProps={tipProps}
          d={d}
          contributors={resolved?.contributors ?? []}
          busy={busy}
          onClear={() => {
            const plan = planLinkedWrite(kind, axis, linkMode, side, '', false, currentEntries())
            clearProp(plan.clear.length ? plan.clear : tipProps)
          }}
          onProvenance={onProvenance}
          onSelectSelector={onSelectSelector}
        />
        <LiveInput
          wrapClassName="embed-editor_field embed-editor_spacing-field"
          value={shown}
          busy={busy}
          ariaLabel={`${label} ${spacingSideLabel(side, axis)}`}
          placeholder="0"
          prop={prop}
          min={min}
          onLive={(next) => writeSide(side, next, true)}
          onCommit={(next) => writeSide(side, next, false)}
        />
      </div>
    )
  }

  return (
    <div className="embed-editor_spacing-group">
      <div className="embed-editor_spacing-group-head">
        <span className="embed-editor_spacing-group-title">{label}</span>
        <div className="embed-editor_spacing-links">
          <Button
            className="embed-editor_spacing-link"
            icon={<AxisSwitchIcon />}
            active={axis === 'logical'}
            disabled={busy}
            aria-pressed={axis === 'logical'}
            aria-label={axis === 'logical' ? 'Using logical properties — switch to conventional' : 'Using conventional properties — switch to logical'}
            title={axis === 'logical' ? 'Logical properties (block/inline) — click for conventional' : 'Conventional properties (top/right/bottom/left) — click for logical'}
            onClick={toggleAxis}
          />
          <Button
            className="embed-editor_spacing-link"
            icon={<LinkOppositeIcon />}
            active={linkMode === 'opposite'}
            disabled={busy}
            aria-pressed={linkMode === 'opposite'}
            aria-label={`Link opposite ${label.toLowerCase()} sides`}
            title="Link opposite sides (top↔bottom, left↔right)"
            onClick={() => setMode('opposite')}
          />
          <Button
            className="embed-editor_spacing-link"
            icon={<LinkAllIcon />}
            active={linkMode === 'all'}
            disabled={busy}
            aria-pressed={linkMode === 'all'}
            aria-label={`Link all ${label.toLowerCase()} sides`}
            title="Link all sides"
            onClick={() => setMode('all')}
          />
        </div>
      </div>
      <div className="embed-editor_spacing-grid">
        {field('top', 'is-top')}
        {field('left', 'is-left')}
        {field('right', 'is-right')}
        {field('bottom', 'is-bottom')}
      </div>
    </div>
  )
}

export default function SpacingSection() {
  const { read, busy, setProp, clearProp, patchProps, liveSetProp, onProvenance, onSelectSelector } = useStylePanelContext()
  return (
    <div className="embed-editor_spacing-stack">
      <SpacingGroup
        kind="margin"
        read={read}
        busy={busy}
        setProp={setProp}
        clearProp={clearProp}
        patchProps={patchProps}
        liveSetProp={liveSetProp}
        onProvenance={onProvenance}
        onSelectSelector={onSelectSelector}
      />
      <SpacingGroup
        kind="padding"
        read={read}
        busy={busy}
        setProp={setProp}
        clearProp={clearProp}
        patchProps={patchProps}
        liveSetProp={liveSetProp}
        onProvenance={onProvenance}
        onSelectSelector={onSelectSelector}
      />
    </div>
  )
}

StyleSectionRegistry.register({
  id: 'spacing',
  priority: 50,
  component: SpacingSection,
  visibleFor: () => true,
})
