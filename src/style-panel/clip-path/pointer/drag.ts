// consumer: ClipPath view — percent-space handle drags, and shape() move/resize deltas.
import {
  type ClipShape,
  type CornerName,
  CORNERS,
  DEFAULT_SHAPE_OFFSET_VALUE,
  type InsetShape,
  type Point,
  SVG_POINT_EPSILON,
} from '../css'
import { insetBox } from './bounds'
import { oppositeCorner, oppositeInsetSide } from './handles'
import type {
  DragTarget,
  InsetRadiusMode,
  InsetSide,
  InsetSideMode,
  SelectionRect,
  ShapeContainModel,
  ShapeResizeCorner,
} from './types'

export const SHAPE_OFFSET_TRAVEL_EPSILON = 0.0001

// Translate a contain shape by a canvas-space delta by folding it into OL/OT (the geometry is fixed).
// Offsets are left unclamped so the shape can be moved partially off the container, as before.
export function moveContainModel(model: ShapeContainModel, dx: number, dy: number): ShapeContainModel {
  const travelX = 100 - model.wu * model.size
  const travelY = 100 - model.hu * model.size
  return {
    ...model,
    // |travel| ~ 0 means the shape fills the axis and can't be repositioned along it.
    ol: Math.abs(travelX) > SHAPE_OFFSET_TRAVEL_EPSILON ? model.ol + dx / travelX : model.ol,
    ot: Math.abs(travelY) > SHAPE_OFFSET_TRAVEL_EPSILON ? model.ot + dy / travelY : model.ot,
  }
}

// Uniformly scale a contain shape by writing --size, recomputing OL/OT so the anchor canvas point
// (opposite corner, or shape center on alt) stays fixed. The shape may grow larger than the
// container (travel goes negative — the offset then controls which side overflows).
export function resizeContainModel(model: ShapeContainModel, anchor: Point, scale: number): ShapeContainModel {
  const size = Math.max(0, model.size * scale)

  const bboxWidth = model.wu * model.size
  const bboxHeight = model.hu * model.size
  // Anchor's fractional position within the bbox (0 = near edge, 0.5 = center, 1 = far edge).
  const fx = bboxWidth > SHAPE_OFFSET_TRAVEL_EPSILON ? (anchor.x - model.ol * (100 - bboxWidth)) / bboxWidth : DEFAULT_SHAPE_OFFSET_VALUE
  const fy = bboxHeight > SHAPE_OFFSET_TRAVEL_EPSILON ? (anchor.y - model.ot * (100 - bboxHeight)) / bboxHeight : DEFAULT_SHAPE_OFFSET_VALUE

  const newTravelX = 100 - model.wu * size
  const newTravelY = 100 - model.hu * size
  return {
    ...model,
    size,
    ol: Math.abs(newTravelX) > SHAPE_OFFSET_TRAVEL_EPSILON ? (anchor.x - fx * model.wu * size) / newTravelX : model.ol,
    ot: Math.abs(newTravelY) > SHAPE_OFFSET_TRAVEL_EPSILON ? (anchor.y - fy * model.hu * size) / newTravelY : model.ot,
  }
}

export function shapeResizeCornerPoint(bounds: SelectionRect, corner: ShapeResizeCorner): Point {
  if (corner === 'topLeft') return { x: bounds.left, y: bounds.top }
  if (corner === 'topRight') return { x: bounds.left + bounds.width, y: bounds.top }
  if (corner === 'bottomRight') return { x: bounds.left + bounds.width, y: bounds.top + bounds.height }
  return { x: bounds.left, y: bounds.top + bounds.height }
}

export function oppositeShapeResizeCorner(corner: ShapeResizeCorner): ShapeResizeCorner {
  return oppositeCorner(corner)
}

// Resize toward the opposite corner by default (it stays pinned). Hold Option/Alt to resize
// from the shape's center instead. Returns null when the dragged corner sits on the anchor.
export function shapeResizeAnchorScale(
  bounds: SelectionRect,
  corner: ShapeResizeCorner,
  point: Point,
  fromCenter: boolean,
): { anchor: Point; scale: number } | null {
  const anchor = fromCenter
    ? {
        x: bounds.left + bounds.width / 2,
        y: bounds.top + bounds.height / 2,
      }
    : shapeResizeCornerPoint(bounds, oppositeShapeResizeCorner(corner))
  const startHandle = shapeResizeCornerPoint(bounds, corner)
  const startVector = { x: startHandle.x - anchor.x, y: startHandle.y - anchor.y }
  const nextVector = { x: point.x - anchor.x, y: point.y - anchor.y }
  const startLengthSquared = startVector.x ** 2 + startVector.y ** 2
  if (startLengthSquared <= SVG_POINT_EPSILON) return null

  const rawScale = ((nextVector.x * startVector.x) + (nextVector.y * startVector.y)) / startLengthSquared
  return { anchor, scale: Math.max(0, rawScale) }
}

export type DragShapeOptions = {
  insetSideMode?: InsetSideMode
  insetRadiusMode?: InsetRadiusMode
  insetRadiusUnlocked?: boolean
  ellipseScaleProportional?: boolean
}

// Apply a handle drag to a percent-space shape (polygon, circle, ellipse, inset). x/y are canvas
// percentages, already snapped. Raw (unit-bearing) shapes are handled by the view, which owns the canvas.
export function updatePercentShapeForDrag(
  shape: ClipShape,
  target: DragTarget,
  x: number,
  y: number,
  options: DragShapeOptions = {},
): ClipShape {
  if (target.kind === 'polygon-point' && shape.kind === 'polygon') {
    if (target.before.kind === 'polygon' && target.polygonPointIndexes?.length) {
      const beforePoint = target.before.points[target.index]
      if (!beforePoint) return shape

      const selectedIndexes = new Set(target.polygonPointIndexes)
      const dx = x - beforePoint.x
      const dy = y - beforePoint.y

      return {
        kind: 'polygon',
        points: shape.points.map((point, index) => {
          const beforeSelectedPoint = target.before.kind === 'polygon' ? target.before.points[index] : null
          return selectedIndexes.has(index) && beforeSelectedPoint
            ? { x: beforeSelectedPoint.x + dx, y: beforeSelectedPoint.y + dy }
            : point
        }),
      }
    }

    return {
      kind: 'polygon',
      points: shape.points.map((point, index) => (index === target.index ? { x, y } : point)),
    }
  }

  if (target.kind === 'circle-center' && shape.kind === 'circle') {
    return { ...shape, cx: x, cy: y }
  }

  if (target.kind === 'circle-radius' && shape.kind === 'circle') {
    const radius = Math.sqrt((x - shape.cx) ** 2 + (y - shape.cy) ** 2)
    return { ...shape, radius: Math.max(0, radius) }
  }

  if (target.kind === 'ellipse-center' && shape.kind === 'ellipse') {
    return { ...shape, cx: x, cy: y }
  }

  if (target.kind === 'ellipse-rx' && shape.kind === 'ellipse') {
    const nextRx = Math.max(0, Math.abs(x - shape.cx))
    if (options.ellipseScaleProportional && shape.rx > 0) {
      const scale = nextRx / shape.rx
      return { ...shape, rx: nextRx, ry: Math.max(0, shape.ry * scale) }
    }
    return { ...shape, rx: nextRx }
  }

  if (target.kind === 'ellipse-ry' && shape.kind === 'ellipse') {
    const nextRy = Math.max(0, Math.abs(y - shape.cy))
    if (options.ellipseScaleProportional && shape.ry > 0) {
      const scale = nextRy / shape.ry
      return { ...shape, ry: nextRy, rx: Math.max(0, shape.rx * scale) }
    }
    return { ...shape, ry: nextRy }
  }

  if (shape.kind === 'inset') {
    const insetSideByTarget: Partial<Record<DragTarget['kind'], InsetSide>> = {
      'inset-top': 'top',
      'inset-right': 'right',
      'inset-bottom': 'bottom',
      'inset-left': 'left',
    }
    const side = insetSideByTarget[target.kind]

    if (side) {
      const value =
        side === 'top' ? y :
          side === 'right' ? 100 - x :
            side === 'bottom' ? 100 - y :
              x
      const oppositeSide = oppositeInsetSide(side)
      const mode = options.insetSideMode || 'single'
      const next: InsetShape = { ...shape }

      if (mode === 'all') {
        next.top = value
        next.right = value
        next.bottom = value
        next.left = value
      } else if (mode === 'opposite') {
        next[side] = value
        next[oppositeSide] = value
      } else {
        next[side] = value
      }

      return next
    }
  }

  if (target.kind === 'inset-radius' && shape.kind === 'inset') {
    const { width, height, x1: rightEdge, y1: bottomEdge } = insetBox(shape)
    const localX = target.corner === 'topRight' || target.corner === 'bottomRight'
      ? Math.max(0, rightEdge - x)
      : Math.max(0, x - shape.left)
    const localY = target.corner === 'bottomRight' || target.corner === 'bottomLeft'
      ? Math.max(0, bottomEdge - y)
      : Math.max(0, y - shape.top)
    const radiusX = width > 0 ? (localX / width) * 100 : 0
    const radiusY = height > 0 ? (localY / height) * 100 : 0
    const radiusValue = Math.max(0, (radiusX + radiusY) / 2)
    const radius = options.insetRadiusUnlocked
      ? { x: radiusX, y: radiusY }
      : { x: radiusValue, y: radiusValue }
    const nextRadii = { ...shape.radii }
    const setRadius = (corner: CornerName) => {
      nextRadii[corner] = { ...radius }
    }

    const insetRadiusMode = options.insetRadiusMode || 'single'

    if (insetRadiusMode === 'all') {
      CORNERS.forEach(setRadius)
    } else if (insetRadiusMode === 'opposite') {
      setRadius(target.corner)
      setRadius(oppositeCorner(target.corner))
    } else {
      setRadius(target.corner)
    }

    return {
      ...shape,
      radii: nextRadii,
    }
  }

  return shape
}
