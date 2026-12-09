// consumer: ClipPath view helpers — local types and constants shared across modules.
import type { CornerName, CssUnitValue, ShapeFitMode, ShapeFunctionShape, ShapeScaleOptions } from './css'
import type { HandleTarget, SelectionRect } from './pointer'

export type CssUnitPoint = { x: CssUnitValue; y: CssUnitValue }
export type ArrowKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown'
export type CanvasSize = { width: number; height: number }
export type PolygonSelectionDrag = {
  pointerId: number
  start: { x: number; y: number }
  current: { x: number; y: number }
  startClient: { x: number; y: number }
  didMove: boolean
  additive: boolean
  baseHandles: Array<Extract<HandleTarget, { kind: 'polygon-point' }>>
}
export type ShapeTransformDrag = {
  pointerId: number
  mode: 'move' | 'resize'
  corner?: CornerName
  start: { x: number; y: number }
  before: ShapeFunctionShape
  bounds: SelectionRect
  fitMode: ShapeFitMode
  scaleOptions: ShapeScaleOptions
}
export type ShapeOffsetCoordinate = {
  axis: 'x' | 'y'
  u: number
  size: number
  offset: number
  span: number
  sizeVar: string
  offsetVar: string
}
export type ClipPathStyleOrigin = 'none' | 'current'
export type PastedShapeSvgCache = {
  source: string
  stretch: ShapeFunctionShape
  contain: ShapeFunctionShape
}
export type ShortcutHelpItem = { keys: string; description: string }
export type ShortcutHelpGroup = { title: string; items: ShortcutHelpItem[] }

export const SHAPE_SCALE_VARIABLE_PLACEHOLDER = '--size'
export const SHAPE_OFFSET_LEFT_VARIABLE_PLACEHOLDER = '--offset-left'
export const SHAPE_OFFSET_TOP_VARIABLE_PLACEHOLDER = '--offset-top'
export const HISTORY_LIMIT = 100
export const HANDLE_SIZE_PX = 12
export const KEYBOARD_STEP = 1
export const KEYBOARD_FAST_STEP = 10
export const KEYBOARD_REPEAT_DELAY_MS = 300
export const KEYBOARD_REPEAT_MS = 60
export const SELECTION_DRAG_THRESHOLD_PX = 4
export const ARROW_KEYS: ArrowKey[] = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']
