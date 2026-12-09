// Clip-path pointer math. The pointer module is pure, so these tests pin the drag
// geometry the ClipPath view calls during drags without mounting it: snapping,
// polygon handle projection, inset modifier modes, percent-shape drags and
// shape() resize anchor/scale.

import type { ClipShape, InsetShape } from '../../electron-renderer/features/style-panel/clip-path/css'
import {
  type DragTarget,
  insetCornersForMode,
  insetSidesForMode,
  isInsetHandleAffected,
  polygonHandleDisplayPoint,
  shapeResizeAnchorScale,
  snapDragPointForTarget,
  snappedShapeMoveDelta,
  updatePercentShapeForDrag,
} from '../../electron-renderer/features/style-panel/clip-path/pointer'

const inset: InsetShape = {
  kind: 'inset',
  top: 10,
  right: 10,
  bottom: 10,
  left: 10,
  radii: {
    topLeft: { x: 0, y: 0 },
    topRight: { x: 0, y: 0 },
    bottomRight: { x: 0, y: 0 },
    bottomLeft: { x: 0, y: 0 },
  },
}

function asInset(shape: ClipShape): InsetShape {
  if (shape.kind !== 'inset') throw new Error(`expected inset, got ${shape.kind}`)
  return shape
}

describe('clip-path pointer — snapping', () => {
  it('snaps a polygon point to the nearest anchor within reach and reports the guide', () => {
    const shape: ClipShape = { kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 100 }] }
    const result = snapDragPointForTarget(shape, { kind: 'polygon-point', index: 0, before: shape } satisfies DragTarget, 48.5, 30)
    expect(result.point).toEqual({ x: 50, y: 30 })
    expect(result.guides).toEqual({ x: [50], y: [] })
  })

  it('snaps inset radius handles to the inset box edges and centre', () => {
    const result = snapDragPointForTarget(inset, { kind: 'inset-radius', corner: 'topLeft', before: inset } satisfies DragTarget, 11, 89)
    expect(result.point).toEqual({ x: 10, y: 90 })
  })

  it('snaps a shape move so its edge lands on the canvas edge', () => {
    const bounds = { left: 10, top: 20, width: 30, height: 30 }
    const { dx, dy, guides } = snappedShapeMoveDelta(bounds, -9, 0, { sticky: true })
    expect(dx).toBe(-10)
    expect(dy).toBe(0)
    expect(guides.x).toContain(0)
  })
})

describe('clip-path pointer — polygon handle display', () => {
  const bounds = { minX: 0, maxX: 100, minY: 0, maxY: 100 }

  it('shows an in-bounds point where it is', () => {
    const points = [{ x: 10, y: 10 }, { x: 90, y: 10 }, { x: 50, y: 90 }]
    expect(polygonHandleDisplayPoint(points, 0, bounds)).toEqual({ point: { x: 10, y: 10 }, projection: null })
  })

  it('projects an off-canvas point onto the bounds along an adjacent edge', () => {
    const points = [{ x: 50, y: -50 }, { x: 90, y: 50 }, { x: 10, y: 50 }]
    const { point, projection } = polygonHandleDisplayPoint(points, 0, bounds)
    expect(point.y).toBe(0)
    expect(projection?.side).toBe('top')
  })
})

describe('clip-path pointer — inset modifier modes', () => {
  it('alt affects the opposite side, shift affects all, plain affects none', () => {
    const active = { kind: 'inset-top' } as const
    expect(isInsetHandleAffected(active, { kind: 'inset-bottom' }, 'opposite')).toBe(true)
    expect(isInsetHandleAffected(active, { kind: 'inset-left' }, 'opposite')).toBe(false)
    expect(isInsetHandleAffected(active, { kind: 'inset-left' }, 'all')).toBe(true)
    expect(isInsetHandleAffected(active, { kind: 'inset-bottom' }, 'single')).toBe(false)
  })

  it('picks the sides and corners each mode writes', () => {
    expect(insetSidesForMode('left', 'single')).toEqual(['left'])
    expect(insetSidesForMode('left', 'opposite')).toEqual(['left', 'right'])
    expect(insetSidesForMode('left', 'all')).toEqual(['top', 'right', 'bottom', 'left'])
    expect(insetCornersForMode('topRight', 'single')).toEqual(['topRight'])
    expect(insetCornersForMode('topRight', 'opposite')).toEqual(['topRight', 'bottomLeft'])
    expect(insetCornersForMode('topRight', 'all')).toEqual(['topLeft', 'topRight', 'bottomRight', 'bottomLeft'])
  })
})

describe('clip-path pointer — percent-shape drags', () => {
  it('moves a single polygon point', () => {
    const shape: ClipShape = { kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 100 }] }
    const next = updatePercentShapeForDrag(shape, { kind: 'polygon-point', index: 2, before: shape } satisfies DragTarget, 40, 80)
    expect(next).toEqual({ kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 40, y: 80 }] })
  })

  it('moves every selected polygon point by the dragged point delta', () => {
    const shape: ClipShape = { kind: 'polygon', points: [{ x: 10, y: 10 }, { x: 20, y: 10 }, { x: 50, y: 90 }] }
    const drag = { kind: 'polygon-point', index: 0, polygonPointIndexes: [0, 1], before: shape } satisfies DragTarget
    const next = updatePercentShapeForDrag(shape, drag, 15, 20)
    expect(next).toEqual({ kind: 'polygon', points: [{ x: 15, y: 20 }, { x: 25, y: 20 }, { x: 50, y: 90 }] })
  })

  it('sets the circle radius from the pointer distance to the centre', () => {
    const shape: ClipShape = { kind: 'circle', cx: 50, cy: 50, radius: 10 }
    const next = updatePercentShapeForDrag(shape, { kind: 'circle-radius', before: shape } satisfies DragTarget, 80, 90)
    expect(next).toEqual({ ...shape, radius: 50 })
  })

  it('scales the ellipse proportionally when asked', () => {
    const shape: ClipShape = { kind: 'ellipse', cx: 50, cy: 50, rx: 20, ry: 10 }
    const drag = { kind: 'ellipse-rx', before: shape } satisfies DragTarget
    expect(updatePercentShapeForDrag(shape, drag, 90, 0)).toEqual({ ...shape, rx: 40 })
    expect(updatePercentShapeForDrag(shape, drag, 90, 0, { ellipseScaleProportional: true })).toEqual({ ...shape, rx: 40, ry: 20 })
  })

  it('applies inset side drags in single, opposite and all modes', () => {
    const drag = { kind: 'inset-top', before: inset } satisfies DragTarget
    expect(updatePercentShapeForDrag(inset, drag, 50, 25)).toMatchObject({ top: 25, bottom: 10, left: 10 })
    expect(updatePercentShapeForDrag(inset, drag, 50, 25, { insetSideMode: 'opposite' })).toMatchObject({ top: 25, bottom: 25, left: 10 })
    expect(updatePercentShapeForDrag(inset, drag, 50, 25, { insetSideMode: 'all' })).toMatchObject({ top: 25, right: 25, bottom: 25, left: 25 })
  })

  it('locks inset radii to their average unless unlocked, and mirrors to the opposite corner', () => {
    const drag = { kind: 'inset-radius', corner: 'topLeft', before: inset } satisfies DragTarget
    const locked = asInset(updatePercentShapeForDrag(inset, drag, 26, 34, { insetRadiusMode: 'opposite' }))
    expect(locked.radii.topLeft).toEqual({ x: 25, y: 25 })
    expect(locked.radii.bottomRight).toEqual({ x: 25, y: 25 })
    expect(locked.radii.topRight).toEqual({ x: 0, y: 0 })

    const unlocked = asInset(updatePercentShapeForDrag(inset, drag, 26, 34, { insetRadiusUnlocked: true }))
    expect(unlocked.radii.topLeft).toEqual({ x: 20, y: 30 })
  })
})

describe('clip-path pointer — shape() resize', () => {
  const bounds = { left: 20, top: 20, width: 40, height: 40 }

  it('anchors on the opposite corner and scales by the projected pointer travel', () => {
    expect(shapeResizeAnchorScale(bounds, 'bottomRight', { x: 100, y: 100 }, false)).toEqual({ anchor: { x: 20, y: 20 }, scale: 2 })
  })

  it('anchors on the centre when resizing from the centre', () => {
    expect(shapeResizeAnchorScale(bounds, 'bottomRight', { x: 80, y: 80 }, true)).toEqual({ anchor: { x: 40, y: 40 }, scale: 2 })
  })

  it('never scales below zero', () => {
    expect(shapeResizeAnchorScale(bounds, 'bottomRight', { x: 0, y: 0 }, false)?.scale).toBe(0)
  })
})
