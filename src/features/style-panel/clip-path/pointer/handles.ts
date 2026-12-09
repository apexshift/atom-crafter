// consumer: ClipPath view — handle identity, inset/radius modifier modes and polygon index bookkeeping.
import { clampValue, type CornerName, CORNERS, type Point } from '../css'
import type { DragTarget, HandleTarget, InsetModifierMode, KeyboardModifiers, Side } from './types'

const DUPLICATE_POINT_OFFSET = 4

export function offsetDuplicatePoint(point: Point) {
  const dx = point.x + DUPLICATE_POINT_OFFSET <= 100 ? DUPLICATE_POINT_OFFSET : -DUPLICATE_POINT_OFFSET
  const dy = point.y + DUPLICATE_POINT_OFFSET <= 100 ? DUPLICATE_POINT_OFFSET : -DUPLICATE_POINT_OFFSET
  return {
    x: clampValue(point.x + dx, 0, 100),
    y: clampValue(point.y + dy, 0, 100),
  }
}

export function oppositeCorner(corner: CornerName): CornerName {
  if (corner === 'topLeft') return 'bottomRight'
  if (corner === 'topRight') return 'bottomLeft'
  if (corner === 'bottomRight') return 'topLeft'
  return 'topRight'
}

export function oppositeInsetSide(side: Side): Side {
  if (side === 'top') return 'bottom'
  if (side === 'right') return 'left'
  if (side === 'bottom') return 'top'
  return 'right'
}

export function insetSideForHandle(handle: HandleTarget): Side | null {
  if (handle.kind === 'inset-top') return 'top'
  if (handle.kind === 'inset-right') return 'right'
  if (handle.kind === 'inset-bottom') return 'bottom'
  if (handle.kind === 'inset-left') return 'left'
  return null
}

export function insetModifierModeFromKeys(modifiers: KeyboardModifiers): InsetModifierMode {
  return modifiers.shiftKey ? 'all' : modifiers.altKey ? 'opposite' : 'single'
}

// The inset sides a drag on `side` writes, for the active modifier mode.
export function insetSidesForMode(side: Side, mode: InsetModifierMode): Side[] {
  if (mode === 'all') return ['top', 'right', 'bottom', 'left']
  if (mode === 'opposite') return [side, oppositeInsetSide(side)]
  return [side]
}

// The inset corners a radius drag or nudge on `corner` writes, for the active modifier mode.
export function insetCornersForMode(corner: CornerName, mode: InsetModifierMode): CornerName[] {
  if (mode === 'all') return [...CORNERS]
  if (mode === 'opposite') return [corner, oppositeCorner(corner)]
  return [corner]
}

export function isInsetHandle(handle: HandleTarget | null) {
  return Boolean(handle && (handle.kind === 'inset-radius' || insetSideForHandle(handle)))
}

export function isInsetHandleAffected(activeHandle: HandleTarget | null, candidate: HandleTarget, mode: InsetModifierMode) {
  if (mode === 'single' || !activeHandle || handlesMatch(activeHandle, candidate)) return false

  if (activeHandle.kind === 'inset-radius' && candidate.kind === 'inset-radius') {
    return mode === 'all' || candidate.corner === oppositeCorner(activeHandle.corner)
  }

  const activeSide = insetSideForHandle(activeHandle)
  const candidateSide = insetSideForHandle(candidate)
  if (!activeSide || !candidateSide) return false

  return mode === 'all' || candidateSide === oppositeInsetSide(activeSide)
}

export function handlesMatch(a: HandleTarget | null, b: HandleTarget) {
  if (!a || a.kind !== b.kind) return false
  if (a.kind === 'polygon-point' && b.kind === 'polygon-point') return a.index === b.index
  if (a.kind === 'inset-radius' && b.kind === 'inset-radius') return a.corner === b.corner
  return a.kind !== 'polygon-point' && a.kind !== 'inset-radius'
}

export function isPolygonPointHandle(handle: HandleTarget | null | undefined): handle is Extract<HandleTarget, { kind: 'polygon-point' }> {
  return handle?.kind === 'polygon-point'
}

export function handleListIncludes(handles: HandleTarget[], handle: HandleTarget) {
  return handles.some((item) => handlesMatch(item, handle))
}

export function uniqueHandles(handles: HandleTarget[]) {
  return handles.reduce<HandleTarget[]>((unique, handle) => {
    if (!handleListIncludes(unique, handle)) unique.push(handle)
    return unique
  }, [])
}

export function previousSurvivingPolygonIndex(pointCount: number, deletedIndexes: Set<number>, referenceIndex: number) {
  for (let offset = 1; offset <= pointCount; offset += 1) {
    const index = (referenceIndex - offset + pointCount) % pointCount
    if (!deletedIndexes.has(index)) return index
  }
  return null
}

export function remapPolygonIndexAfterDelete(index: number, deletedIndexes: Set<number>) {
  let deletedBefore = 0
  deletedIndexes.forEach((deletedIndex) => {
    if (deletedIndex < index) deletedBefore += 1
  })
  return index - deletedBefore
}

export function handleKey(handle: HandleTarget) {
  if (handle.kind === 'polygon-point') return `${handle.kind}:${handle.index}`
  if (handle.kind === 'inset-radius') return `${handle.kind}:${handle.corner}`
  return handle.kind
}

export function handleFromDragTarget(target: DragTarget): HandleTarget {
  if (target.kind === 'polygon-point') return { kind: target.kind, index: target.index }
  if (target.kind === 'inset-radius') return { kind: target.kind, corner: target.corner }
  return { kind: target.kind }
}
