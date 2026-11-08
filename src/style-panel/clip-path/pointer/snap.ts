// consumer: ClipPath view — snapping drag points and shape moves to anchors, and the guides shown while snapping.
import type { ClipShape, Point } from '../css'
import { insetBox } from './bounds'
import type { DragTarget, SelectionRect, SnapAxisResult, SnapGuides, SnapPointResult } from './types'

export const EDGE_SNAP_DISTANCE = 2.5
export const SNAP_GUIDE_ALIGNMENT_EPSILON = 0.1

export function emptySnapGuides(): SnapGuides {
  return { x: [], y: [] }
}

export function addSnapGuide(guides: SnapGuides, axis: keyof SnapGuides, value: number) {
  if (guides[axis].some((guide) => Math.abs(guide - value) < 0.01)) return
  guides[axis].push(value)
}

export function snapAxisToAnchors(value: number, anchors: number[], _startValue?: number): SnapAxisResult {
  let closest = value
  let guide: number | null = null
  let closestDistance = EDGE_SNAP_DISTANCE

  anchors.forEach((anchor) => {
    const distance = Math.abs(value - anchor)
    if (distance <= closestDistance) {
      closest = anchor
      guide = anchor
      closestDistance = distance
    }
  })

  return { value: closest, guide }
}

export function snapPointToAnchors(
  x: number,
  y: number,
  xAnchors: number[],
  yAnchors: number[],
  start?: Point,
): SnapPointResult {
  const snappedX = snapAxisToAnchors(x, xAnchors, start?.x)
  const snappedY = snapAxisToAnchors(y, yAnchors, start?.y)
  const guides = emptySnapGuides()

  if (snappedX.guide !== null) addSnapGuide(guides, 'x', snappedX.guide)
  if (snappedY.guide !== null) addSnapGuide(guides, 'y', snappedY.guide)

  return {
    point: { x: snappedX.value, y: snappedY.value },
    guides,
  }
}

export function pointAlignmentGuides(point: Point, xAnchors: number[], yAnchors: number[]) {
  const guides = emptySnapGuides()

  xAnchors.forEach((anchor) => {
    if (Math.abs(point.x - anchor) <= SNAP_GUIDE_ALIGNMENT_EPSILON) {
      addSnapGuide(guides, 'x', anchor)
    }
  })
  yAnchors.forEach((anchor) => {
    if (Math.abs(point.y - anchor) <= SNAP_GUIDE_ALIGNMENT_EPSILON) {
      addSnapGuide(guides, 'y', anchor)
    }
  })

  return guides
}

export function mergeSnapGuides(...items: SnapGuides[]) {
  const merged = emptySnapGuides()

  items.forEach((guides) => {
    guides.x.forEach((value) => addSnapGuide(merged, 'x', value))
    guides.y.forEach((value) => addSnapGuide(merged, 'y', value))
  })

  return merged
}

export function normalizeSnapGuides(guides: SnapGuides): SnapGuides | null {
  const x = guides.x.filter((value, index, values) => values.findIndex((item) => Math.abs(item - value) < 0.01) === index)
  const y = guides.y.filter((value, index, values) => values.findIndex((item) => Math.abs(item - value) < 0.01) === index)
  return x.length || y.length ? { x, y } : null
}

export function addShapeSnapCandidate(
  candidates: Array<{ delta: number; distance: number; guide: number }>,
  current: number,
  next: number,
  target: number,
  delta: number,
  sticky: boolean,
) {
  const distance = Math.abs(next - target)
  if (distance <= EDGE_SNAP_DISTANCE && (sticky || Math.abs(current - target) > SNAP_GUIDE_ALIGNMENT_EPSILON)) {
    candidates.push({ delta, distance, guide: target })
  }
}

export function addAlignedShapeGuide(guides: SnapGuides, axis: keyof SnapGuides, value: number, targets: number[]) {
  targets.forEach((target) => {
    if (Math.abs(value - target) <= SNAP_GUIDE_ALIGNMENT_EPSILON) {
      addSnapGuide(guides, axis, target)
    }
  })
}

export function shapeSnapGuidesForBounds(bounds: SelectionRect) {
  const guides = emptySnapGuides()
  const right = bounds.left + bounds.width
  const bottom = bounds.top + bounds.height
  const centerX = bounds.left + bounds.width / 2
  const centerY = bounds.top + bounds.height / 2

  addAlignedShapeGuide(guides, 'x', bounds.left, [0])
  addAlignedShapeGuide(guides, 'x', right, [100])
  addAlignedShapeGuide(guides, 'x', centerX, [0, 50, 100])
  addAlignedShapeGuide(guides, 'y', bounds.top, [0])
  addAlignedShapeGuide(guides, 'y', bottom, [100])
  addAlignedShapeGuide(guides, 'y', centerY, [0, 50, 100])

  return guides
}

export function snappedShapeMoveDelta(bounds: SelectionRect, dx: number, dy: number, options: { sticky?: boolean } = {}) {
  const sticky = options.sticky ?? false
  const centerX = bounds.left + bounds.width / 2
  const centerY = bounds.top + bounds.height / 2
  const right = bounds.left + bounds.width
  const bottom = bounds.top + bounds.height
  const xCandidates: Array<{ delta: number; distance: number; guide: number }> = []
  const yCandidates: Array<{ delta: number; distance: number; guide: number }> = []

  addShapeSnapCandidate(xCandidates, bounds.left, bounds.left + dx, 0, -bounds.left, sticky)
  addShapeSnapCandidate(xCandidates, right, right + dx, 100, 100 - right, sticky)
  ;[0, 50, 100].forEach((target) => {
    addShapeSnapCandidate(xCandidates, centerX, centerX + dx, target, target - centerX, sticky)
  })

  addShapeSnapCandidate(yCandidates, bounds.top, bounds.top + dy, 0, -bounds.top, sticky)
  addShapeSnapCandidate(yCandidates, bottom, bottom + dy, 100, 100 - bottom, sticky)
  ;[0, 50, 100].forEach((target) => {
    addShapeSnapCandidate(yCandidates, centerY, centerY + dy, target, target - centerY, sticky)
  })

  const closest = (candidates: Array<{ delta: number; distance: number; guide: number }>, fallback: number) => (
    candidates.sort((a, b) => a.distance - b.distance)[0] || { delta: fallback, distance: Infinity, guide: NaN }
  )
  const xSnap = closest(xCandidates, dx)
  const ySnap = closest(yCandidates, dy)
  const snappedBounds = {
    ...bounds,
    left: bounds.left + xSnap.delta,
    top: bounds.top + ySnap.delta,
  }
  const guides = shapeSnapGuidesForBounds(snappedBounds)

  return {
    dx: xSnap.delta,
    dy: ySnap.delta,
    guides,
  }
}

export function snapDragPointForTarget(shape: ClipShape, target: DragTarget, x: number, y: number): SnapPointResult {
  const start = target.dragOrigin?.handle
  if (
    (target.kind === 'circle-center' && (shape.kind === 'circle' || (shape.kind === 'raw' && shape.editable?.kind === 'circle'))) ||
    (target.kind === 'ellipse-center' && (shape.kind === 'ellipse' || (shape.kind === 'raw' && shape.editable?.kind === 'ellipse')))
  ) {
    return snapPointToAnchors(x, y, [0, 50, 100], [0, 50, 100])
  }

  if (shape.kind === 'inset' && target.kind === 'inset-radius') {
    const { x0, y0, x1, y1, width, height } = insetBox(shape)
    return snapPointToAnchors(
      x,
      y,
      [0, x0, x0 + width / 2, 50, x1, 100],
      [0, y0, y0 + height / 2, 50, y1, 100],
      start,
    )
  }

  return snapPointToAnchors(x, y, [0, 50, 100], [0, 50, 100], start)
}
