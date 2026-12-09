// consumer: style-panel SpacingSection — link modes + physical/logical axes.
// Pure helpers so the UI and tests share property mapping and link expansion.

import { joinBoxValue } from './box-shorthand'

export type SpacingSide = 'top' | 'right' | 'bottom' | 'left'
export type SpacingLinkMode = 'none' | 'opposite' | 'all'
export type SpacingAxisMode = 'physical' | 'logical'
export type SpacingKind = 'margin' | 'padding'

export const SPACING_SIDES: readonly SpacingSide[] = ['top', 'right', 'bottom', 'left']

export const OPPOSITE_SIDE: Record<SpacingSide, SpacingSide> = {
  top: 'bottom',
  bottom: 'top',
  left: 'right',
  right: 'left',
}

/** Physical side → logical longhand suffix (LTR mapping). */
const LOGICAL_SUFFIX: Record<SpacingSide, string> = {
  top: 'block-start',
  right: 'inline-end',
  bottom: 'block-end',
  left: 'inline-start',
}

// Literal longhands the Spacing section draws — kept as written strings so the
// panel-sections sweep can see every SECTIONS.order property has a control.
void ([
  'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'margin-block-start', 'margin-inline-end', 'margin-block-end', 'margin-inline-start',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'padding-block-start', 'padding-inline-end', 'padding-block-end', 'padding-inline-start',
] as const)

const PHYSICAL_LABEL: Record<SpacingSide, string> = {
  top: 'Top',
  right: 'Right',
  bottom: 'Bottom',
  left: 'Left',
}

const LOGICAL_LABEL: Record<SpacingSide, string> = {
  top: 'Block start',
  right: 'Inline end',
  bottom: 'Block end',
  left: 'Inline start',
}

/** CSS property for a grid side under the current axis mode. */
export function spacingProp(kind: SpacingKind, side: SpacingSide, axis: SpacingAxisMode): string {
  if (axis === 'physical') return `${kind}-${side}`
  return `${kind}-${LOGICAL_SUFFIX[side]}`
}

/** Field label for a grid side under the current axis mode. */
export function spacingSideLabel(side: SpacingSide, axis: SpacingAxisMode): string {
  return axis === 'physical' ? PHYSICAL_LABEL[side] : LOGICAL_LABEL[side]
}

/** Sides written when `side` is edited under the current link mode. */
export function linkedSides(side: SpacingSide, mode: SpacingLinkMode): SpacingSide[] {
  if (mode === 'all') return [...SPACING_SIDES]
  if (mode === 'opposite') return [side, OPPOSITE_SIDE[side]]
  return [side]
}

/** Infer a link mode from the four authored values (empty = unset). */
export function inferSpacingLinkMode(values: Record<SpacingSide, string>): SpacingLinkMode {
  const top = values.top.trim()
  const right = values.right.trim()
  const bottom = values.bottom.trim()
  const left = values.left.trim()
  const present = [top, right, bottom, left].filter(Boolean)
  if (present.length === 0) return 'none'
  if (top && top === right && top === bottom && top === left) return 'all'
  if (top === bottom && left === right && (top || left)) return 'opposite'
  return 'none'
}

/** Prefer logical when any logical side is set and no physical side is. */
export function inferSpacingAxisMode(
  physical: Record<SpacingSide, string>,
  logical: Record<SpacingSide, string>,
): SpacingAxisMode {
  const hasPhysical = SPACING_SIDES.some((side) => physical[side].trim())
  const hasLogical = SPACING_SIDES.some((side) => logical[side].trim())
  if (hasLogical && !hasPhysical) return 'logical'
  return 'physical'
}

export type SpacingSideValue = { value: string; important: boolean }

export type SpacingPropWrite = { prop: string; value: string; important: boolean }

/** All longhands for a kind under one axis (for clears on migrate). */
export function axisProps(kind: SpacingKind, axis: SpacingAxisMode): string[] {
  return SPACING_SIDES.map((side) => spacingProp(kind, side, axis))
}

/**
 * Move authored side values from one axis to the other: set the destination
 * longhands that have values, and clear every other spacing decl for this kind
 * — including pair shorthands (`padding-inline`) and the box shorthand
 * (`padding`), not only the from-axis longhands. Opposite-linked logical edits
 * write `padding-inline`, so clearing only `padding-inline-*` left the pair
 * shorthand behind when switching back to conventional.
 */
export function axisMigration(
  kind: SpacingKind,
  _from: SpacingAxisMode,
  to: SpacingAxisMode,
  sides: Record<SpacingSide, SpacingSideValue>,
): { set: SpacingPropWrite[]; clear: string[] } {
  const set: SpacingPropWrite[] = []
  for (const side of SPACING_SIDES) {
    const raw = sides[side].value.trim()
    if (!raw) continue
    set.push({
      prop: spacingProp(kind, side, to),
      value: raw,
      important: sides[side].important,
    })
  }
  const keep = new Set(set.map((entry) => entry.prop))
  return {
    set,
    clear: kindConflictProps(kind).filter((prop) => !keep.has(prop)),
  }
}

/** Every longhand + pair/box shorthand for a kind (for clears around a write). */
export function kindConflictProps(kind: SpacingKind): string[] {
  return [
    kind,
    `${kind}-block`,
    `${kind}-inline`,
    ...axisProps(kind, 'physical'),
    ...axisProps(kind, 'logical'),
  ]
}

/**
 * Optimised declaration plan for a linked (or single-side) edit.
 * - `all` → `padding: v` / `margin: v`
 * - `opposite` + logical → `padding-block` / `padding-inline`
 * - `opposite` + physical → shortest `padding` / `margin` box shorthand (`0 1rem`, …)
 * - `none` → the single side longhand
 */
export function planLinkedWrite(
  kind: SpacingKind,
  axis: SpacingAxisMode,
  mode: SpacingLinkMode,
  side: SpacingSide,
  next: string,
  important: boolean,
  current: Record<SpacingSide, SpacingSideValue>,
): { set: SpacingPropWrite[]; clear: string[] } {
  const value = next.trim()
  if (!value) {
    if (mode === 'none') {
      return { set: [], clear: [spacingProp(kind, side, axis)] }
    }
    if (mode === 'all') {
      return { set: [], clear: kindConflictProps(kind) }
    }
    // Opposite: clear the pair shorthand + its longhands (both axes).
    const block = side === 'top' || side === 'bottom'
    const pair = `${kind}-${block ? 'block' : 'inline'}`
    const logicalPair = block
      ? [`${kind}-block-start`, `${kind}-block-end`]
      : [`${kind}-inline-start`, `${kind}-inline-end`]
    const physicalPair = block
      ? [`${kind}-top`, `${kind}-bottom`]
      : [`${kind}-left`, `${kind}-right`]
    return { set: [], clear: [pair, kind, ...logicalPair, ...physicalPair] }
  }

  if (mode === 'all') {
    return {
      set: [{ prop: kind, value, important }],
      clear: kindConflictProps(kind).filter((prop) => prop !== kind),
    }
  }

  if (mode === 'opposite') {
    if (axis === 'logical') {
      const block = side === 'top' || side === 'bottom'
      const pair = `${kind}-${block ? 'block' : 'inline'}`
      const logicalPair = block
        ? [`${kind}-block-start`, `${kind}-block-end`]
        : [`${kind}-inline-start`, `${kind}-inline-end`]
      const physicalPair = block
        ? [`${kind}-top`, `${kind}-bottom`]
        : [`${kind}-left`, `${kind}-right`]
      return {
        set: [{ prop: pair, value, important }],
        clear: [kind, ...logicalPair, ...physicalPair].filter((prop) => prop !== pair),
      }
    }
    // Physical: emit the shortest box shorthand from all four sides (empty → 0).
    const sides: [string, string, string, string] = [
      current.top.value.trim() || '0',
      current.right.value.trim() || '0',
      current.bottom.value.trim() || '0',
      current.left.value.trim() || '0',
    ]
    for (const linked of linkedSides(side, 'opposite')) {
      const index = SPACING_SIDES.indexOf(linked)
      sides[index] = value
    }
    return {
      set: [{ prop: kind, value: joinBoxValue(sides), important }],
      clear: kindConflictProps(kind).filter((prop) => prop !== kind),
    }
  }

  return {
    set: [{ prop: spacingProp(kind, side, axis), value, important }],
    clear: [],
  }
}
