// consumer: ClipPath view — handle, drag and geometry types shared by the pointer modules.
import type { ClipShape, CornerName, Point } from '../css'

export type InsetSide = 'top' | 'right' | 'bottom' | 'left'
export type InsetSideMode = 'single' | 'opposite' | 'all'
export type InsetRadiusMode = 'single' | 'all' | 'opposite'
export type InsetModifierMode = 'single' | 'opposite' | 'all'
export type KeyboardModifiers = { altKey: boolean; shiftKey: boolean; radiusUnlocked?: boolean }

export type HandleTarget =
  | { kind: 'polygon-point'; index: number }
  | { kind: 'circle-center' }
  | { kind: 'circle-radius' }
  | { kind: 'ellipse-center' }
  | { kind: 'ellipse-rx' }
  | { kind: 'ellipse-ry' }
  | { kind: 'inset-top' }
  | { kind: 'inset-right' }
  | { kind: 'inset-bottom' }
  | { kind: 'inset-left' }
  | { kind: 'inset-radius'; corner: CornerName }

export type DragTarget = HandleTarget & {
  before: ClipShape
  polygonPointIndexes?: number[]
  optionDuplicated?: boolean
  dragOrigin?: { pointer: Point; handle: Point }
}

export type CanvasHandleBounds = { minX: number; maxX: number; minY: number; maxY: number }
export type BoundsSide = 'left' | 'right' | 'top' | 'bottom'
export type PolygonDisplayEdge = 'prev' | 'next'
export type PolygonDisplayProjection = { side: BoundsSide; edge: PolygonDisplayEdge }
export type SelectionRect = { left: number; top: number; width: number; height: number }
export type SnapGuides = { x: number[]; y: number[] }
export type SnapAxisResult = { value: number; guide: number | null }
export type SnapPointResult = { point: Point; guides: SnapGuides }
export type ShapeResizeCorner = CornerName

export type ShapeContainModel = {
  points: Array<{ ux: number; uy: number }>
  wu: number
  hu: number
  size: number
  ol: number
  ot: number
  sizeVar: string
  offsetLeftVar: string
  offsetTopVar: string
}
