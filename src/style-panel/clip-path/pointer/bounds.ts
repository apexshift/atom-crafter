// consumer: ClipPath view — rect/bounds tests, polygon handle projection onto the canvas bounds, inset box.
import { clampValue, distanceSquared, type InsetShape, type Point } from '../css'
import type { BoundsSide, CanvasHandleBounds, PolygonDisplayEdge, PolygonDisplayProjection, SelectionRect } from './types'

export function rectFromPoints(a: Point, b: Point): SelectionRect {
  const left = Math.min(a.x, b.x)
  const top = Math.min(a.y, b.y)
  return {
    left,
    top,
    width: Math.max(a.x, b.x) - left,
    height: Math.max(a.y, b.y) - top,
  }
}

export function pointInRect(point: Point, rect: SelectionRect) {
  return point.x >= rect.left &&
    point.x <= rect.left + rect.width &&
    point.y >= rect.top &&
    point.y <= rect.top + rect.height
}

export function boundsClose(a: CanvasHandleBounds | null, b: CanvasHandleBounds) {
  return Boolean(a &&
    Math.abs(a.minX - b.minX) < 0.1 &&
    Math.abs(a.maxX - b.maxX) < 0.1 &&
    Math.abs(a.minY - b.minY) < 0.1 &&
    Math.abs(a.maxY - b.maxY) < 0.1)
}

export function pointInBounds(point: Point, bounds: CanvasHandleBounds) {
  return point.x >= bounds.minX &&
    point.x <= bounds.maxX &&
    point.y >= bounds.minY &&
    point.y <= bounds.maxY
}

export function pointsNearlyEqual(a: Point, b: Point) {
  return Math.abs(a.x - b.x) < 0.1 && Math.abs(a.y - b.y) < 0.1
}

export function outsideBoundsSides(point: Point, bounds: CanvasHandleBounds) {
  const sides: BoundsSide[] = []
  if (point.y < bounds.minY) sides.push('top')
  if (point.y > bounds.maxY) sides.push('bottom')
  if (point.x < bounds.minX) sides.push('left')
  if (point.x > bounds.maxX) sides.push('right')
  return sides
}

export function addUniqueIntersection(
  intersections: Array<{ point: Point; side: BoundsSide }>,
  intersection: { point: Point; side: BoundsSide },
) {
  if (intersections.some((item) => (
    item.side === intersection.side &&
    Math.abs(item.point.x - intersection.point.x) < 0.01 &&
    Math.abs(item.point.y - intersection.point.y) < 0.01
  ))) return
  intersections.push(intersection)
}

export function segmentBoundsIntersections(a: Point, b: Point, bounds: CanvasHandleBounds) {
  const intersections: Array<{ point: Point; side: BoundsSide }> = []
  const dx = b.x - a.x
  const dy = b.y - a.y
  const addAtT = (t: number, side: BoundsSide) => {
    if (t < 0 || t > 1) return
    const point = { x: a.x + dx * t, y: a.y + dy * t }
    if (pointInBounds(point, bounds)) addUniqueIntersection(intersections, { point, side })
  }

  if (Math.abs(dx) > 0.0001) {
    addAtT((bounds.minX - a.x) / dx, 'left')
    addAtT((bounds.maxX - a.x) / dx, 'right')
  }
  if (Math.abs(dy) > 0.0001) {
    addAtT((bounds.minY - a.y) / dy, 'top')
    addAtT((bounds.maxY - a.y) / dy, 'bottom')
  }

  return intersections
}

export function closestPolygonProjection(
  candidates: Array<{ point: Point; edge: PolygonDisplayEdge; side: BoundsSide }>,
  target: Point,
) {
  return candidates.reduce((closest, candidate) => (
    distanceSquared(candidate.point, target) < distanceSquared(closest.point, target) ? candidate : closest
  ))
}

export function polygonHandleDisplayPoint(
  points: Point[],
  index: number,
  bounds: CanvasHandleBounds | null,
  preferred?: PolygonDisplayProjection,
): { point: Point; projection: PolygonDisplayProjection | null } {
  const point = points[index]
  if (!point) return { point: { x: 0, y: 0 }, projection: null }
  if (!bounds || pointInBounds(point, bounds)) return { point, projection: null }

  const prev = points[(index - 1 + points.length) % points.length]
  const next = points[(index + 1) % points.length]
  const sides = outsideBoundsSides(point, bounds)
  const incomingIntersections = segmentBoundsIntersections(prev, point, bounds)
  const outgoingIntersections = segmentBoundsIntersections(point, next, bounds)
  const candidatesForSide = (side: BoundsSide) => [
    ...incomingIntersections
      .filter((intersection) => intersection.side === side)
      .map((intersection) => ({ point: intersection.point, side, edge: 'prev' as const })),
    ...outgoingIntersections
      .filter((intersection) => intersection.side === side)
      .map((intersection) => ({ point: intersection.point, side, edge: 'next' as const })),
  ]

  if (preferred && sides.includes(preferred.side)) {
    const preferredCandidate = candidatesForSide(preferred.side).find((candidate) => candidate.edge === preferred.edge)
    if (preferredCandidate) {
      return { point: preferredCandidate.point, projection: preferred }
    }
  }

  for (const side of sides) {
    const candidates = candidatesForSide(side)
    if (candidates.length) {
      const closest = closestPolygonProjection(candidates, point)
      return { point: closest.point, projection: { side, edge: closest.edge } }
    }
  }

  const allCandidates = [
    ...incomingIntersections.map((intersection) => ({ point: intersection.point, side: intersection.side, edge: 'prev' as const })),
    ...outgoingIntersections.map((intersection) => ({ point: intersection.point, side: intersection.side, edge: 'next' as const })),
  ]
  if (allCandidates.length) {
    const closest = closestPolygonProjection(allCandidates, point)
    return { point: closest.point, projection: { side: closest.side, edge: closest.edge } }
  }

  return {
    point: {
      x: clampValue(point.x, bounds.minX, bounds.maxX),
      y: clampValue(point.y, bounds.minY, bounds.maxY),
    },
    projection: null,
  }
}

export function insetBox(shape: InsetShape) {
  const x0 = shape.left
  const y0 = shape.top
  const x1 = 100 - shape.right
  const y1 = 100 - shape.bottom
  return {
    x0,
    y0,
    x1,
    y1,
    width: Math.max(0, x1 - x0),
    height: Math.max(0, y1 - y0),
  }
}
