// consumer: ClipPath view and the clip-path css modules — the clip shape model and shared constants.


export type Point = { x: number; y: number }

export type CornerName = 'topLeft' | 'topRight' | 'bottomRight' | 'bottomLeft'

export type CornerRadius = { x: number; y: number }

export type CornerRadii = Record<CornerName, CornerRadius>

export type PolygonShape = { kind: 'polygon'; points: Point[] }

export type CircleShape = { kind: 'circle'; radius: number; cx: number; cy: number }

export type EllipseShape = { kind: 'ellipse'; rx: number; ry: number; cx: number; cy: number }

export type InsetShape = { kind: 'inset'; top: number; right: number; bottom: number; left: number; radii: CornerRadii }

export type ShapeFunctionShape = { kind: 'shape'; value: string; fillRule?: 'evenodd' | 'nonzero'; pathData?: string }

export type CssUnitValue = { value: number; unit: string }

export type CssCoordinateValue = CssUnitValue | { expression: string }

export type CssCoordinatePoint = { x: CssCoordinateValue; y: CssCoordinateValue }

export type RawEditableClipPath =
  | { kind: 'polygon'; points: CssCoordinatePoint[]; fillRule?: 'evenodd' | 'nonzero' }
  | { kind: 'circle'; radius: CssUnitValue; cx: CssUnitValue; cy: CssUnitValue }
  | { kind: 'ellipse'; rx: CssUnitValue; ry: CssUnitValue; cx: CssUnitValue; cy: CssUnitValue }
  | { kind: 'inset'; top: CssUnitValue; right: CssUnitValue; bottom: CssUnitValue; left: CssUnitValue; radii?: { horizontal: CssUnitValue[]; vertical?: CssUnitValue[] } }

export type RawClipPathShape = { kind: 'raw'; value: string; preset?: string; editable?: RawEditableClipPath }

export type NoneShape = { kind: 'none' }

export type ClipShape = NoneShape | PolygonShape | CircleShape | EllipseShape | InsetShape | ShapeFunctionShape | RawClipPathShape

export type SvgViewBox = { x: number; y: number; width: number; height: number }

export type SvgBoundaryEdge = { from: string; to: string; fromPoint: Point; toPoint: Point }

export type SvgLoopPair = { sourceIndex: number; targetLoopIndex: number; targetIndex: number; distance: number }

export type SvgLoopPoint = { targetLoopIndex: number; targetIndex: number; distance: number }

export type SvgClipPathOutline = { points: Point[]; loops: Point[][] }

export type SvgShapeCommand =
  | { kind: 'line'; to: Point }
  | { kind: 'curve'; to: Point; control1: Point; control2?: Point }
  | { kind: 'close' }

export type SvgShapeSubpath = { start: Point; commands: SvgShapeCommand[] }

export type ShapeFitMode = 'stretch' | 'contain'

export type ShapeScaleOptions = {
  useVariable: boolean
  variableName: string
  offsetLeftVariableName?: string
  offsetTopVariableName?: string
}

export type ShapeCssPoint = { x: string; y: string }

export type ShapeCssCommand =
  | { kind: 'line'; to: ShapeCssPoint }
  | { kind: 'curve'; to: ShapeCssPoint; control1: ShapeCssPoint; control2?: ShapeCssPoint }
  | { kind: 'close' }

export type ShapeCssSubpath = { start: ShapeCssPoint; commands: ShapeCssCommand[] }

export type SvgShapeBounds = {
  minX: number
  maxX: number
  minY: number
  maxY: number
  width: number
  height: number
}

// All variable names default to empty: an empty name emits the raw value (e.g. 100cqw or 0.5)
// instead of var(--size, 100cqw) / var(--offset-left, 0.5). The placeholders below are only UI hints.
export const DEFAULT_SHAPE_SCALE_VARIABLE_NAME = ''

export const DEFAULT_SHAPE_OFFSET_LEFT_VARIABLE_NAME = ''

export const DEFAULT_SHAPE_OFFSET_TOP_VARIABLE_NAME = ''

export const DEFAULT_SHAPE_OFFSET_VALUE = 0.5

export const DEFAULT_SHAPE_SCALE_OPTIONS: ShapeScaleOptions = {
  useVariable: false,
  variableName: DEFAULT_SHAPE_SCALE_VARIABLE_NAME,
  offsetLeftVariableName: DEFAULT_SHAPE_OFFSET_LEFT_VARIABLE_NAME,
  offsetTopVariableName: DEFAULT_SHAPE_OFFSET_TOP_VARIABLE_NAME,
}

export const SVG_PARSE_CELL_LIMIT = 10000

export const SVG_POINT_EPSILON = 0.0001

export const SVG_ARC_KAPPA = 0.5522847498307936

export const CORNERS: CornerName[] = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft']

export const NONE_PRESET = 'None'

export const CUSTOM_PRESET = 'Custom'

export const NONE_SHAPE: NoneShape = { kind: 'none' }

export const CUSTOM_SHAPE: RawClipPathShape = { kind: 'raw', value: 'inherit', preset: CUSTOM_PRESET }

export const CSS_GLOBAL_CLIP_PATH_VALUES = new Set(['inherit', 'initial', 'unset', 'revert', 'revert-layer'])

export const CSS_GEOMETRY_BOX_CLIP_PATH_VALUES = new Set([
  'border-box',
  'content-box',
  'fill-box',
  'half-border-box',
  'margin-box',
  'padding-box',
  'stroke-box',
  'view-box',
])

export const DEFAULT_SHAPE_PATH_DATA = 'M56.8 43.2H100V56.8C76.2 56.8 56.8 76.2 56.8 100H43.2V56.8H0V43.2C23.8 43.2 43.2 23.8 43.2 0H56.8V43.2Z'

export const DEFAULT_SHAPE_VALUE = [
  'from 56.8% 43.2%',
  'line to 100% 43.2%',
  'line to 100% 56.8%',
  'curve to 56.8% 100% with 76.2% 56.8% / 56.8% 76.2%',
  'line to 43.2% 100%',
  'line to 43.2% 56.8%',
  'line to 0% 56.8%',
  'line to 0% 43.2%',
  'curve to 43.2% 0% with 23.8% 43.2% / 43.2% 23.8%',
  'line to 56.8% 0%',
  'line to 56.8% 43.2%',
  'close',
].join(', ')
