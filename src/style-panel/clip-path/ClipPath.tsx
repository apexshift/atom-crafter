import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import CodeEditor, { type CodeEditorTokenHighlight } from '../../ui/CodeEditor'
import SegmentedControl from '../components/SegmentedControl'
import { isInTextField } from '../../shortcuts/focus-context'
import './clip-path.css'
import { RefreshIcon, ChevronDownIcon, HelpCircleIcon, QuestionIcon } from '../../icons/index.ts'
import {
  clampValue,
  type ClipShape,
  type CornerName,
  type CornerRadius,
  CORNERS,
  type CssCoordinatePoint,
  type CssCoordinateValue,
  type CssUnitValue,
  DEFAULT_SHAPE_OFFSET_LEFT_VARIABLE_NAME,
  DEFAULT_SHAPE_OFFSET_TOP_VARIABLE_NAME,
  DEFAULT_SHAPE_OFFSET_VALUE,
  DEFAULT_SHAPE_PATH_DATA,
  DEFAULT_SHAPE_SCALE_OPTIONS,
  DEFAULT_SHAPE_SCALE_VARIABLE_NAME,
  DEFAULT_SHAPE_VALUE,
  formatClipPath,
  formatCodeValue,
  formatCssCoordinateValue,
  formatCssNumber,
  formatCssScaleNumber,
  formatCssUnitValue,
  formatPercent,
  formatRawEditableClipPath,
  formatShapeOffsetCoordinate,
  formatShapeOffsetPoint,
  formatShapeValueFromCssSubpaths,
  hasRoundedCorners,
  type InsetShape,
  isCssUnitValue,
  isNoneClipPathValue,
  makeInsetRadii,
  matchPreset,
  NONE_PRESET,
  NONE_SHAPE,
  normalizeClipPathValue,
  parseClipPathInput,
  parsePercent,
  parseSvgClipPathPolygon,
  parseSvgClipPathShape,
  type Point,
  type PolygonShape,
  PRESET_NAMES,
  PRESETS,
  type RawEditableClipPath,
  resolveShapeScaleVarNames,
  sanitizeShapeScaleVariableName,
  type ShapeCssPoint,
  type ShapeCssSubpath,
  type ShapeFitMode,
  shapeFromPolygonPoints,
  type ShapeFunctionShape,
  type ShapeOffsetBounds,
  type ShapeScaleOptions,
  shapesClose,
  shapesEqual,
  simplifySvgContour,
  splitShapeCommandList,
  splitTopLevelChar,
  splitTopLevelKeyword,
  splitTopLevelWhitespace,
  SVG_POINT_EPSILON,
} from './css'
import {
  boundsClose,
  type CanvasHandleBounds,
  type DragShapeOptions,
  type DragTarget,
  emptySnapGuides,
  handleFromDragTarget,
  handleKey,
  handleListIncludes,
  handlesMatch,
  type HandleTarget,
  insetBox,
  insetCornersForMode,
  type InsetModifierMode,
  insetModifierModeFromKeys,
  insetSideForHandle,
  insetSidesForMode,
  isInsetHandle,
  isInsetHandleAffected,
  isPolygonPointHandle,
  type KeyboardModifiers,
  mergeSnapGuides,
  moveContainModel,
  normalizeSnapGuides,
  offsetDuplicatePoint,
  oppositeInsetSide,
  pointAlignmentGuides,
  pointInRect,
  pointsNearlyEqual,
  type PolygonDisplayProjection,
  polygonHandleDisplayPoint,
  previousSurvivingPolygonIndex,
  rectFromPoints,
  remapPolygonIndexAfterDelete,
  resizeContainModel,
  type SelectionRect,
  SHAPE_OFFSET_TRAVEL_EPSILON,
  type ShapeContainModel,
  shapeResizeAnchorScale,
  shapeResizeCornerPoint,
  shapeSnapGuidesForBounds,
  type Side,
  snapDragPointForTarget,
  type SnapGuides,
  snappedShapeMoveDelta,
  uniqueHandles,
  updatePercentShapeForDrag,
} from './pointer'
import { type ClipPathWriter, createClipPathWriter } from './write'
type CssUnitPoint = { x: CssUnitValue; y: CssUnitValue }
type ArrowKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown'

type CanvasSize = { width: number; height: number }
type PolygonSelectionDrag = {
  pointerId: number
  start: Point
  current: Point
  startClient: Point
  didMove: boolean
  additive: boolean
  baseHandles: Array<Extract<HandleTarget, { kind: 'polygon-point' }>>
}
type ShapeTransformDrag = {
  pointerId: number
  mode: 'move' | 'resize'
  corner?: CornerName
  start: Point
  before: ShapeFunctionShape
  bounds: SelectionRect
  fitMode: ShapeFitMode
  scaleOptions: ShapeScaleOptions
}
type ShapeOffsetCoordinate = {
  axis: 'x' | 'y'
  u: number
  size: number
  offset: number
  span: number
  sizeVar: string
  offsetVar: string
}
type ClipPathStyleOrigin = 'none' | 'current'
type PastedShapeSvgCache = {
  source: string
  stretch: ShapeFunctionShape
  contain: ShapeFunctionShape
}
type ShortcutHelpItem = { keys: string; description: string }
type ShortcutHelpGroup = { title: string; items: ShortcutHelpItem[] }

const SHAPE_SCALE_VARIABLE_PLACEHOLDER = '--size'
const SHAPE_OFFSET_LEFT_VARIABLE_PLACEHOLDER = '--offset-left'
const SHAPE_OFFSET_TOP_VARIABLE_PLACEHOLDER = '--offset-top'
const HISTORY_LIMIT = 100
const HANDLE_SIZE_PX = 12
const KEYBOARD_STEP = 1
const KEYBOARD_FAST_STEP = 10
const KEYBOARD_REPEAT_DELAY_MS = 300
const KEYBOARD_REPEAT_MS = 60
const SELECTION_DRAG_THRESHOLD_PX = 4
const ARROW_KEYS: ArrowKey[] = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']

function formatCssCoordinateValueForPreview(value: CssCoordinateValue, axis?: 'x' | 'y', size?: CanvasSize) {
  const formatted = formatCssCoordinateValue(value)
  return axis && size ? previewCssCoordinateToken(formatted, axis, size) : addPreviewVariableFallbacks(formatted)
}

function formatCssUnitPoint(point: CssUnitPoint) {
  return `${formatCssUnitValue(point.x)} ${formatCssUnitValue(point.y)}`
}

function formatCqw(value: number) {
  return `${formatCssNumber(value)}cqw`
}

// Coerce free-text into a valid CSS custom-property name (e.g. "Element Size" -> "--element-size").
// An already-valid `--name` is left untouched so existing variables keep their casing.
function formatShapeVariableName(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return ''
  if (/^--[a-zA-Z0-9_-]+$/.test(trimmed)) return trimmed
  const body = trimmed
    .replace(/^-+/, '')                     // drop leading dashes (re-added as the -- prefix)
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2') // camelCase -> kebab-case
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')          // spaces & other invalid chars -> hyphen
    .replace(/-+/g, '-')                    // collapse repeated hyphens
    .replace(/^-+|-+$/g, '')                // trim leading/trailing hyphens
  return body ? `--${body}` : ''
}

function cornerLabel(corner: CornerName) {
  if (corner === 'topLeft') return 'top left'
  if (corner === 'topRight') return 'top right'
  if (corner === 'bottomRight') return 'bottom right'
  return 'bottom left'
}

const HANDLE_COLOR_CLASSES = [
  'clip-path_color-a',
  'clip-path_color-b',
  'clip-path_color-c',
  'clip-path_color-d',
  'clip-path_color-e',
  'clip-path_color-f',
  'clip-path_color-g',
  'clip-path_color-h',
]

function handleColorClass(handle: HandleTarget) {
  if (handle.kind === 'polygon-point') return HANDLE_COLOR_CLASSES[handle.index % HANDLE_COLOR_CLASSES.length]
  if (handle.kind === 'circle-center' || handle.kind === 'ellipse-center') return 'clip-path_color-center'
  if (handle.kind === 'circle-radius' || handle.kind === 'ellipse-rx' || handle.kind === 'inset-top') return 'clip-path_color-a'
  if (handle.kind === 'ellipse-ry' || handle.kind === 'inset-right') return 'clip-path_color-b'
  if (handle.kind === 'inset-bottom') return 'clip-path_color-c'
  if (handle.kind === 'inset-left') return 'clip-path_color-d'
  if (handle.kind === 'inset-radius') return HANDLE_COLOR_CLASSES[(CORNERS.indexOf(handle.corner) + 4) % HANDLE_COLOR_CLASSES.length]
  return 'clip-path_color-a'
}

function polygonPointColorClass(index: number, colorClasses: string[] = []) {
  return colorClasses[index] || HANDLE_COLOR_CLASSES[index % HANDLE_COLOR_CLASSES.length]
}

function normalizePolygonPointColors(count: number, colors: string[] = []) {
  return Array.from({ length: count }, (_, index) => polygonPointColorClass(index, colors))
}

function nextPolygonPointColor(colors: string[], insertIndex: number) {
  const blocked = new Set([colors[insertIndex - 1], colors[insertIndex]].filter(Boolean))
  const unusedColor = HANDLE_COLOR_CLASSES.find((colorClass) => !colors.includes(colorClass) && !blocked.has(colorClass))
  if (unusedColor) return unusedColor
  return HANDLE_COLOR_CLASSES.find((colorClass) => !blocked.has(colorClass)) || HANDLE_COLOR_CLASSES[0]
}

function shorthandGroups<T>(items: T[], count = items.length) {
  // eslint-disable-next-line local/no-unvalidated-assertion
  if (count <= 1) return items.length ? [[items[0], items[1], items[2], items[3]].filter(Boolean) as T[]] : []
  if (count === 2) return [[items[0], items[2]], [items[1], items[3]]]
  if (count === 3) return [[items[0]], [items[1], items[3]], [items[2]]]
  return [[items[0]], [items[1]], [items[2]], [items[3]]]
}

function formatShapeValueFromLoops(loops: Point[][]) {
  const [firstLoop, ...restLoops] = loops
  if (!firstLoop?.length) return DEFAULT_SHAPE_VALUE

  const loopCommands = (points: Point[], isFirstLoop: boolean) => {
    const [firstPoint, ...restPoints] = points
    if (!firstPoint) return []

    return [
      `${isFirstLoop ? 'from' : 'move to'} ${formatPercent(firstPoint.x)} ${formatPercent(firstPoint.y)}`,
      ...restPoints.map((point) => `line to ${formatPercent(point.x)} ${formatPercent(point.y)}`),
      'close',
    ]
  }

  return [
    ...loopCommands(firstLoop, true),
    ...restLoops.flatMap((loop) => loopCommands(loop, false)),
  ].join(', ')
}

function formatPathDataFromLoops(loops: Point[][]) {
  const commands = loops.flatMap((points) => {
    const [firstPoint, ...restPoints] = points
    if (!firstPoint) return []

    return [
      `M${firstPoint.x} ${firstPoint.y}`,
      ...restPoints.map((point) => `L${point.x} ${point.y}`),
      'Z',
    ]
  })

  return commands.length ? commands.join('') : DEFAULT_SHAPE_PATH_DATA
}

function shapeFromPointLoops(loops: Point[][]): ShapeFunctionShape {
  const normalizedLoops = loops.map(simplifySvgContour).filter((loop) => loop.length >= 3)
  if (!normalizedLoops.length) return shapeFromPolygonPoints([])

  return {
    kind: 'shape',
    value: formatShapeValueFromLoops(normalizedLoops),
    fillRule: normalizedLoops.length > 1 ? 'evenodd' : undefined,
    pathData: formatPathDataFromLoops(normalizedLoops),
  }
}

function fitPointsToPercentBox(points: Point[]) {
  if (!points.length) return null

  const minX = Math.min(...points.map((point) => point.x))
  const maxX = Math.max(...points.map((point) => point.x))
  const minY = Math.min(...points.map((point) => point.y))
  const maxY = Math.max(...points.map((point) => point.y))
  const width = maxX - minX
  const height = maxY - minY
  if (width <= SVG_POINT_EPSILON || height <= SVG_POINT_EPSILON) return null

  return points.map((point) => ({
    x: ((point.x - minX) / width) * 100,
    y: ((point.y - minY) / height) * 100,
  }))
}

function fitPointLoopsToPercentBox(loops: Point[][]) {
  const points = loops.flat()
  if (!points.length) return null

  const minX = Math.min(...points.map((point) => point.x))
  const maxX = Math.max(...points.map((point) => point.x))
  const minY = Math.min(...points.map((point) => point.y))
  const maxY = Math.max(...points.map((point) => point.y))
  const width = maxX - minX
  const height = maxY - minY
  if (width <= SVG_POINT_EPSILON || height <= SVG_POINT_EPSILON) return null

  return loops.map((loop) => loop.map((point) => ({
    x: ((point.x - minX) / width) * 100,
    y: ((point.y - minY) / height) * 100,
  })))
}

function formatShapeContainCoordinate(offset: number, options: ShapeScaleOptions = DEFAULT_SHAPE_SCALE_OPTIONS) {
  const sign = offset < 0 ? '-' : '+'
  const amount = Math.abs(offset)
  if (options.useVariable) {
    const variableName = sanitizeShapeScaleVariableName(options.variableName)
    if (variableName) {
      return `calc(50% ${sign} ${formatCssScaleNumber(amount / 100)} * var(${variableName}, 100cqw))`
    }
  }
  return `calc(50% ${sign} ${formatCqw(amount)})`
}

// Decompose a set of canvas points (0..100, 50 = center) into the offset model: size stays 100
// (the shape's width lives in WU), with OL/OT derived from the shape's near-edge position so the
// on-canvas appearance is preserved.
function shapeOffsetBoundsFromCanvasPoints(points: Point[]): ShapeOffsetBounds | null {
  if (!points.length) return null
  const axs = points.map((point) => (point.x - 50) / 100)
  const ays = points.map((point) => (point.y - 50) / 100)
  const minAx = Math.min(...axs)
  const minAy = Math.min(...ays)
  const wu = Math.max(...axs) - minAx
  const hu = Math.max(...ays) - minAy
  const size = 100
  const travelX = 100 - wu * size
  const travelY = 100 - hu * size
  // |travel| ~ 0 means the shape fills the axis; OL/OT are then indeterminate, so default to centered.
  const ol = Math.abs(travelX) > SHAPE_OFFSET_TRAVEL_EPSILON ? (50 + minAx * 100) / travelX : DEFAULT_SHAPE_OFFSET_VALUE
  const ot = Math.abs(travelY) > SHAPE_OFFSET_TRAVEL_EPSILON ? (50 + minAy * 100) / travelY : DEFAULT_SHAPE_OFFSET_VALUE
  return { minAx, minAy, wu, hu, size, ol, ot }
}

function addPreviewVariableFallbacks(value: string) {
  return value.replace(/var\(\s*(--[a-zA-Z0-9_-]+)\s*\)/g, 'var($1, 1rem)')
}

function previewAxisSize(axis: 'x' | 'y', size: CanvasSize) {
  return axis === 'x' ? size.width : size.height
}

function previewUnitPx(unit: string, axis: 'x' | 'y', size: CanvasSize) {
  const axisSize = previewAxisSize(axis, size)
  const normalized = unit.toLowerCase()
  const pxUnit = axisSize / 1600

  if (normalized === '%') return axisSize / 100
  if (normalized === 'px') return pxUnit
  if (normalized === 'em' || normalized === 'rem' || normalized === 'lh' || normalized === 'rlh') return axisSize / 100
  if (normalized === 'ch' || normalized === 'ex') return axisSize / 200
  if (normalized === 'vw' || normalized === 'svw' || normalized === 'lvw' || normalized === 'dvw') return size.width / 100
  if (normalized === 'vh' || normalized === 'svh' || normalized === 'lvh' || normalized === 'dvh') return size.height / 100
  if (normalized === 'vmin' || normalized === 'svmin' || normalized === 'lvmin' || normalized === 'dvmin') return Math.min(size.width, size.height) / 100
  if (normalized === 'vmax' || normalized === 'svmax' || normalized === 'lvmax' || normalized === 'dvmax') return Math.max(size.width, size.height) / 100
  if (normalized === 'cqw' || normalized === 'cqi') return size.width / 100
  if (normalized === 'cqh' || normalized === 'cqb') return size.height / 100
  if (normalized === 'cqmin') return Math.min(size.width, size.height) / 100
  if (normalized === 'cqmax') return Math.max(size.width, size.height) / 100
  if (normalized === 'in') return 96 * pxUnit
  if (normalized === 'cm') return (96 / 2.54) * pxUnit
  if (normalized === 'mm') return (96 / 25.4) * pxUnit
  if (normalized === 'q') return (96 / 101.6) * pxUnit
  if (normalized === 'pt') return (96 / 72) * pxUnit
  if (normalized === 'pc') return 16 * pxUnit
  return axisSize / 100
}

function previewCssLengthPercentageToken(token: string, axis: 'x' | 'y', size: CanvasSize) {
  const match = token.trim().match(/^([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)(%|[a-z][a-z0-9]*)$/i)
  if (!match) return token

  const value = Number(match[1])
  if (!Number.isFinite(value)) return token

  const unit = match[2]
  const axisSize = previewAxisSize(axis, size)
  if (axisSize <= 0) return token
  const percent = unit === '%'
    ? value
    : (value * previewUnitPx(unit, axis, size) / axisSize) * 100
  return `${formatCssScaleNumber(percent)}%`
}

function addPreviewVariableFallbacksForAxis(value: string, axis: 'x' | 'y', size: CanvasSize) {
  const fallback = previewCssLengthPercentageToken('1rem', axis, size)
  return value.replace(/var\(\s*(--[a-zA-Z0-9_-]+)\s*\)/g, `var($1, ${fallback})`)
}

function previewCssCoordinateToken(value: string, axis: 'x' | 'y', size: CanvasSize) {
  const withFallbacks = addPreviewVariableFallbacksForAxis(value, axis, size)
  return withFallbacks.replace(
    /([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)(%|[a-z][a-z0-9]*)\b/gi,
    (match, number: string, unit: string, offset: number, source: string) => {
      const previous = source[offset - 1]
      if (previous && /[a-zA-Z0-9_-]/.test(previous)) return match
      return previewCssLengthPercentageToken(`${number}${unit}`, axis, size)
    },
  )
}

function formatCssUnitValueForPreview(value: CssUnitValue, axis: 'x' | 'y', size: CanvasSize) {
  return previewCssCoordinateToken(formatCssUnitValue(value), axis, size)
}

function expandCssShorthandTokens(tokens: string[]) {
  const first = tokens[0] || '0%'
  return [
    first,
    tokens[1] || first,
    tokens[2] || first,
    tokens[3] || tokens[1] || first,
  ]
}

function formatRawEditableClipPathForPreview(editable: RawEditableClipPath, size: CanvasSize) {
  if (editable.kind === 'polygon') {
    const prefix = editable.fillRule ? `${editable.fillRule}, ` : ''
    const points = editable.points
      .map((point) => `${formatCssCoordinateValueForPreview(point.x, 'x', size)} ${formatCssCoordinateValueForPreview(point.y, 'y', size)}`)
      .join(', ')
    return `polygon(${prefix}${points})`
  }

  if (editable.kind === 'circle') {
    return [
      `circle(${formatCssUnitValueForPreview(editable.radius, 'x', size)}`,
      `at ${formatCssUnitValueForPreview(editable.cx, 'x', size)} ${formatCssUnitValueForPreview(editable.cy, 'y', size)})`,
    ].join(' ')
  }

  if (editable.kind === 'ellipse') {
    return [
      `ellipse(${formatCssUnitValueForPreview(editable.rx, 'x', size)} ${formatCssUnitValueForPreview(editable.ry, 'y', size)}`,
      `at ${formatCssUnitValueForPreview(editable.cx, 'x', size)} ${formatCssUnitValueForPreview(editable.cy, 'y', size)})`,
    ].join(' ')
  }

  const sides = [
    formatCssUnitValueForPreview(editable.top, 'y', size),
    formatCssUnitValueForPreview(editable.right, 'x', size),
    formatCssUnitValueForPreview(editable.bottom, 'y', size),
    formatCssUnitValueForPreview(editable.left, 'x', size),
  ].join(' ')
  if (!editable.radii) return `inset(${sides})`

  const horizontalValues = expandCssUnitValues(editable.radii.horizontal)
  const verticalValues = expandCssUnitValues(editable.radii.vertical || editable.radii.horizontal)
  const horizontal = horizontalValues.map((value) => formatCssUnitValueForPreview(value, 'x', size)).join(' ')
  const vertical = verticalValues.map((value) => formatCssUnitValueForPreview(value, 'y', size)).join(' ')
  return `inset(${sides} round ${horizontal}${horizontal === vertical ? '' : ` / ${vertical}`})`
}

function formatShapeFunctionForPreview(shape: ShapeFunctionShape, size: CanvasSize) {
  const subpaths = parseShapeCssSubpaths(shape.value)
  const prefix = shape.fillRule && shape.fillRule !== 'nonzero' ? `${shape.fillRule} ` : ''
  if (!subpaths) return `shape(${prefix}${addPreviewVariableFallbacks(shape.value)})`

  const transformed = mapShapeCssSubpathPoints(subpaths, (point) => ({
    x: previewCssCoordinateToken(point.x, 'x', size),
    y: previewCssCoordinateToken(point.y, 'y', size),
  }))
  return `shape(${prefix}${formatShapeValueFromCssSubpaths(transformed)})`
}

function formatRawClipPathStringForPreview(value: string, size: CanvasSize) {
  const polygonMatch = value.match(/^polygon\s*\((.*)\)$/is)
  if (polygonMatch) {
    const parts = splitShapeCommandList(polygonMatch[1])
    const fillRule = /^(evenodd|nonzero)$/i.test(parts[0] || '') ? parts[0] : null
    const pointParts = fillRule ? parts.slice(1) : parts
    const points = pointParts.map((part) => {
      const tokens = splitTopLevelWhitespace(part)
      return tokens.length === 2
        ? `${previewCssCoordinateToken(tokens[0], 'x', size)} ${previewCssCoordinateToken(tokens[1], 'y', size)}`
        : part
    })
    return `polygon(${[fillRule, ...points].filter(Boolean).join(', ')})`
  }

  const circleMatch = value.match(/^circle\s*\((.*)\)$/is)
  if (circleMatch) {
    const [radiusPart, centerPart] = splitTopLevelKeyword(circleMatch[1], 'at')
    const radiusTokens = splitTopLevelWhitespace(radiusPart)
    const centerTokens = centerPart ? splitTopLevelWhitespace(centerPart) : []
    const radius = radiusTokens[0] ? previewCssCoordinateToken(radiusTokens[0], 'x', size) : radiusPart
    const center = centerTokens.length === 2
      ? ` at ${previewCssCoordinateToken(centerTokens[0], 'x', size)} ${previewCssCoordinateToken(centerTokens[1], 'y', size)}`
      : centerPart
        ? ` at ${centerPart}`
        : ''
    return `circle(${radius}${center})`
  }

  const ellipseMatch = value.match(/^ellipse\s*\((.*)\)$/is)
  if (ellipseMatch) {
    const [radiiPart, centerPart] = splitTopLevelKeyword(ellipseMatch[1], 'at')
    const radii = splitTopLevelWhitespace(radiiPart)
    const centerTokens = centerPart ? splitTopLevelWhitespace(centerPart) : []
    const previewRadii = radii.length === 2
      ? `${previewCssCoordinateToken(radii[0], 'x', size)} ${previewCssCoordinateToken(radii[1], 'y', size)}`
      : radiiPart
    const center = centerTokens.length === 2
      ? ` at ${previewCssCoordinateToken(centerTokens[0], 'x', size)} ${previewCssCoordinateToken(centerTokens[1], 'y', size)}`
      : centerPart
        ? ` at ${centerPart}`
        : ''
    return `ellipse(${previewRadii}${center})`
  }

  const insetMatch = value.match(/^inset\s*\((.*)\)$/is)
  if (insetMatch) {
    const [insetPart, roundPart] = splitTopLevelKeyword(insetMatch[1], 'round')
    const sides = splitTopLevelWhitespace(insetPart)
    const previewSides = sides.length >= 1 && sides.length <= 4
      ? expandCssShorthandTokens(sides).map((token, index) => (
        previewCssCoordinateToken(token, index % 2 === 0 ? 'y' : 'x', size)
      )).join(' ')
      : insetPart
    if (!roundPart) return `inset(${previewSides})`

    const radiusParts = splitTopLevelChar(roundPart, '/')
    const horizontalTokens = splitTopLevelWhitespace(radiusParts[0] || '')
    const verticalTokens = splitTopLevelWhitespace(radiusParts[1] || radiusParts[0] || '')
    const horizontal = expandCssShorthandTokens(horizontalTokens)
      .map((token) => previewCssCoordinateToken(token, 'x', size))
      .join(' ')
    const vertical = expandCssShorthandTokens(verticalTokens)
      .map((token) => previewCssCoordinateToken(token, 'y', size))
      .join(' ')
    return `inset(${previewSides} round ${horizontal}${horizontal === vertical ? '' : ` / ${vertical}`})`
  }

  return addPreviewVariableFallbacks(value)
}

function formatClipPathForPreview(shape: ClipShape, css: string, size: CanvasSize | null) {
  if (shape.kind === 'none') return 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)'
  if (!size) return addPreviewVariableFallbacks(css)
  if (shape.kind === 'raw') {
    return shape.editable
      ? formatRawEditableClipPathForPreview(shape.editable, size)
      : formatRawClipPathStringForPreview(shape.value, size)
  }
  if (shape.kind === 'shape') return formatShapeFunctionForPreview(shape, size)
  return addPreviewVariableFallbacks(css)
}

function tokenRangesFromParts(value: string, parts: string[]) {
  const ranges: Array<{ from: number; to: number }> = []
  let searchFrom = 0

  parts.forEach((part) => {
    const token = part.trim()
    if (!token) return
    const index = value.indexOf(token, searchFrom)
    if (index < 0) return
    ranges.push({ from: index, to: index + token.length })
    searchFrom = index + token.length
  })

  return ranges
}

function functionContentRange(value: string) {
  const open = value.indexOf('(')
  const close = value.lastIndexOf(')')
  return open >= 0 && close > open ? { from: open + 1, to: close, content: value.slice(open + 1, close) } : null
}

function splitPolygonCoordinateTokens(value: string) {
  const range = functionContentRange(value)
  if (!range) return []
  const parts = splitShapeCommandList(range.content)
  const pointParts = /^(evenodd|nonzero)$/i.test(parts[0] || '') ? parts.slice(1) : parts
  return pointParts.flatMap((part) => splitTopLevelWhitespace(part))
}

function splitCircleCoordinateTokens(value: string) {
  const range = functionContentRange(value)
  if (!range) return []
  const [radiusPart, centerPart] = splitTopLevelKeyword(range.content, 'at')
  return [
    ...splitTopLevelWhitespace(radiusPart),
    ...(centerPart ? splitTopLevelWhitespace(centerPart) : []),
  ]
}

function splitEllipseCoordinateTokens(value: string) {
  return splitCircleCoordinateTokens(value)
}

function splitInsetCoordinateTokens(value: string) {
  const range = functionContentRange(value)
  if (!range) return []
  const [insetPart, roundPart] = splitTopLevelKeyword(range.content, 'round')
  const tokens = [...splitTopLevelWhitespace(insetPart)]
  if (!roundPart) return tokens

  splitTopLevelChar(roundPart, '/').forEach((part) => {
    tokens.push(...splitTopLevelWhitespace(part))
  })
  return tokens
}

function clipPathValueTokenRanges(value: string, shape: ClipShape) {
  if (shape.kind === 'polygon' || (shape.kind === 'raw' && shape.editable?.kind === 'polygon')) {
    return tokenRangesFromParts(value, splitPolygonCoordinateTokens(value))
  }
  if (shape.kind === 'circle' || (shape.kind === 'raw' && shape.editable?.kind === 'circle')) {
    return tokenRangesFromParts(value, splitCircleCoordinateTokens(value))
  }
  if (shape.kind === 'ellipse' || (shape.kind === 'raw' && shape.editable?.kind === 'ellipse')) {
    return tokenRangesFromParts(value, splitEllipseCoordinateTokens(value))
  }
  if (shape.kind === 'inset' || (shape.kind === 'raw' && shape.editable?.kind === 'inset')) {
    return tokenRangesFromParts(value, splitInsetCoordinateTokens(value))
  }
  return []
}

function codeTokenClassName(colorClass: string) {
  return `clip-path_code-token ${colorClass}`
}

type ClipPathCodeHighlight = CodeEditorTokenHighlight & {
  colorClass: string
  handles: HandleTarget[]
}

function buildClipPathCodeHighlights(shape: ClipShape, value: string, polygonPointColors: string[] = []): ClipPathCodeHighlight[] {
  const ranges = clipPathValueTokenRanges(value, shape)
  const highlights: ClipPathCodeHighlight[] = []
  const addHighlight = (range: { from: number; to: number } | undefined, handles: HandleTarget[], colorClass = handleColorClass(handles[0])) => {
    if (!range) return
    highlights.push({ ...range, handles, colorClass, className: codeTokenClassName(colorClass) })
  }

  if (shape.kind === 'raw' && shape.editable) {
    const editable = shape.editable

    if (editable.kind === 'polygon') {
      editable.points.forEach((_, index) => {
        const handle: HandleTarget = { kind: 'polygon-point', index }
        const colorClass = polygonPointColorClass(index, polygonPointColors)
        addHighlight(ranges[index * 2], [handle], colorClass)
        addHighlight(ranges[index * 2 + 1], [handle], colorClass)
      })
      return highlights
    }

    if (editable.kind === 'circle') {
      const radiusHandle: HandleTarget = { kind: 'circle-radius' }
      const centerHandle: HandleTarget = { kind: 'circle-center' }
      addHighlight(ranges[0], [radiusHandle])
      addHighlight(ranges[1], [centerHandle])
      addHighlight(ranges[2], [centerHandle])
      return highlights
    }

    if (editable.kind === 'ellipse') {
      const rxHandle: HandleTarget = { kind: 'ellipse-rx' }
      const ryHandle: HandleTarget = { kind: 'ellipse-ry' }
      const centerHandle: HandleTarget = { kind: 'ellipse-center' }
      addHighlight(ranges[0], [rxHandle])
      addHighlight(ranges[1], [ryHandle])
      addHighlight(ranges[2], [centerHandle])
      addHighlight(ranges[3], [centerHandle])
      return highlights
    }

    if (editable.kind === 'inset') {
      const roundMatch = value.match(/\bround\b/i)
      const roundIndex = roundMatch?.index ?? -1
      const sideRanges = roundIndex >= 0 ? ranges.filter((range) => range.from < roundIndex) : ranges
      const radiusRanges = roundIndex >= 0 ? ranges.filter((range) => range.from > roundIndex) : []
      const sideHandles: HandleTarget[] = [
        { kind: 'inset-top' },
        { kind: 'inset-right' },
        { kind: 'inset-bottom' },
        { kind: 'inset-left' },
      ]
      shorthandGroups(sideHandles, sideRanges.length).forEach((handles, index) => {
        addHighlight(sideRanges[index], handles, HANDLE_COLOR_CLASSES[index % HANDLE_COLOR_CLASSES.length])
      })

      const radiusHandles: HandleTarget[] = CORNERS.map((corner) => ({ kind: 'inset-radius', corner }))
      const slashIndex = roundIndex >= 0 ? value.indexOf('/', roundIndex) : -1
      const horizontalRadiusRanges = slashIndex >= 0
        ? radiusRanges.filter((range) => range.from < slashIndex)
        : radiusRanges
      const verticalRadiusRanges = slashIndex >= 0
        ? radiusRanges.filter((range) => range.from > slashIndex)
        : []

      shorthandGroups(radiusHandles, horizontalRadiusRanges.length).forEach((handles, index) => {
        addHighlight(horizontalRadiusRanges[index], handles, HANDLE_COLOR_CLASSES[(index + 4) % HANDLE_COLOR_CLASSES.length])
      })
      shorthandGroups(radiusHandles, verticalRadiusRanges.length).forEach((handles, index) => {
        addHighlight(verticalRadiusRanges[index], handles, HANDLE_COLOR_CLASSES[(index + 4) % HANDLE_COLOR_CLASSES.length])
      })
      return highlights
    }
  }

  if (shape.kind === 'polygon') {
    shape.points.forEach((_, index) => {
      const handle: HandleTarget = { kind: 'polygon-point', index }
      const colorClass = polygonPointColorClass(index, polygonPointColors)
      addHighlight(ranges[index * 2], [handle], colorClass)
      addHighlight(ranges[index * 2 + 1], [handle], colorClass)
    })
    return highlights
  }

  if (shape.kind === 'circle') {
    const radiusHandle: HandleTarget = { kind: 'circle-radius' }
    const centerHandle: HandleTarget = { kind: 'circle-center' }
    addHighlight(ranges[0], [radiusHandle])
    addHighlight(ranges[1], [centerHandle])
    addHighlight(ranges[2], [centerHandle])
    return highlights
  }

  if (shape.kind === 'ellipse') {
    const rxHandle: HandleTarget = { kind: 'ellipse-rx' }
    const ryHandle: HandleTarget = { kind: 'ellipse-ry' }
    const centerHandle: HandleTarget = { kind: 'ellipse-center' }
    addHighlight(ranges[0], [rxHandle])
    addHighlight(ranges[1], [ryHandle])
    addHighlight(ranges[2], [centerHandle])
    addHighlight(ranges[3], [centerHandle])
    return highlights
  }

  if (shape.kind === 'inset') {
    const roundMatch = value.match(/\bround\b/i)
    const roundIndex = roundMatch?.index ?? -1
    const sideRanges = roundIndex >= 0 ? ranges.filter((range) => range.from < roundIndex) : ranges
    const radiusRanges = roundIndex >= 0 ? ranges.filter((range) => range.from > roundIndex) : []
    const sideHandles: HandleTarget[] = [
      { kind: 'inset-top' },
      { kind: 'inset-right' },
      { kind: 'inset-bottom' },
      { kind: 'inset-left' },
    ]
    shorthandGroups(sideHandles, sideRanges.length).forEach((handles, index) => {
      addHighlight(sideRanges[index], handles, HANDLE_COLOR_CLASSES[index % HANDLE_COLOR_CLASSES.length])
    })

    const radiusHandles: HandleTarget[] = CORNERS.map((corner) => ({ kind: 'inset-radius', corner }))
    const slashIndex = roundIndex >= 0 ? value.indexOf('/', roundIndex) : -1
    const horizontalRadiusRanges = slashIndex >= 0
      ? radiusRanges.filter((range) => range.from < slashIndex)
      : radiusRanges
    const verticalRadiusRanges = slashIndex >= 0
      ? radiusRanges.filter((range) => range.from > slashIndex)
      : []

    shorthandGroups(radiusHandles, horizontalRadiusRanges.length).forEach((handles, index) => {
      addHighlight(horizontalRadiusRanges[index], handles, HANDLE_COLOR_CLASSES[(index + 4) % HANDLE_COLOR_CLASSES.length])
    })
    shorthandGroups(radiusHandles, verticalRadiusRanges.length).forEach((handles, index) => {
      addHighlight(verticalRadiusRanges[index], handles, HANDLE_COLOR_CLASSES[(index + 4) % HANDLE_COLOR_CLASSES.length])
    })
  }

  return highlights
}

const SHAPE_ABSOLUTE_NUMBER = '(?:\\d+\\.?\\d*|\\.\\d+)'
const SHAPE_SIGNED_NUMBER = `[-+]?${SHAPE_ABSOLUTE_NUMBER}`
const SHAPE_CQW_COORDINATE_PATTERN = [
  'calc\\(\\s*(?:',
  `50%\\s*([+-])\\s*(${SHAPE_ABSOLUTE_NUMBER})cqw`,
  '|',
  `(${SHAPE_SIGNED_NUMBER})cqw\\s*\\+\\s*50%`,
  ')\\s*\\)',
].join('')
const SHAPE_MIN_COORDINATE_PATTERN = [
  'calc\\(\\s*50%\\s*([+-])\\s*min\\(\\s*',
  `(${SHAPE_ABSOLUTE_NUMBER})cqw\\s*,\\s*${SHAPE_ABSOLUTE_NUMBER}cqh`,
  '\\s*\\)\\s*\\)',
].join('')
const SHAPE_SCALE_COORDINATE_PATTERN = [
  'calc\\(\\s*50%\\s*([+-])\\s*',
  `(${SHAPE_ABSOLUTE_NUMBER})\\s*\\*\\s*var\\(\\s*([a-zA-Z0-9_-]+)\\s*,\\s*100cqw\\s*\\)`,
  '\\s*\\)',
].join('')
// New contain encoding, per axis. The size and offset terms are each either var(name, value)
// or a bare value:
//   x: calc(Ux * <size> + <offset> * (100cqw - WU * <size>))
//   y: calc(Uy * <size> + <offset> * (100cqh - HU * <size>))
// Capture groups: 1=u, 2=sizeVar, 3=S(var form), 4=S(raw form), 5=offsetVar,
//                 6=offset(var form), 7=offset(raw form), 8=span.
const SHAPE_VAR_NAME = '([a-zA-Z0-9_-]+)'
// Size token: var(name, S cqw) or a bare S cqw (capturing name + both number forms).
const SHAPE_SIZE_TOKEN = `(?:var\\(\\s*${SHAPE_VAR_NAME}\\s*,\\s*(${SHAPE_ABSOLUTE_NUMBER})cqw\\s*\\)|(${SHAPE_ABSOLUTE_NUMBER})cqw)`
// Second size occurrence inside the travel term — match either form, capture nothing.
const SHAPE_SIZE_TOKEN_LOOSE = `(?:var\\(\\s*[a-zA-Z0-9_-]+\\s*,\\s*${SHAPE_ABSOLUTE_NUMBER}cqw\\s*\\)|${SHAPE_ABSOLUTE_NUMBER}cqw)`
const buildShapeOffsetCoordinatePattern = (travelUnit: string) => [
  'calc\\(\\s*',
  `(${SHAPE_SIGNED_NUMBER})\\s*\\*\\s*${SHAPE_SIZE_TOKEN}`,
  '\\s*\\+\\s*',
  `(?:var\\(\\s*${SHAPE_VAR_NAME}\\s*,\\s*(${SHAPE_SIGNED_NUMBER})\\s*\\)|(${SHAPE_SIGNED_NUMBER}))`,
  `\\s*\\*\\s*\\(\\s*100${travelUnit}\\s*-\\s*(${SHAPE_ABSOLUTE_NUMBER})\\s*\\*\\s*${SHAPE_SIZE_TOKEN_LOOSE}\\s*\\)`,
  '\\s*\\)',
].join('')
const SHAPE_OFFSET_COORDINATE_PATTERN_X = buildShapeOffsetCoordinatePattern('cqw')
const SHAPE_OFFSET_COORDINATE_PATTERN_Y = buildShapeOffsetCoordinatePattern('cqh')
const SHAPE_OFFSET_COORDINATE_X_RE = new RegExp(`^${SHAPE_OFFSET_COORDINATE_PATTERN_X}`, 'i')
const SHAPE_OFFSET_COORDINATE_Y_RE = new RegExp(`^${SHAPE_OFFSET_COORDINATE_PATTERN_Y}`, 'i')
const SHAPE_OFFSET_COORDINATE_X_EXACT_RE = new RegExp(`^${SHAPE_OFFSET_COORDINATE_PATTERN_X}$`, 'i')
const SHAPE_OFFSET_COORDINATE_Y_EXACT_RE = new RegExp(`^${SHAPE_OFFSET_COORDINATE_PATTERN_Y}$`, 'i')
const SHAPE_OFFSET_LEFT_VARIABLE_NAME_RE = new RegExp(SHAPE_OFFSET_COORDINATE_PATTERN_X, 'i')
const SHAPE_OFFSET_TOP_VARIABLE_NAME_RE = new RegExp(SHAPE_OFFSET_COORDINATE_PATTERN_Y, 'i')
// Offset patterns must come first so the longer, more specific match wins coordinate splitting.
const SHAPE_CALC_COORDINATE_RE = new RegExp(`^(?:${SHAPE_OFFSET_COORDINATE_PATTERN_X}|${SHAPE_OFFSET_COORDINATE_PATTERN_Y}|${SHAPE_MIN_COORDINATE_PATTERN}|${SHAPE_SCALE_COORDINATE_PATTERN}|${SHAPE_CQW_COORDINATE_PATTERN})`, 'i')
const SHAPE_CQW_COORDINATE_EXACT_RE = new RegExp(`^${SHAPE_CQW_COORDINATE_PATTERN}$`, 'i')
const SHAPE_MIN_COORDINATE_EXACT_RE = new RegExp(`^${SHAPE_MIN_COORDINATE_PATTERN}$`, 'i')
const SHAPE_SCALE_COORDINATE_RE = new RegExp(`^${SHAPE_SCALE_COORDINATE_PATTERN}`, 'i')
const SHAPE_SCALE_COORDINATE_EXACT_RE = new RegExp(`^${SHAPE_SCALE_COORDINATE_PATTERN}$`, 'i')
const SHAPE_SCALE_VARIABLE_NAME_RE = new RegExp(SHAPE_SCALE_COORDINATE_PATTERN, 'i')

function parseShapeOffsetCoordinate(value: string, exact = false): ShapeOffsetCoordinate | null {
  const trimmed = value.trim()
  const xMatch = trimmed.match(exact ? SHAPE_OFFSET_COORDINATE_X_EXACT_RE : SHAPE_OFFSET_COORDINATE_X_RE)
  const match = xMatch || trimmed.match(exact ? SHAPE_OFFSET_COORDINATE_Y_EXACT_RE : SHAPE_OFFSET_COORDINATE_Y_RE)
  if (!match) return null
  const u = Number(match[1])
  const size = Number(match[3] ?? match[4])
  const offset = Number(match[6] ?? match[7])
  const span = Number(match[8])
  if (![u, size, offset, span].every(Number.isFinite)) return null
  return {
    axis: xMatch ? 'x' : 'y',
    u,
    size,
    offset,
    span,
    sizeVar: match[2] ?? '',
    offsetVar: match[5] ?? '',
  }
}

function shapeOffsetCoordinateToCanvas(parsed: ShapeOffsetCoordinate) {
  return parsed.u * parsed.size + parsed.offset * (100 - parsed.span * parsed.size)
}

function shapeOffsetVariableNamesFromValue(value: string) {
  const xMatch = value.match(SHAPE_OFFSET_LEFT_VARIABLE_NAME_RE)
  const yMatch = value.match(SHAPE_OFFSET_TOP_VARIABLE_NAME_RE)
  if (!xMatch && !yMatch) return null
  return {
    sizeVar: xMatch?.[2] || yMatch?.[2] || null,
    offsetLeftVar: xMatch?.[5] || null,
    offsetTopVar: yMatch?.[5] || null,
  }
}

function shapeCalcCoordinateOffset(value: string, exact = false) {
  const trimmed = value.trim()
  const offsetParsed = parseShapeOffsetCoordinate(trimmed, exact)
  if (offsetParsed) {
    const canvas = shapeOffsetCoordinateToCanvas(offsetParsed)
    return Number.isFinite(canvas) ? canvas - 50 : null
  }

  const minMatch = trimmed.match(exact ? SHAPE_MIN_COORDINATE_EXACT_RE : new RegExp(`^${SHAPE_MIN_COORDINATE_PATTERN}`, 'i'))
  if (minMatch) {
    const offset = Number(minMatch[2])
    if (!Number.isFinite(offset)) return null
    return minMatch[1] === '-' ? -offset : offset
  }

  const scaleMatch = trimmed.match(exact ? SHAPE_SCALE_COORDINATE_EXACT_RE : SHAPE_SCALE_COORDINATE_RE)
  if (scaleMatch) {
    const offset = Number(scaleMatch[2]) * 100
    if (!Number.isFinite(offset)) return null
    return scaleMatch[1] === '-' ? -offset : offset
  }

  const match = trimmed.match(exact ? SHAPE_CQW_COORDINATE_EXACT_RE : new RegExp(`^${SHAPE_CQW_COORDINATE_PATTERN}`, 'i'))
  if (!match) return null

  if (match[3] !== undefined) {
    const offset = Number(match[3])
    return Number.isFinite(offset) ? offset : null
  }

  const offset = Number(match[2])
  if (!Number.isFinite(offset)) return null
  return match[1] === '-' ? -offset : offset
}

function readShapeCssCoordinate(value: string) {
  const trimmed = value.trimStart()
  const percentMatch = trimmed.match(/^-?\d+(?:\.\d+)?%/i)
  if (percentMatch) {
    return {
      coordinate: percentMatch[0],
      rest: trimmed.slice(percentMatch[0].length).trimStart(),
    }
  }

  const calcMatch = trimmed.match(SHAPE_CALC_COORDINATE_RE)
  if (calcMatch) {
    return {
      coordinate: calcMatch[0],
      rest: trimmed.slice(calcMatch[0].length).trimStart(),
    }
  }

  return null
}

function parseShapeCssPoint(value: string): ShapeCssPoint | null {
  const parsed = readShapeCssPoint(value)
  return parsed && !parsed.rest ? parsed.point : null
}

function hasContainerQueryUnit(value: string) {
  return /cq[wh]\b/i.test(value)
}

function shapeScaleVariableNameFromValue(value: string) {
  const offsetNames = shapeOffsetVariableNamesFromValue(value)
  if (offsetNames?.sizeVar) return offsetNames.sizeVar
  return value.match(SHAPE_SCALE_VARIABLE_NAME_RE)?.[3] || null
}

function readShapeCssPoint(value: string) {
  const x = readShapeCssCoordinate(value)
  if (!x) return null

  const y = readShapeCssCoordinate(x.rest)
  if (!y) return null

  return {
    point: { x: x.coordinate, y: y.coordinate },
    rest: y.rest,
  }
}

function shapeCoordinateOffset(value: string) {
  const percent = parsePercent(value)
  if (percent !== null) return percent - 50

  return shapeCalcCoordinateOffset(value, true)
}

function shapeCssPointToCanvasPoint(point: ShapeCssPoint): Point | null {
  const xOffset = shapeCoordinateOffset(point.x)
  const yOffset = shapeCoordinateOffset(point.y)
  return xOffset === null || yOffset === null
    ? null
    : { x: 50 + xOffset, y: 50 + yOffset }
}

function shapeCssBounds(shape: ShapeFunctionShape): SelectionRect | null {
  const subpaths = parseShapeCssSubpaths(shape.value)
  if (!subpaths) return null

  const points = collectShapeCssPoints(subpaths)
    .map(shapeCssPointToCanvasPoint)
    .filter((point): point is Point => Boolean(point))
  if (!points.length) return null

  const xs = points.map((point) => point.x)
  const ys = points.map((point) => point.y)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  return { left: minX, top: minY, width: maxX - minX, height: maxY - minY }
}

function parseShapeCssSubpaths(value: string): ShapeCssSubpath[] | null {
  const subpaths: ShapeCssSubpath[] = []
  let activeSubpath: ShapeCssSubpath | null = null

  for (const command of splitShapeCommandList(value)) {
    const moveMatch = command.match(/^(from|move\s+to)\s+(.+)$/i)
    if (moveMatch) {
      const start = parseShapeCssPoint(moveMatch[2])
      if (!start) return null
      activeSubpath = { start, commands: [] }
      subpaths.push(activeSubpath)
      continue
    }

    if (!activeSubpath) return null

    const lineMatch = command.match(/^line\s+to\s+(.+)$/i)
    if (lineMatch) {
      const to = parseShapeCssPoint(lineMatch[1])
      if (!to) return null
      activeSubpath.commands.push({ kind: 'line', to })
      continue
    }

    const curveMatch = command.match(/^curve\s+to\s+(.+)$/i)
    if (curveMatch) {
      const to = readShapeCssPoint(curveMatch[1])
      if (!to) return null

      const withMatch = to.rest.match(/^with\s+(.+)$/i)
      if (!withMatch) return null

      const control1 = readShapeCssPoint(withMatch[1])
      if (!control1) return null

      const controlRest = control1.rest.trim()
      if (!controlRest) {
        activeSubpath.commands.push({ kind: 'curve', to: to.point, control1: control1.point })
        continue
      }

      const control2Match = controlRest.match(/^\/\s*(.+)$/)
      const control2 = control2Match ? parseShapeCssPoint(control2Match[1]) : null
      if (!control2) return null

      activeSubpath.commands.push({ kind: 'curve', to: to.point, control1: control1.point, control2 })
      continue
    }

    if (/^close$/i.test(command)) {
      activeSubpath.commands.push({ kind: 'close' })
      continue
    }

    return null
  }

  return subpaths.length ? subpaths : null
}

function collectShapeCssPoints(subpaths: ShapeCssSubpath[]) {
  return subpaths.flatMap((subpath) => [
    subpath.start,
    ...subpath.commands.flatMap((command) => {
      if (command.kind === 'close') return []
      if (command.kind === 'line') return [command.to]
      // eslint-disable-next-line local/no-unvalidated-assertion
      return [command.to, command.control1, command.control2].filter(Boolean) as ShapeCssPoint[]
    }),
  ])
}

function mapShapeCssSubpathPoints(subpaths: ShapeCssSubpath[], mapper: (point: ShapeCssPoint) => ShapeCssPoint): ShapeCssSubpath[] {
  return subpaths.map((subpath) => ({
    start: mapper(subpath.start),
    commands: subpath.commands.map((command) => {
      if (command.kind === 'line') return { kind: 'line' as const, to: mapper(command.to) }
      if (command.kind === 'curve') {
        return {
          kind: 'curve' as const,
          to: mapper(command.to),
          control1: mapper(command.control1),
          control2: command.control2 ? mapper(command.control2) : undefined,
        }
      }
      return command
    }),
  }))
}

// Re-emit a set of CSS subpaths in the offset encoding, decomposing each point's canvas position
// into the shared size/offset model. Used for stretch->contain conversion and legacy upgrades.
function emitContainCssFromSubpaths(subpaths: ShapeCssSubpath[], options: ShapeScaleOptions): ShapeCssSubpath[] | null {
  const canvasPoints = collectShapeCssPoints(subpaths)
    .map(shapeCssPointToCanvasPoint)
    .filter((point): point is Point => Boolean(point))
  const bounds = shapeOffsetBoundsFromCanvasPoints(canvasPoints)
  if (!bounds) return null
  const names = resolveShapeScaleVarNames(options)
  return mapShapeCssSubpathPoints(subpaths, (point) => {
    const canvas = shapeCssPointToCanvasPoint(point)
    return canvas ? formatShapeOffsetPoint(canvas, bounds, names) : point
  })
}

// Parse a contain shape that is already in the offset encoding into its structured model.
// Returns null if any coordinate is not in the new format (legacy/foreign shapes).
function containModelFromShape(shape: ShapeFunctionShape): ShapeContainModel | null {
  const subpaths = parseShapeCssSubpaths(shape.value)
  if (!subpaths) return null
  const cssPoints = collectShapeCssPoints(subpaths)
  if (!cssPoints.length) return null

  const points: Array<{ ux: number; uy: number }> = []
  let header: Omit<ShapeContainModel, 'points'> | null = null
  for (const point of cssPoints) {
    const px = parseShapeOffsetCoordinate(point.x, true)
    const py = parseShapeOffsetCoordinate(point.y, true)
    if (!px || px.axis !== 'x' || !py || py.axis !== 'y') return null
    points.push({ ux: px.u, uy: py.u })
    if (!header) {
      header = {
        wu: px.span,
        hu: py.span,
        size: px.size,
        ol: px.offset,
        ot: py.offset,
        sizeVar: px.sizeVar,
        offsetLeftVar: px.offsetVar,
        offsetTopVar: py.offsetVar,
      }
    }
  }
  if (!header) return null
  return { points, ...header }
}

// Re-emit a contain shape keeping every point's own Ux/Uy but applying the model's size/offset/names.
function shapeFromContainModel(shape: ShapeFunctionShape, model: ShapeContainModel): ShapeFunctionShape {
  const subpaths = parseShapeCssSubpaths(shape.value)
  if (!subpaths) return shape
  const remapped = mapShapeCssSubpathPoints(subpaths, (point) => {
    const px = parseShapeOffsetCoordinate(point.x, true)
    const py = parseShapeOffsetCoordinate(point.y, true)
    if (!px || !py) return point
    return {
      x: formatShapeOffsetCoordinate(px.u, model.wu, model.size, model.ol, model.sizeVar, model.offsetLeftVar, 'x'),
      y: formatShapeOffsetCoordinate(py.u, model.hu, model.size, model.ot, model.sizeVar, model.offsetTopVar, 'y'),
    }
  })
  return { ...shape, value: formatShapeValueFromCssSubpaths(remapped) }
}

function convertShapeFitMode(
  shape: ShapeFunctionShape,
  fitMode: ShapeFitMode,
  options: ShapeScaleOptions = DEFAULT_SHAPE_SCALE_OPTIONS,
): ShapeFunctionShape | null {
  const subpaths = parseShapeCssSubpaths(shape.value)
  if (!subpaths) return null

  if (fitMode === 'contain') {
    const contained = emitContainCssFromSubpaths(subpaths, options)
    if (!contained) return null
    return {
      ...shape,
      value: formatShapeValueFromCssSubpaths(contained),
    }
  }

  const xOffsets = collectShapeCssPoints(subpaths)
    .map((point) => shapeCoordinateOffset(point.x))
    .filter((offset): offset is number => offset !== null)
  const yOffsets = collectShapeCssPoints(subpaths)
    .map((point) => shapeCoordinateOffset(point.y))
    .filter((offset): offset is number => offset !== null)
  if (!xOffsets.length || !yOffsets.length) return null

  const minXOffset = Math.min(...xOffsets)
  const maxXOffset = Math.max(...xOffsets)
  const minYOffset = Math.min(...yOffsets)
  const maxYOffset = Math.max(...yOffsets)
  const xOffsetRange = maxXOffset - minXOffset
  const yOffsetRange = maxYOffset - minYOffset
  if (xOffsetRange <= SVG_POINT_EPSILON || yOffsetRange <= SVG_POINT_EPSILON) return null

  const stretched = mapShapeCssSubpathPoints(subpaths, (point) => {
    const xOffset = shapeCoordinateOffset(point.x)
    const yOffset = shapeCoordinateOffset(point.y)
    return {
      x: xOffset === null ? point.x : formatPercent(((xOffset - minXOffset) / xOffsetRange) * 100),
      y: yOffset === null ? point.y : formatPercent(((yOffset - minYOffset) / yOffsetRange) * 100),
    }
  })

  return {
    ...shape,
    value: formatShapeValueFromCssSubpaths(stretched),
  }
}

function cacheFromShapeFitVariants(
  shape: ShapeFunctionShape,
  options: ShapeScaleOptions = DEFAULT_SHAPE_SCALE_OPTIONS,
): PastedShapeSvgCache | null {
  const isContain = hasContainerQueryUnit(shape.value)
  const stretch = isContain ? convertShapeFitMode(shape, 'stretch', options) : shape
  const contain = isContain ? normalizeContainShapeCoordinates(shape, options) : convertShapeFitMode(shape, 'contain', options)

  return stretch && contain
    ? { source: 'shape()', stretch, contain }
    : null
}

function normalizeContainShapeCoordinates(
  shape: ShapeFunctionShape,
  options: ShapeScaleOptions = DEFAULT_SHAPE_SCALE_OPTIONS,
): ShapeFunctionShape {
  // Already in the offset encoding: preserve geometry/size/offset, only apply (possibly renamed) vars.
  const model = containModelFromShape(shape)
  if (model) {
    const names = resolveShapeScaleVarNames(options)
    return shapeFromContainModel(shape, {
      ...model,
      sizeVar: names.sizeVar,
      offsetLeftVar: names.offsetLeftVar,
      offsetTopVar: names.offsetTopVar,
    })
  }

  // Legacy contain (or any parseable coordinates): upgrade to the offset encoding in place.
  const subpaths = parseShapeCssSubpaths(shape.value)
  if (!subpaths) return shape
  const upgraded = emitContainCssFromSubpaths(subpaths, options)
  if (!upgraded) return shape
  return {
    ...shape,
    value: formatShapeValueFromCssSubpaths(upgraded),
  }
}

function normalizeShapeFitCache(
  cache: PastedShapeSvgCache | null | undefined,
  options: ShapeScaleOptions = DEFAULT_SHAPE_SCALE_OPTIONS,
) {
  if (!cache) return null
  const stretch = hasContainerQueryUnit(cache.stretch.value)
    ? convertShapeFitMode(cache.stretch, 'stretch', options) || cache.stretch
    : cache.stretch
  const contain = normalizeContainShapeCoordinates(cache.contain, options)

  return { ...cache, stretch, contain }
}

function formatShapeCanvasPoint(point: Point, fitMode: ShapeFitMode, options: ShapeScaleOptions): ShapeCssPoint {
  if (fitMode === 'contain') {
    return {
      x: formatShapeContainCoordinate(point.x - 50, options),
      y: formatShapeContainCoordinate(point.y - 50, options),
    }
  }

  return {
    x: formatPercent(point.x),
    y: formatPercent(point.y),
  }
}

function transformShapeCanvasPoints(
  shape: ShapeFunctionShape,
  fitMode: ShapeFitMode,
  options: ShapeScaleOptions,
  transform: (point: Point) => Point,
): ShapeFunctionShape | null {
  const subpaths = parseShapeCssSubpaths(shape.value)
  if (!subpaths) return null

  const transformed = mapShapeCssSubpathPoints(subpaths, (point) => {
    const canvasPoint = shapeCssPointToCanvasPoint(point)
    return canvasPoint
      ? formatShapeCanvasPoint(transform(canvasPoint), fitMode, options)
      : point
  })

  return {
    ...shape,
    value: formatShapeValueFromCssSubpaths(transformed),
  }
}

function shapeFromPastedSvgCache(cache: PastedShapeSvgCache, fitMode: ShapeFitMode) {
  return fitMode === 'contain' ? cache.contain : cache.stretch
}

function shortcutShapeKind(shape: ClipShape) {
  if (shape.kind !== 'raw') return shape.kind
  return shape.editable?.kind || 'raw'
}

function clipPathShortcutGroups(shape: ClipShape, shapeFitMode: ShapeFitMode): ShortcutHelpGroup[] {
  const kind = shortcutShapeKind(shape)
  const general: ShortcutHelpGroup = {
    title: 'General',
    items: [
      { keys: 'Arrow keys', description: 'Move the selected handle by 1%.' },
      { keys: 'Space + Arrow keys', description: 'Move by 10% instead of 1%.' },
      { keys: 'Cmd/Ctrl + Z', description: 'Undo the last change.' },
      { keys: 'Cmd/Ctrl + Shift + Z', description: 'Redo the last change.' },
      { keys: 'Paste SVG', description: 'Paste an SVG to build a shape.' },
    ],
  }
  const groups: ShortcutHelpGroup[] = []

  if (kind === 'polygon') {
    groups.push({
      title: 'Polygon',
      items: [
        { keys: 'Drag to select', description: 'Drag to select over multiple points.' },
        { keys: 'Shift + click point', description: 'Select multiple points.' },
        { keys: 'Option/Alt + drag point', description: 'Duplicate a point by dragging it while holding option/alt.' },
        { keys: 'Delete / Backspace', description: 'Delete selected points (3 must remain).' },
        { keys: 'Cmd/Ctrl + D', description: 'Duplicate the selected point.' },
      ],
    })
  } else if (kind === 'circle') {
    groups.push({
      title: 'Center',
      items: [
        { keys: 'drag/arrow keys', description: 'Move the center.' },
      ],
    })
    groups.push({
      title: 'Radius',
      items: [
        { keys: 'drag/arrow keys', description: 'Resize the radius.' },
      ],
    })
  } else if (kind === 'ellipse') {
    groups.push({
      title: 'Center',
      items: [
        { keys: 'drag/arrow keys', description: 'Move the center.' },
      ],
    })
    groups.push({
      title: 'Radius',
      items: [
        { keys: 'drag/arrow keys', description: 'Resize the selected radius.' },
        { keys: 'Shift + drag/arrow keys', description: 'Scale both radii, keeping the aspect ratio.' },
      ],
    })
  } else if (kind === 'inset') {
    groups.push({
      title: 'Sides',
      items: [
        { keys: 'drag/arrow keys', description: 'Adjust the selected side.' },
        { keys: 'Option/Alt + drag/arrow keys', description: 'Adjust this side and its opposite side together.' },
        { keys: 'Shift + drag/arrow keys', description: 'Adjust all sides together.' },
      ],
    })
    groups.push({
      title: 'Corners',
      items: [
        { keys: 'drag/arrow keys', description: 'Round the selected corner.' },
        { keys: 'Option/Alt + drag/arrow keys', description: 'Round this corner and its opposite together.' },
        { keys: 'Shift + drag/arrow keys', description: 'Match all corners to this one.' },
        { keys: 'U + drag/arrow keys', description: 'Set horizontal and vertical radius separately.' },
      ],
    })
  } else if (kind === 'shape') {
    groups.push({
      title: 'Shape',
      items: shapeFitMode === 'contain'
        ? [
          { keys: 'Drag/arrow keys', description: 'Move the shape.' },
          { keys: 'Drag corner', description: 'Resize toward the opposite corner.' },
          { keys: 'Option/Alt + drag corner', description: 'Resize from the center.' },
        ]
        : [
          { keys: 'Stretch mode', description: 'Switch to Scale to move or resize.' },
        ],
    })
  } else if (kind === 'none') {
    groups.push({
      title: 'None',
      items: [
        { keys: 'Paste SVG', description: 'Paste an SVG to build a shape.' },
        { keys: 'Dropdown', description: 'Pick a preset to start editing.' },
      ],
    })
  } else {
    groups.push({
      title: 'Custom',
      items: [
        { keys: 'Code editor', description: 'Edit the raw clip-path value.' },
        { keys: 'Paste SVG', description: 'Paste an SVG to make it editable.' },
      ],
    })
  }

  groups.push(general)

  return groups
}

function presetOptionId(name: string) {
  return `clip-path_preset-option-${name.toLowerCase().replace(/\s+/g, '-')}`
}

function cssUnitPx(unit: string, axis: 'x' | 'y', canvas: HTMLElement) {
  const rect = canvas.getBoundingClientRect()
  return previewUnitPx(unit, axis, { width: rect.width, height: rect.height })
}

function cssUnitValueToCanvasPercent(value: CssUnitValue, axis: 'x' | 'y', canvas: HTMLElement) {
  const rect = canvas.getBoundingClientRect()
  const axisSize = axis === 'x' ? rect.width : rect.height
  if (axisSize <= 0) return value.value
  return (value.value * cssUnitPx(value.unit, axis, canvas) / axisSize) * 100
}

function canvasPercentToCssUnitValue(percent: number, axis: 'x' | 'y', unit: string, canvas: HTMLElement): CssUnitValue {
  const rect = canvas.getBoundingClientRect()
  const axisSize = axis === 'x' ? rect.width : rect.height
  const unitPx = cssUnitPx(unit, axis, canvas)
  const value = unitPx > 0 ? (percent / 100) * axisSize / unitPx : percent
  return { value, unit }
}

function cssUnitValueToken(value: CssUnitValue) {
  return formatCssUnitValue(value)
}

function cssUnitCalcToken(a: CssUnitValue, operator: '+' | '-', b: CssUnitValue) {
  return `calc(${cssUnitValueToken(a)} ${operator} ${cssUnitValueToken(b)})`
}

function insetRadiusToCanvas(shape: InsetShape, radius: CornerRadius): CornerRadius {
  const { width, height } = insetBox(shape)
  return {
    x: Math.max(0, (radius.x / 100) * width),
    y: Math.max(0, (radius.y / 100) * height),
  }
}

function expandCssUnitValues(values: CssUnitValue[], fallback: CssUnitValue = { value: 0, unit: '%' }): [CssUnitValue, CssUnitValue, CssUnitValue, CssUnitValue] {
  const first = values[0] || fallback
  return [
    first,
    values[1] || first,
    values[2] || first,
    values[3] || values[1] || first,
  ]
}

function cssUnitPointToCanvasPoint(point: CssUnitPoint, canvas: HTMLElement): Point {
  return {
    x: cssUnitValueToCanvasPercent(point.x, 'x', canvas),
    y: cssUnitValueToCanvasPercent(point.y, 'y', canvas),
  }
}

function cssCoordinateExpressionToCanvasPercent(expression: string, axis: 'x' | 'y', canvas: HTMLElement) {
  const rect = canvas.getBoundingClientRect()
  const axisSize = axis === 'x' ? rect.width : rect.height
  if (axisSize <= 0 || typeof document === 'undefined') return null

  const probe = document.createElement('div')
  probe.style.position = 'absolute'
  probe.style.width = '0'
  probe.style.height = '0'
  probe.style.pointerEvents = 'none'
  probe.style.visibility = 'hidden'
  if (axis === 'x') {
    probe.style.left = previewCssCoordinateToken(expression, axis, { width: rect.width, height: rect.height })
    probe.style.top = '0'
  } else {
    probe.style.left = '0'
    probe.style.top = previewCssCoordinateToken(expression, axis, { width: rect.width, height: rect.height })
  }

  canvas.appendChild(probe)
  const probeRect = probe.getBoundingClientRect()
  probe.remove()

  const offset = axis === 'x'
    ? probeRect.left - rect.left
    : probeRect.top - rect.top
  if (!Number.isFinite(offset)) return null
  return (offset / axisSize) * 100
}

function cssCoordinateValueToCanvasPercent(value: CssCoordinateValue, axis: 'x' | 'y', canvas: HTMLElement) {
  return isCssUnitValue(value)
    ? cssUnitValueToCanvasPercent(value, axis, canvas)
    : cssCoordinateExpressionToCanvasPercent(value.expression, axis, canvas)
}

function cssCoordinatePointToCanvasPoint(point: CssCoordinatePoint, canvas: HTMLElement): Point | null {
  const x = cssCoordinateValueToCanvasPercent(point.x, 'x', canvas)
  const y = cssCoordinateValueToCanvasPercent(point.y, 'y', canvas)
  return x === null || y === null ? null : { x, y }
}

function partialCssCoordinatePointToCanvasPoint(point: CssCoordinatePoint, canvas: HTMLElement): Point | null {
  const x = cssCoordinateValueToCanvasPercent(point.x, 'x', canvas)
  const y = cssCoordinateValueToCanvasPercent(point.y, 'y', canvas)
  if (x === null && y === null) return null
  return {
    x: x ?? 0,
    y: y ?? 0,
  }
}

function rawInsetBox(shape: Extract<RawEditableClipPath, { kind: 'inset' }>, canvas: HTMLElement) {
  const left = cssUnitValueToCanvasPercent(shape.left, 'x', canvas)
  const top = cssUnitValueToCanvasPercent(shape.top, 'y', canvas)
  const right = 100 - cssUnitValueToCanvasPercent(shape.right, 'x', canvas)
  const bottom = 100 - cssUnitValueToCanvasPercent(shape.bottom, 'y', canvas)
  return {
    x0: left,
    y0: top,
    x1: right,
    y1: bottom,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  }
}

function rawEditableHandlePoint(editable: RawEditableClipPath, handle: HandleTarget, canvas: HTMLElement): Point | null {
  if (handle.kind === 'polygon-point' && editable.kind === 'polygon') {
    const point = editable.points[handle.index]
    return point ? partialCssCoordinatePointToCanvasPoint(point, canvas) : null
  }

  if (editable.kind === 'circle') {
    if (handle.kind === 'circle-center') {
      return {
        x: cssUnitValueToCanvasPercent(editable.cx, 'x', canvas),
        y: cssUnitValueToCanvasPercent(editable.cy, 'y', canvas),
      }
    }
    if (handle.kind === 'circle-radius') {
      return {
        x: cssUnitValueToCanvasPercent(editable.cx, 'x', canvas) + cssUnitValueToCanvasPercent(editable.radius, 'x', canvas),
        y: cssUnitValueToCanvasPercent(editable.cy, 'y', canvas),
      }
    }
  }

  if (editable.kind === 'ellipse') {
    if (handle.kind === 'ellipse-center') {
      return {
        x: cssUnitValueToCanvasPercent(editable.cx, 'x', canvas),
        y: cssUnitValueToCanvasPercent(editable.cy, 'y', canvas),
      }
    }
    if (handle.kind === 'ellipse-rx') {
      return {
        x: cssUnitValueToCanvasPercent(editable.cx, 'x', canvas) + cssUnitValueToCanvasPercent(editable.rx, 'x', canvas),
        y: cssUnitValueToCanvasPercent(editable.cy, 'y', canvas),
      }
    }
    if (handle.kind === 'ellipse-ry') {
      return {
        x: cssUnitValueToCanvasPercent(editable.cx, 'x', canvas),
        y: cssUnitValueToCanvasPercent(editable.cy, 'y', canvas) + cssUnitValueToCanvasPercent(editable.ry, 'y', canvas),
      }
    }
  }

  if (editable.kind !== 'inset') return null

  const box = rawInsetBox(editable, canvas)
  if (handle.kind === 'inset-top') return { x: box.x0 + box.width / 2, y: box.y0 }
  if (handle.kind === 'inset-right') return { x: box.x1, y: box.y0 + box.height / 2 }
  if (handle.kind === 'inset-bottom') return { x: box.x0 + box.width / 2, y: box.y1 }
  if (handle.kind === 'inset-left') return { x: box.x0, y: box.y0 + box.height / 2 }

  if (handle.kind === 'inset-radius' && editable.radii) {
    const horizontal = expandCssUnitValues(editable.radii.horizontal)
    const vertical = expandCssUnitValues(editable.radii.vertical || editable.radii.horizontal)
    const index = CORNERS.indexOf(handle.corner)
    const radiusX = cssUnitValueToCanvasPercent(horizontal[index], 'x', canvas)
    const radiusY = cssUnitValueToCanvasPercent(vertical[index], 'y', canvas)
    if (handle.corner === 'topLeft') return { x: box.x0 + radiusX, y: box.y0 + radiusY }
    if (handle.corner === 'topRight') return { x: box.x1 - radiusX, y: box.y0 + radiusY }
    if (handle.corner === 'bottomRight') return { x: box.x1 - radiusX, y: box.y1 - radiusY }
    return { x: box.x0 + radiusX, y: box.y1 - radiusY }
  }

  return null
}

function rawEditableHandleCssPoint(editable: RawEditableClipPath, handle: HandleTarget): { x: string; y: string } | null {
  if (handle.kind === 'polygon-point' && editable.kind === 'polygon') {
    const point = editable.points[handle.index]
    return point ? { x: formatCssCoordinateValueForPreview(point.x), y: formatCssCoordinateValueForPreview(point.y) } : null
  }

  if (editable.kind === 'circle') {
    if (handle.kind === 'circle-center') return { x: cssUnitValueToken(editable.cx), y: cssUnitValueToken(editable.cy) }
    if (handle.kind === 'circle-radius') return { x: cssUnitCalcToken(editable.cx, '+', editable.radius), y: cssUnitValueToken(editable.cy) }
  }

  if (editable.kind === 'ellipse') {
    if (handle.kind === 'ellipse-center') return { x: cssUnitValueToken(editable.cx), y: cssUnitValueToken(editable.cy) }
    if (handle.kind === 'ellipse-rx') return { x: cssUnitCalcToken(editable.cx, '+', editable.rx), y: cssUnitValueToken(editable.cy) }
    if (handle.kind === 'ellipse-ry') return { x: cssUnitValueToken(editable.cx), y: cssUnitCalcToken(editable.cy, '+', editable.ry) }
  }

  if (editable.kind !== 'inset') return null

  const left = cssUnitValueToken(editable.left)
  const top = cssUnitValueToken(editable.top)
  const right = `calc(100% - ${cssUnitValueToken(editable.right)})`
  const bottom = `calc(100% - ${cssUnitValueToken(editable.bottom)})`
  if (handle.kind === 'inset-top') return { x: `calc((${left} + ${right}) / 2)`, y: top }
  if (handle.kind === 'inset-right') return { x: right, y: `calc((${top} + ${bottom}) / 2)` }
  if (handle.kind === 'inset-bottom') return { x: `calc((${left} + ${right}) / 2)`, y: bottom }
  if (handle.kind === 'inset-left') return { x: left, y: `calc((${top} + ${bottom}) / 2)` }

  if (handle.kind === 'inset-radius' && editable.radii) {
    const horizontal = expandCssUnitValues(editable.radii.horizontal)
    const vertical = expandCssUnitValues(editable.radii.vertical || editable.radii.horizontal)
    const index = CORNERS.indexOf(handle.corner)
    const radiusX = horizontal[index]
    const radiusY = vertical[index]
    if (handle.corner === 'topLeft') return { x: cssUnitCalcToken(editable.left, '+', radiusX), y: cssUnitCalcToken(editable.top, '+', radiusY) }
    if (handle.corner === 'topRight') return { x: `calc(100% - ${cssUnitValueToken(editable.right)} - ${cssUnitValueToken(radiusX)})`, y: cssUnitCalcToken(editable.top, '+', radiusY) }
    if (handle.corner === 'bottomRight') return { x: `calc(100% - ${cssUnitValueToken(editable.right)} - ${cssUnitValueToken(radiusX)})`, y: `calc(100% - ${cssUnitValueToken(editable.bottom)} - ${cssUnitValueToken(radiusY)})` }
    return { x: cssUnitCalcToken(editable.left, '+', radiusX), y: `calc(100% - ${cssUnitValueToken(editable.bottom)} - ${cssUnitValueToken(radiusY)})` }
  }

  return null
}

function PresetIcon({ shape }: { shape: ClipShape }) {
  if (shape.kind === 'none') {
    return (
      <svg
        className="clip-path_preset-icon"
        viewBox="-8 -8 116 116"
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
      >
        <line x1="22" y1="78" x2="78" y2="22" />
      </svg>
    )
  }

  const insetIconRadius = shape.kind === 'inset'
    ? Math.max(36, ...CORNERS.flatMap((corner) => [shape.radii[corner].x, shape.radii[corner].y]))
    : 0

  return (
    <svg
      className="clip-path_preset-icon"
      viewBox="-8 -8 116 116"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      {shape.kind === 'polygon' ? (
        <polygon points={shape.points.map((p) => `${p.x},${p.y}`).join(' ')} />
      ) : null}
      {shape.kind === 'circle' ? <circle cx={shape.cx} cy={shape.cy} r={shape.radius} /> : null}
      {shape.kind === 'ellipse' ? <ellipse cx={shape.cx} cy={shape.cy} rx={shape.rx} ry={shape.ry} /> : null}
      {shape.kind === 'inset' ? <rect x="0" y="0" width="100" height="100" rx={insetIconRadius} ry={insetIconRadius} /> : null}
      {shape.kind === 'shape' ? <path d={shape.pathData || DEFAULT_SHAPE_PATH_DATA} fillRule={shape.fillRule} /> : null}
      {shape.kind === 'raw' ? <path d="M16 70C16 42 34 24 56 28C82 32 84 56 62 58C44 60 42 80 62 84C78 88 92 78 92 58" /> : null}
    </svg>
  )
}

function updateShapeForDrag(
  shape: ClipShape,
  target: DragTarget,
  x: number,
  y: number,
  options: DragShapeOptions & { canvas?: HTMLElement | null } = {},
): ClipShape {
  if (shape.kind === 'none') return shape

  if (shape.kind === 'raw' && shape.editable && options.canvas) {
    const canvas = options.canvas

    if (target.kind === 'polygon-point' && shape.editable.kind === 'polygon') {
      const selectedIndexes = new Set(target.polygonPointIndexes?.length ? target.polygonPointIndexes : [target.index])
      const beforeEditable = target.before.kind === 'raw' && target.before.editable?.kind === 'polygon'
        ? target.before.editable
        : shape.editable
      const beforePoint = beforeEditable.points[target.index]
      if (!beforePoint) return shape
      if (!isCssUnitValue(beforePoint.x) && !isCssUnitValue(beforePoint.y)) return shape
      const beforeCanvasPoint = {
        x: isCssUnitValue(beforePoint.x) ? cssUnitValueToCanvasPercent(beforePoint.x, 'x', canvas) : x,
        y: isCssUnitValue(beforePoint.y) ? cssUnitValueToCanvasPercent(beforePoint.y, 'y', canvas) : y,
      }
      const dx = isCssUnitValue(beforePoint.x) ? x - beforeCanvasPoint.x : 0
      const dy = isCssUnitValue(beforePoint.y) ? y - beforeCanvasPoint.y : 0
      const nextEditable: RawEditableClipPath = {
        ...shape.editable,
        points: shape.editable.points.map((point, index) => {
          if (!selectedIndexes.has(index)) return point
          const beforeSelected = beforeEditable.points[index] || point
          const beforeSelectedCanvas = {
            x: isCssUnitValue(beforeSelected.x) ? cssUnitValueToCanvasPercent(beforeSelected.x, 'x', canvas) : 0,
            y: isCssUnitValue(beforeSelected.y) ? cssUnitValueToCanvasPercent(beforeSelected.y, 'y', canvas) : 0,
          }
          return {
            x: isCssUnitValue(point.x) && isCssUnitValue(beforeSelected.x)
              ? canvasPercentToCssUnitValue(beforeSelectedCanvas.x + dx, 'x', point.x.unit, canvas)
              : point.x,
            y: isCssUnitValue(point.y) && isCssUnitValue(beforeSelected.y)
              ? canvasPercentToCssUnitValue(beforeSelectedCanvas.y + dy, 'y', point.y.unit, canvas)
              : point.y,
          }
        }),
      }
      return { ...shape, editable: nextEditable, value: formatRawEditableClipPath(nextEditable) }
    }

    if (shape.editable.kind === 'circle') {
      const editable = shape.editable
      if (target.kind === 'circle-center') {
        const nextEditable: RawEditableClipPath = {
          ...editable,
          cx: canvasPercentToCssUnitValue(x, 'x', editable.cx.unit, canvas),
          cy: canvasPercentToCssUnitValue(y, 'y', editable.cy.unit, canvas),
        }
        return { ...shape, editable: nextEditable, value: formatRawEditableClipPath(nextEditable) }
      }

      if (target.kind === 'circle-radius') {
        const center = {
          x: cssUnitValueToCanvasPercent(editable.cx, 'x', canvas),
          y: cssUnitValueToCanvasPercent(editable.cy, 'y', canvas),
        }
        const rect = canvas.getBoundingClientRect()
        const distancePx = Math.hypot(((x - center.x) / 100) * rect.width, ((y - center.y) / 100) * rect.height)
        const unitPx = cssUnitPx(editable.radius.unit, 'x', canvas)
        const nextEditable: RawEditableClipPath = {
          ...editable,
          radius: { value: unitPx > 0 ? distancePx / unitPx : editable.radius.value, unit: editable.radius.unit },
        }
        return { ...shape, editable: nextEditable, value: formatRawEditableClipPath(nextEditable) }
      }
    }

    if (shape.editable.kind === 'ellipse') {
      const editable = shape.editable
      if (target.kind === 'ellipse-center') {
        const nextEditable: RawEditableClipPath = {
          ...editable,
          cx: canvasPercentToCssUnitValue(x, 'x', editable.cx.unit, canvas),
          cy: canvasPercentToCssUnitValue(y, 'y', editable.cy.unit, canvas),
        }
        return { ...shape, editable: nextEditable, value: formatRawEditableClipPath(nextEditable) }
      }

      if (target.kind === 'ellipse-rx') {
        const centerX = cssUnitValueToCanvasPercent(editable.cx, 'x', canvas)
        const nextRxPercent = Math.abs(x - centerX)
        const nextEditable: RawEditableClipPath = {
          ...editable,
          rx: canvasPercentToCssUnitValue(nextRxPercent, 'x', editable.rx.unit, canvas),
        }
        if (options.ellipseScaleProportional) {
          const currentRxPercent = cssUnitValueToCanvasPercent(editable.rx, 'x', canvas)
          if (currentRxPercent > 0) {
            const scale = nextRxPercent / currentRxPercent
            nextEditable.ry = { value: Math.max(0, editable.ry.value * scale), unit: editable.ry.unit }
          }
        }
        return { ...shape, editable: nextEditable, value: formatRawEditableClipPath(nextEditable) }
      }

      if (target.kind === 'ellipse-ry') {
        const centerY = cssUnitValueToCanvasPercent(editable.cy, 'y', canvas)
        const nextRyPercent = Math.abs(y - centerY)
        const nextEditable: RawEditableClipPath = {
          ...editable,
          ry: canvasPercentToCssUnitValue(nextRyPercent, 'y', editable.ry.unit, canvas),
        }
        if (options.ellipseScaleProportional) {
          const currentRyPercent = cssUnitValueToCanvasPercent(editable.ry, 'y', canvas)
          if (currentRyPercent > 0) {
            const scale = nextRyPercent / currentRyPercent
            nextEditable.rx = { value: Math.max(0, editable.rx.value * scale), unit: editable.rx.unit }
          }
        }
        return { ...shape, editable: nextEditable, value: formatRawEditableClipPath(nextEditable) }
      }
    }

    if (shape.editable.kind === 'inset') {
      const editable = shape.editable
      const side = insetSideForHandle(target)
      if (side) {
        const nextEditable: Extract<RawEditableClipPath, { kind: 'inset' }> = { ...editable }
        const setSide = (nextSide: Side, value: CssUnitValue) => {
          nextEditable[nextSide] = value
        }
        const sideValue = side === 'top'
          ? canvasPercentToCssUnitValue(y, 'y', editable.top.unit, canvas)
          : side === 'right'
            ? canvasPercentToCssUnitValue(100 - x, 'x', editable.right.unit, canvas)
            : side === 'bottom'
              ? canvasPercentToCssUnitValue(100 - y, 'y', editable.bottom.unit, canvas)
              : canvasPercentToCssUnitValue(x, 'x', editable.left.unit, canvas)
        // Mirrored sides take the dragged value but keep their own unit.
        insetSidesForMode(side, options.insetSideMode || 'single').forEach((nextSide) => {
          setSide(nextSide, nextSide === side ? sideValue : { ...sideValue, unit: editable[nextSide].unit })
        })
        return { ...shape, editable: nextEditable, value: formatRawEditableClipPath(nextEditable) }
      }

      if (target.kind === 'inset-radius' && editable.radii) {
        const box = rawInsetBox(editable, canvas)
        const horizontal = expandCssUnitValues(editable.radii.horizontal)
        const vertical = expandCssUnitValues(editable.radii.vertical || editable.radii.horizontal)
        const cornerIndex = CORNERS.indexOf(target.corner)
        const localXPercent = target.corner === 'topRight' || target.corner === 'bottomRight'
          ? Math.max(0, box.x1 - x)
          : Math.max(0, x - box.x0)
        const localYPercent = target.corner === 'bottomRight' || target.corner === 'bottomLeft'
          ? Math.max(0, box.y1 - y)
          : Math.max(0, y - box.y0)
        const nextHorizontal = [...horizontal]
        const nextVertical = [...vertical]
        const radiusX = canvasPercentToCssUnitValue(localXPercent, 'x', horizontal[cornerIndex].unit, canvas)
        const radiusY = canvasPercentToCssUnitValue(localYPercent, 'y', vertical[cornerIndex].unit, canvas)
        const unlocked = options.insetRadiusUnlocked
        const radius = unlocked
          ? { x: radiusX, y: radiusY }
          : {
            x: radiusX,
            y: { value: radiusX.value, unit: vertical[cornerIndex].unit },
          }
        const setRadius = (corner: CornerName) => {
          const index = CORNERS.indexOf(corner)
          nextHorizontal[index] = index === cornerIndex ? radius.x : { value: radius.x.value, unit: nextHorizontal[index].unit }
          nextVertical[index] = index === cornerIndex ? radius.y : { value: radius.y.value, unit: nextVertical[index].unit }
        }
        insetCornersForMode(target.corner, options.insetRadiusMode || 'single').forEach(setRadius)
        const nextEditable: RawEditableClipPath = {
          ...editable,
          radii: { horizontal: nextHorizontal, vertical: nextVertical },
        }
        return { ...shape, editable: nextEditable, value: formatRawEditableClipPath(nextEditable) }
      }
    }
  }

  return updatePercentShapeForDrag(shape, target, x, y, options)
}

function isSpaceKey(key: string, code?: string) {
  return key === ' ' || key === 'Spacebar' || code === 'Space'
}

function isRadiusUnlockKey(key: string, code?: string) {
  return key.toLowerCase() === 'u' || code === 'KeyU'
}

function stopKeyboardEvent(e: React.KeyboardEvent<HTMLElement>) {
  e.preventDefault()
  e.stopPropagation()
  e.nativeEvent.stopImmediatePropagation?.()
}

function isArrowKey(key: string): key is ArrowKey {
  return key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown'
}

function arrowDelta(key: string, step = KEYBOARD_STEP) {
  if (key === 'ArrowLeft') return { x: -step, y: 0 }
  if (key === 'ArrowRight') return { x: step, y: 0 }
  if (key === 'ArrowUp') return { x: 0, y: -step }
  if (key === 'ArrowDown') return { x: 0, y: step }
  return null
}

function ellipseRadiusValueDelta(handle: Extract<HandleTarget, { kind: 'ellipse-rx' | 'ellipse-ry' }>, key: string, step = KEYBOARD_STEP) {
  if (handle.kind === 'ellipse-rx') {
    if (key === 'ArrowRight' || key === 'ArrowUp') return step
    if (key === 'ArrowLeft' || key === 'ArrowDown') return -step
  }

  if (key === 'ArrowDown' || key === 'ArrowRight') return step
  if (key === 'ArrowUp' || key === 'ArrowLeft') return -step
  return 0
}

function insetValueDelta(side: Side, key: string, step = KEYBOARD_STEP) {
  if (side === 'top') {
    if (key === 'ArrowDown' || key === 'ArrowRight') return step
    if (key === 'ArrowUp' || key === 'ArrowLeft') return -step
  } else if (side === 'right') {
    if (key === 'ArrowLeft' || key === 'ArrowUp') return step
    if (key === 'ArrowRight' || key === 'ArrowDown') return -step
  } else if (side === 'bottom') {
    if (key === 'ArrowUp' || key === 'ArrowRight') return step
    if (key === 'ArrowDown' || key === 'ArrowLeft') return -step
  } else if (side === 'left') {
    if (key === 'ArrowRight' || key === 'ArrowUp') return step
    if (key === 'ArrowLeft' || key === 'ArrowDown') return -step
  }
  return 0
}

function cornerRadiusDelta(corner: CornerName, key: string, step = KEYBOARD_STEP) {
  const delta = { x: 0, y: 0 }
  const horizontalSign = corner === 'topRight' || corner === 'bottomRight' ? -1 : 1
  const verticalSign = corner === 'bottomRight' || corner === 'bottomLeft' ? -1 : 1

  if (key === 'ArrowRight') delta.x = step * horizontalSign
  if (key === 'ArrowLeft') delta.x = -step * horizontalSign
  if (key === 'ArrowDown') delta.y = step * verticalSign
  if (key === 'ArrowUp') delta.y = -step * verticalSign

  return delta
}

function lockedRadiusValue(radius: CornerRadius) {
  return Math.max(0, (radius.x + radius.y) / 2)
}

function updateShapeForKeyboard(
  shape: ClipShape,
  handle: HandleTarget,
  key: string,
  options: { canvas?: HTMLElement | null; insetSideMode?: InsetModifierMode; insetRadiusMode?: InsetModifierMode; insetRadiusUnlocked?: boolean; ellipseScaleProportional?: boolean; circleRadiusAngle?: number; polygonPointIndexes?: number[]; step?: number } = {},
) {
  const step = options.step || KEYBOARD_STEP
  const delta = arrowDelta(key, step)
  if (!delta || shape.kind === 'none') return { shape }

  if (shape.kind === 'raw' && shape.editable && options.canvas) {
    const currentPoint = rawEditableHandlePoint(shape.editable, handle, options.canvas)
    if (!currentPoint) return { shape }
    const target: DragTarget = {
      ...handle,
      before: shape,
      polygonPointIndexes: isPolygonPointHandle(handle) ? options.polygonPointIndexes : undefined,
    }
    return {
      shape: updateShapeForDrag(shape, target, currentPoint.x + delta.x, currentPoint.y + delta.y, {
        canvas: options.canvas,
        insetRadiusMode: options.insetRadiusMode,
        insetRadiusUnlocked: options.insetRadiusUnlocked,
        insetSideMode: options.insetSideMode,
        ellipseScaleProportional: options.ellipseScaleProportional,
      }),
    }
  }

  if (handle.kind === 'polygon-point' && shape.kind === 'polygon') {
    const point = shape.points[handle.index]
    if (!point) return { shape }
    const selectedIndexes = new Set(options.polygonPointIndexes?.length ? options.polygonPointIndexes : [handle.index])
    return {
      shape: {
        kind: 'polygon' as const,
        points: shape.points.map((item, index) => (
          selectedIndexes.has(index)
            ? { x: item.x + delta.x, y: item.y + delta.y }
            : item
        )),
      },
    }
  }

  if (handle.kind === 'circle-center' && shape.kind === 'circle') {
    return { shape: { ...shape, cx: shape.cx + delta.x, cy: shape.cy + delta.y } }
  }

  if (handle.kind === 'circle-radius' && shape.kind === 'circle') {
    const angle = options.circleRadiusAngle ?? 0
    const x = shape.cx + Math.cos(angle) * shape.radius + delta.x
    const y = shape.cy + Math.sin(angle) * shape.radius + delta.y
    const radius = Math.max(0, Math.sqrt((x - shape.cx) ** 2 + (y - shape.cy) ** 2))
    return {
      shape: { ...shape, radius },
      circleRadiusAngle: radius > 0 ? Math.atan2(y - shape.cy, x - shape.cx) : angle,
    }
  }

  if (handle.kind === 'ellipse-center' && shape.kind === 'ellipse') {
    return { shape: { ...shape, cx: shape.cx + delta.x, cy: shape.cy + delta.y } }
  }

  if (handle.kind === 'ellipse-rx' && shape.kind === 'ellipse') {
    const radiusDelta = ellipseRadiusValueDelta(handle, key, step)
    if (!radiusDelta) return { shape }
    const nextRx = Math.max(0, shape.rx + radiusDelta)
    if (options.ellipseScaleProportional && shape.rx > 0) {
      const scale = nextRx / shape.rx
      return { shape: { ...shape, rx: nextRx, ry: Math.max(0, shape.ry * scale) } }
    }
    return { shape: { ...shape, rx: nextRx } }
  }

  if (handle.kind === 'ellipse-ry' && shape.kind === 'ellipse') {
    const radiusDelta = ellipseRadiusValueDelta(handle, key, step)
    if (!radiusDelta) return { shape }
    const nextRy = Math.max(0, shape.ry + radiusDelta)
    if (options.ellipseScaleProportional && shape.ry > 0) {
      const scale = nextRy / shape.ry
      return { shape: { ...shape, ry: nextRy, rx: Math.max(0, shape.rx * scale) } }
    }
    return { shape: { ...shape, ry: nextRy } }
  }

  if (shape.kind === 'inset') {
    const side = insetSideForHandle(handle)
    if (side) {
      const mode = options.insetSideMode || 'single'
      const next: InsetShape = { ...shape }

      if (mode === 'all') {
        const valueDelta = insetValueDelta(side, key, step)
        if (!valueDelta) return { shape }
        const value = next[side] + valueDelta
        next.top = value
        next.right = value
        next.bottom = value
        next.left = value
        return { shape: next }
      }

      const valueDelta = insetValueDelta(side, key, step)
      if (!valueDelta) return { shape }
      if (mode === 'opposite') {
        const oppositeSide = oppositeInsetSide(side)
        next[side] += valueDelta
        next[oppositeSide] += valueDelta
        return { shape: next }
      }

      next[side] += valueDelta
      return { shape: next }
    }

    if (handle.kind === 'inset-radius') {
      const mode = options.insetRadiusMode || 'single'
      const radiusDelta = cornerRadiusDelta(handle.corner, key, step)
      if (!radiusDelta.x && !radiusDelta.y) return { shape }
      const nextRadii = { ...shape.radii }
      const activeRadius = shape.radii[handle.corner]
      const radiusDeltaValue = radiusDelta.x || radiusDelta.y
      const nextRadius = options.insetRadiusUnlocked
        ? {
          x: Math.max(0, activeRadius.x + radiusDelta.x),
          y: Math.max(0, activeRadius.y + radiusDelta.y),
        }
        : (() => {
          const value = Math.max(0, lockedRadiusValue(activeRadius) + radiusDeltaValue)
          return { x: value, y: value }
        })()
      const setRadius = (corner: CornerName) => {
        nextRadii[corner] = { ...nextRadius }
      }

      insetCornersForMode(handle.corner, mode).forEach(setRadius)

      return { shape: { ...shape, radii: nextRadii } }
    }
  }

  return { shape }
}

export default function ClipPath({ value, onApply, onClear }: {
  /** The clip-path currently on the target (as the style panel reads it for the
      active selector + breakpoint); the editor opens on it. */
  value?: string | null
  /** The style panel's writers for the selected selector + breakpoint; they own
      the target and undo. onApply gets a ready-to-use `clip-path` value. */
  onApply: (value: string) => void
  onClear: () => void
}) {
  const [initialShape] = useState<ClipShape>(() => (value ? normalizeClipPathValue(value).shape : NONE_SHAPE))
  const [shape, setShape] = useState<ClipShape>(initialShape)
  const [codeValue, setCodeValue] = useState(() => formatCodeValue(initialShape))
  const [activePreset, setActivePreset] = useState<string>(() => matchPreset(initialShape) || NONE_PRESET)
  const [isPresetOpen, setIsPresetOpen] = useState(false)
  const [isCodeTransitioning, setIsCodeTransitioning] = useState(false)
  const [circleRadiusAngle, setCircleRadiusAngle] = useState(0)
  const [selectedHandle, setSelectedHandle] = useState<HandleTarget | null>(null)
  const [selectedCodeHandles, setSelectedCodeHandles] = useState<HandleTarget[]>([])
  const [isShapeTransformSelected, setIsShapeTransformSelected] = useState(false)
  const [activeInsetModifierMode, setActiveInsetModifierMode] = useState<InsetModifierMode>('single')
  const [activePresetIndex, setActivePresetIndex] = useState(() => PRESET_NAMES.indexOf(matchPreset(initialShape) || NONE_PRESET))
  const [handleBounds, setHandleBounds] = useState<CanvasHandleBounds | null>(null)
  const [canvasSize, setCanvasSize] = useState<CanvasSize | null>(null)
  const [polygonPointColors, setPolygonPointColors] = useState<string[]>([])
  const [shapeFitMode, setShapeFitMode] = useState<ShapeFitMode>('contain')
  const [shapeScaleUseVariable, setShapeScaleUseVariable] = useState(false)
  const [shapeScaleVariableName, setShapeScaleVariableName] = useState(DEFAULT_SHAPE_SCALE_VARIABLE_NAME)
  const [shapeOffsetLeftVariableName, setShapeOffsetLeftVariableName] = useState(DEFAULT_SHAPE_OFFSET_LEFT_VARIABLE_NAME)
  const [shapeOffsetTopVariableName, setShapeOffsetTopVariableName] = useState(DEFAULT_SHAPE_OFFSET_TOP_VARIABLE_NAME)
  const [selectionRect, setSelectionRect] = useState<SelectionRect | null>(null)
  const [snapGuides, setSnapGuides] = useState<SnapGuides | null>(null)
  const [clipPathStyleOrigin, setClipPathStyleOrigin] = useState<ClipPathStyleOrigin>('none')
  const [isClipPathLabelMenuOpen, setIsClipPathLabelMenuOpen] = useState(false)
  const [isShortcutHelpOpen, setIsShortcutHelpOpen] = useState(false)
  const [shortcutHelpPortalTarget, setShortcutHelpPortalTarget] = useState<HTMLElement | null>(null)

  const canvasWrapRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLDivElement | null>(null)
  const clipPathLabelRef = useRef<HTMLDivElement | null>(null)
  const shortcutHelpRef = useRef<HTMLDivElement | null>(null)
  const presetDropdownRef = useRef<HTMLDivElement | null>(null)
  const presetButtonRef = useRef<HTMLButtonElement | null>(null)
  const presetListRef = useRef<HTMLDivElement | null>(null)
  const presetTypeaheadRef = useRef('')
  const presetTypeaheadTimerRef = useRef<number | null>(null)
  const dragTargetRef = useRef<DragTarget | null>(null)
  const polygonSelectionDragRef = useRef<PolygonSelectionDrag | null>(null)
  const shapeTransformDragRef = useRef<ShapeTransformDrag | null>(null)
  const activePointerIdRef = useRef<number | null>(null)
  const activePointerCaptureRef = useRef<HTMLElement | null>(null)

  const selectedHandleRef = useRef<HandleTarget | null>(null)
  const selectedHandlesRef = useRef<HandleTarget[]>([])
  const isShapeTransformSelectedRef = useRef(false)
  const handleBoundsRef = useRef<CanvasHandleBounds | null>(null)
  const polygonPointColorsRef = useRef<string[]>([])
  const spaceKeyPressedRef = useRef(false)
  const radiusUnlockKeyPressedRef = useRef(false)
  const keyboardModifiersRef = useRef<KeyboardModifiers>({ altKey: false, shiftKey: false, radiusUnlocked: false })
  const pressedArrowKeysRef = useRef<Set<ArrowKey>>(new Set())
  const handledKeyboardEventsRef = useRef<WeakSet<Event>>(new WeakSet())
  const keyboardMoveDelayTimerRef = useRef<number | null>(null)
  const keyboardMoveTimerRef = useRef<number | null>(null)
  const polygonDisplayProjectionsRef = useRef<Map<number, PolygonDisplayProjection>>(new Map())
  const isPresetOpenRef = useRef(false)
  const circleRadiusAngleRef = useRef(0)
  const codeChangedShapeRef = useRef(false)
  const codeTransitionTimerRef = useRef<number | null>(null)
  const shapeRef = useRef<ClipShape>(initialShape)
  const shapeFitModeRef = useRef<ShapeFitMode>('contain')
  const shapeScaleUseVariableRef = useRef(false)
  const shapeScaleVariableNameRef = useRef(DEFAULT_SHAPE_SCALE_VARIABLE_NAME)
  const shapeOffsetLeftVariableNameRef = useRef(DEFAULT_SHAPE_OFFSET_LEFT_VARIABLE_NAME)
  const shapeOffsetTopVariableNameRef = useRef(DEFAULT_SHAPE_OFFSET_TOP_VARIABLE_NAME)
  const pastedShapeSvgCacheRef = useRef<PastedShapeSvgCache | null>(null)
  // The write sink: throttles shape edits into the panel's apply/clear. Seeded
  // with the opening value so merely opening the editor writes nothing.
  const onApplyRef = useRef(onApply)
  const onClearRef = useRef(onClear)
  onApplyRef.current = onApply
  onClearRef.current = onClear
  const writerRef = useRef<ClipPathWriter | null>(null)
  if (!writerRef.current) {
    writerRef.current = createClipPathWriter({
      apply: (next) => onApplyRef.current(next),
      clear: () => onClearRef.current(),
      onWritten: (written) => setClipPathStyleOrigin(isNoneClipPathValue(written) ? 'none' : 'current'),
      initial: formatClipPath(initialShape),
    })
  }

  const historyRef = useRef<ClipShape[]>([initialShape])
  const historyIndexRef = useRef<number>(0)

  const css = useMemo(() => formatClipPath(shape), [shape])
  const previewCss = useMemo(() => formatClipPathForPreview(shape, css, canvasSize), [canvasSize, css, shape])
  const codeTokenHighlights = useMemo(() => buildClipPathCodeHighlights(shape, codeValue, polygonPointColors), [shape, codeValue, polygonPointColors])
  const codeHandleColorClasses = useMemo(() => {
    const colorClasses = new Map<string, string>()
    codeTokenHighlights.forEach((highlight) => {
      highlight.handles.forEach((handle) => colorClasses.set(handleKey(handle), highlight.colorClass))
    })
    return colorClasses
  }, [codeTokenHighlights])
  const selectedCodeTokenHighlights = useMemo<CodeEditorTokenHighlight[]>(() => {
    const selectedHandles = selectedCodeHandles.length
      ? selectedCodeHandles
      : selectedHandle
        ? [selectedHandle]
        : []
    if (!selectedHandles.length) return codeTokenHighlights

    const selectionHighlights: CodeEditorTokenHighlight[] = []
    const seenRanges = new Set<string>()

    selectedHandles.forEach((selected) => {
      const ranges = codeTokenHighlights
        .filter((highlight) => highlight.handles.some((handle) => handlesMatch(selected, handle)))
        .sort((a, b) => a.from - b.from || a.to - b.to)

      let group: ClipPathCodeHighlight[] = []
      const flushGroup = () => {
        if (!group.length) return
        const from = group[0].from
        const to = group[group.length - 1].to
        const colorClass = group[0].colorClass
        const key = `${from}:${to}:${colorClass}`
        if (!seenRanges.has(key)) {
          seenRanges.add(key)
          selectionHighlights.push({
            from,
            to,
            className: `clip-path_code-token-selection ${colorClass}`,
          })
        }
        group = []
      }

      ranges.forEach((range) => {
        const previous = group[group.length - 1]
        if (previous && !/^\s*$/.test(codeValue.slice(previous.to, range.from))) {
          flushGroup()
        }
        group.push(range)
      })
      flushGroup()
    })

    return [...selectionHighlights, ...codeTokenHighlights]
  }, [codeTokenHighlights, codeValue, selectedCodeHandles, selectedHandle])
  const shortcutHelpGroups = useMemo(() => clipPathShortcutGroups(shape, shapeFitMode), [shape, shapeFitMode])
  shapeRef.current = shape
  shapeFitModeRef.current = shapeFitMode
  shapeScaleUseVariableRef.current = shapeScaleUseVariable
  shapeScaleVariableNameRef.current = shapeScaleVariableName
  shapeOffsetLeftVariableNameRef.current = shapeOffsetLeftVariableName
  shapeOffsetTopVariableNameRef.current = shapeOffsetTopVariableName
  isShapeTransformSelectedRef.current = isShapeTransformSelected
  handleBoundsRef.current = handleBounds
  isPresetOpenRef.current = isPresetOpen
  circleRadiusAngleRef.current = circleRadiusAngle

  const syncPresetForShape = (next: ClipShape) => {
    const matchedPreset = matchPreset(next)
    const nextPreset = matchedPreset || NONE_PRESET
    setActivePreset(nextPreset)
    setActivePresetIndex(PRESET_NAMES.indexOf(nextPreset))
  }

  const syncPolygonPointColors = (colors: string[]) => {
    polygonPointColorsRef.current = colors
    setPolygonPointColors(colors)
  }

  const syncPolygonPointColorsForShape = (next: ClipShape, colors = polygonPointColorsRef.current) => {
    syncPolygonPointColors(next.kind === 'polygon' ? normalizePolygonPointColors(next.points.length, colors) : [])
  }

  const currentShapeScaleOptions = (
    overrides: Partial<ShapeScaleOptions> = {},
  ): ShapeScaleOptions => ({
    useVariable: overrides.useVariable ?? shapeScaleUseVariableRef.current,
    variableName: overrides.variableName ?? shapeScaleVariableNameRef.current,
    offsetLeftVariableName: overrides.offsetLeftVariableName ?? shapeOffsetLeftVariableNameRef.current,
    offsetTopVariableName: overrides.offsetTopVariableName ?? shapeOffsetTopVariableNameRef.current,
  })

  const syncShapeScaleOptionsForLoadedShape = (next: ClipShape) => {
    if (next.kind !== 'shape') return
    const variableName = shapeScaleVariableNameFromValue(next.value)
    const offsetNames = shapeOffsetVariableNamesFromValue(next.value)
    const nextUseVariable = Boolean(variableName)
    shapeScaleUseVariableRef.current = nextUseVariable
    setShapeScaleUseVariable(nextUseVariable)

    if (variableName) {
      shapeScaleVariableNameRef.current = variableName
      setShapeScaleVariableName(variableName)
    }
    if (offsetNames?.offsetLeftVar) {
      shapeOffsetLeftVariableNameRef.current = offsetNames.offsetLeftVar
      setShapeOffsetLeftVariableName(offsetNames.offsetLeftVar)
    }
    if (offsetNames?.offsetTopVar) {
      shapeOffsetTopVariableNameRef.current = offsetNames.offsetTopVar
      setShapeOffsetTopVariableName(offsetNames.offsetTopVar)
    }
  }

  const syncShapeFitModeForLoadedShape = (next: ClipShape, fallbackMode?: ShapeFitMode) => {
    if (next.kind !== 'shape') return
    if (fallbackMode !== 'stretch') syncShapeScaleOptionsForLoadedShape(next)
    const nextMode: ShapeFitMode = fallbackMode || (hasContainerQueryUnit(next.value) ? 'contain' : 'stretch')
    shapeFitModeRef.current = nextMode
    setShapeFitMode(nextMode)
  }

  const clearPastedShapeSvgCache = () => {
    pastedShapeSvgCacheRef.current = null
  }

  const shapeMatchesPastedSvgCache = (next: ClipShape, cache = pastedShapeSvgCacheRef.current) => (
    next.kind === 'shape' && Boolean(cache && (
      shapesClose(next, cache.stretch) ||
      shapesClose(next, cache.contain)
    ))
  )

  const matchingPastedSvgCacheForShape = (
    next: ClipShape,
    options: ShapeScaleOptions = currentShapeScaleOptions(),
  ) => {
    const cache = normalizeShapeFitCache(pastedShapeSvgCacheRef.current, options)
    return next.kind === 'shape' && cache && shapeMatchesPastedSvgCache(next, cache) ? cache : null
  }

  const cacheFromPastedShapeSvgSource = (source: string): PastedShapeSvgCache | null => {
    const stretch = parseSvgClipPathShape(source, 'stretch')
    const contain = parseSvgClipPathShape(source, 'contain', currentShapeScaleOptions())
    return normalizeShapeFitCache(stretch && contain ? { source, stretch, contain } : null, currentShapeScaleOptions())
  }

  const insertPolygonPointColor = (insertIndex: number, pointCount: number) => {
    const colors = normalizePolygonPointColors(pointCount, polygonPointColorsRef.current)
    const nextColor = nextPolygonPointColor(colors, insertIndex)
    const nextColors = [
      ...colors.slice(0, insertIndex),
      nextColor,
      ...colors.slice(insertIndex),
    ]
    syncPolygonPointColors(nextColors)
    return nextColors
  }

  const syncInsetModifierMode = (modifiers: KeyboardModifiers) => {
    const next = insetModifierModeFromKeys(modifiers)
    setActiveInsetModifierMode((current) => (current === next ? current : next))
    return next
  }

  const stopKeyboardMoveLoop = (clearKeys = true) => {
    if (keyboardMoveDelayTimerRef.current !== null) {
      window.clearTimeout(keyboardMoveDelayTimerRef.current)
      keyboardMoveDelayTimerRef.current = null
    }
    if (keyboardMoveTimerRef.current !== null) {
      window.clearInterval(keyboardMoveTimerRef.current)
      keyboardMoveTimerRef.current = null
    }
    if (clearKeys) pressedArrowKeysRef.current.clear()
  }

  const showSnapGuides = (guides: SnapGuides) => {
    setSnapGuides(normalizeSnapGuides(guides))
  }

  const clearSnapGuides = () => {
    setSnapGuides(null)
  }

  const setShapeTransformSelection = (selected: boolean) => {
    isShapeTransformSelectedRef.current = selected
    setIsShapeTransformSelected(selected)
    if (!selected) {
      if (!selectedHandleRef.current) stopKeyboardMoveLoop()
      clearSnapGuides()
      return
    }

    selectedHandleRef.current = null
    selectedHandlesRef.current = []
    setSelectedHandle(null)
    setSelectedCodeHandles([])
    setActiveInsetModifierMode('single')
  }

  const setHandleSelection = (handle: HandleTarget | null, handles = handle ? [handle] : []) => {
    if (isShapeTransformSelectedRef.current) {
      isShapeTransformSelectedRef.current = false
      setIsShapeTransformSelected(false)
    }
    const nextHandles = handle ? uniqueHandles(handles.length ? handles : [handle]) : []
    selectedHandleRef.current = handle
    selectedHandlesRef.current = nextHandles
    setSelectedHandle(handle)
    setSelectedCodeHandles(nextHandles)
    if (!handle) {
      spaceKeyPressedRef.current = false
      stopKeyboardMoveLoop()
      clearSnapGuides()
      setActiveInsetModifierMode('single')
    }
  }

  const selectHandle = (handle: HandleTarget | null) => {
    setHandleSelection(handle)
  }

  const getPolygonSelection = (handle: HandleTarget) => {
    if (!isPolygonPointHandle(handle)) return []

    const selectedPolygonHandles = selectedHandlesRef.current.filter(isPolygonPointHandle)
    return handleListIncludes(selectedPolygonHandles, handle)
      ? selectedPolygonHandles
      : [handle]
  }

  const getPolygonSelectionIndexes = (handle: HandleTarget) => (
    getPolygonSelection(handle).map((selected) => selected.index)
  )

  const getActivePolygonSelection = () => {
    const selectedPolygonHandles = selectedHandlesRef.current.filter(isPolygonPointHandle)
    if (selectedPolygonHandles.length) return selectedPolygonHandles

    const selectedHandle = selectedHandleRef.current
    return isPolygonPointHandle(selectedHandle) ? [selectedHandle] : []
  }

  const selectHandleFromPointer = (handle: HandleTarget, additive: boolean) => {
    if (isPolygonPointHandle(handle)) {
      const selectedPolygonHandles = selectedHandlesRef.current.filter(isPolygonPointHandle)
      if (additive) {
        const nextHandles = uniqueHandles([...selectedPolygonHandles, handle])
        setHandleSelection(handle, nextHandles)
        return nextHandles
      }

      if (selectedPolygonHandles.length > 1 && handleListIncludes(selectedPolygonHandles, handle)) {
        setHandleSelection(handle, selectedPolygonHandles)
        return selectedPolygonHandles
      }
    }

    setHandleSelection(handle)
    return [handle]
  }

  const selectHandleForKeyboard = (handle: HandleTarget) => {
    if (handleListIncludes(selectedHandlesRef.current, handle)) {
      selectedHandleRef.current = handle
      setSelectedHandle(handle)
      return
    }

    selectHandle(handle)
  }

  const canvasPointFromClient = (clientX: number, clientY: number): Point | null => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    return {
      x: ((clientX - rect.left) / rect.width) * 100,
      y: ((clientY - rect.top) / rect.height) * 100,
    }
  }

  const polygonDisplayPointForSelection = (points: Point[], index: number): Point => {
    const display = polygonHandleDisplayPoint(points, index, handleBoundsRef.current, polygonDisplayProjectionsRef.current.get(index)).point
    const bounds = handleBoundsRef.current
    if (!bounds || bounds.minX > bounds.maxX || bounds.minY > bounds.maxY) return display
    return {
      x: clampValue(display.x, bounds.minX, bounds.maxX),
      y: clampValue(display.y, bounds.minY, bounds.maxY),
    }
  }

  const applyPolygonSelectionRect = (selection: PolygonSelectionDrag) => {
    const current = shapeRef.current
    if (current.kind !== 'polygon') return

    const rect = rectFromPoints(selection.start, selection.current)
    const selectedByRect = current.points
      .map((_, index) => ({ kind: 'polygon-point' as const, index }))
      .filter((handle) => pointInRect(polygonDisplayPointForSelection(current.points, handle.index), rect))
    const validBaseHandles = selection.baseHandles
      .filter((handle) => handle.index >= 0 && handle.index < current.points.length)
    const nextHandles = selection.additive
      ? uniqueHandles([...validBaseHandles, ...selectedByRect])
      : selectedByRect
    const nextPrimary = selectedByRect[selectedByRect.length - 1] || nextHandles[nextHandles.length - 1] || null

    setHandleSelection(nextPrimary, nextHandles)
  }

  const focusSelectedHandle = () => {
    window.requestAnimationFrame(() => {
      document.querySelector<HTMLButtonElement>('.clip-path_handle.is-selected')?.focus({ preventScroll: true })
    })
  }

  const releaseActivePointerCapture = () => {
    const pointerId = activePointerIdRef.current
    const captureTarget = activePointerCaptureRef.current
    if (pointerId !== null && captureTarget?.hasPointerCapture?.(pointerId)) {
      try {
        captureTarget.releasePointerCapture(pointerId)
      } catch {
        /* pointer capture can already be gone after pointerup/cancel */
      }
    }
    activePointerIdRef.current = null
    activePointerCaptureRef.current = null
  }

  const finishDrag = (focusHandle = true, modifiers: KeyboardModifiers = keyboardModifiersRef.current) => {
    const target = dragTargetRef.current
    if (target) {
      setShape((current) => {
        commit(current)
        return current
      })
    }
    dragTargetRef.current = null
    clearSnapGuides()
    releaseActivePointerCapture()
    keyboardModifiersRef.current = {
      altKey: modifiers.altKey,
      shiftKey: modifiers.shiftKey,
      radiusUnlocked: radiusUnlockKeyPressedRef.current,
    }
    if (isInsetHandle(selectedHandleRef.current)) {
      syncInsetModifierMode(keyboardModifiersRef.current)
    } else {
      setActiveInsetModifierMode('single')
    }
    if (target && focusHandle) focusSelectedHandle()
  }

  const finishPolygonSelectionDrag = (applySelection = true) => {
    const selection = polygonSelectionDragRef.current
    if (!selection) return

    if (applySelection && selection.didMove) {
      applyPolygonSelectionRect(selection)
    } else if (applySelection && !selection.additive) {
      selectHandle(null)
    }

    polygonSelectionDragRef.current = null
    setSelectionRect(null)
    clearSnapGuides()
    releaseActivePointerCapture()
  }

  const shapeFromTransformDrag = (drag: ShapeTransformDrag, point: Point, modifiers: KeyboardModifiers = keyboardModifiersRef.current) => {
    const containModel = drag.fitMode === 'contain' ? containModelFromShape(drag.before) : null

    if (drag.mode === 'move') {
      const rawDx = point.x - drag.start.x
      const rawDy = point.y - drag.start.y
      const { dx, dy, guides } = snappedShapeMoveDelta(drag.bounds, rawDx, rawDy, { sticky: true })
      showSnapGuides(guides)
      if (containModel) {
        return shapeFromContainModel(drag.before, moveContainModel(containModel, dx, dy))
      }
      return transformShapeCanvasPoints(
        drag.before,
        drag.fitMode,
        drag.scaleOptions,
        (currentPoint) => ({ x: currentPoint.x + dx, y: currentPoint.y + dy }),
      )
    }

    if (!drag.corner) return null
    const resize = shapeResizeAnchorScale(drag.bounds, drag.corner, point, modifiers.altKey)
    if (!resize) return null
    const { anchor, scale } = resize
    clearSnapGuides()
    if (containModel) {
      return shapeFromContainModel(drag.before, resizeContainModel(containModel, anchor, scale))
    }
    return transformShapeCanvasPoints(
      drag.before,
      drag.fitMode,
      drag.scaleOptions,
      (currentPoint) => ({
        x: anchor.x + (currentPoint.x - anchor.x) * scale,
        y: anchor.y + (currentPoint.y - anchor.y) * scale,
      }),
    )
  }

  const finishShapeTransformDrag = (commitChange = true) => {
    const drag = shapeTransformDragRef.current
    if (drag && commitChange) {
      setShape((current) => {
        commit(current)
        return current
      })
    }
    shapeTransformDragRef.current = null
    clearSnapGuides()
    releaseActivePointerCapture()
  }

  const commit = (next: ClipShape) => {
    const current = historyRef.current[historyIndexRef.current]
    if (current && shapesClose(current, next)) return
    const truncated = historyRef.current.slice(0, historyIndexRef.current + 1)
    truncated.push(next)
    if (truncated.length > HISTORY_LIMIT) truncated.shift()
    historyRef.current = truncated
    historyIndexRef.current = truncated.length - 1
  }

  const undo = () => {
    if (historyIndexRef.current <= 0) return
    clearPastedShapeSvgCache()
    historyIndexRef.current -= 1
    const previous = historyRef.current[historyIndexRef.current]
    setShape(previous)
    syncPolygonPointColorsForShape(previous)
    syncPresetForShape(previous)
  }

  const redo = () => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return
    clearPastedShapeSvgCache()
    historyIndexRef.current += 1
    const next = historyRef.current[historyIndexRef.current]
    setShape(next)
    syncPolygonPointColorsForShape(next)
    syncPresetForShape(next)
  }

  const deleteSelectedPolygonPoints = () => {
    const current = shapeRef.current
    if (current.kind !== 'polygon') return false

    const selectedIndexes = Array.from(new Set(
      getActivePolygonSelection()
        .map((handle) => handle.index)
        .filter((index) => index >= 0 && index < current.points.length),
    )).sort((a, b) => a - b)
    if (!selectedIndexes.length || current.points.length - selectedIndexes.length < 3) return false

    const indexesToDelete = new Set(selectedIndexes)
    const activeIndex = selectedHandleRef.current?.kind === 'polygon-point' &&
      indexesToDelete.has(selectedHandleRef.current.index)
      ? selectedHandleRef.current.index
      : selectedIndexes[0]
    const previousOldIndex = previousSurvivingPolygonIndex(current.points.length, indexesToDelete, activeIndex)
    const previousNewIndex = previousOldIndex === null
      ? null
      : remapPolygonIndexAfterDelete(previousOldIndex, indexesToDelete)
    const nextSelectedHandle: HandleTarget | null = previousNewIndex === null
      ? null
      : { kind: 'polygon-point', index: previousNewIndex }
    const next: ClipShape = {
      kind: 'polygon',
      points: current.points.filter((_, index) => !indexesToDelete.has(index)),
    }
    const nextColors = normalizePolygonPointColors(current.points.length, polygonPointColorsRef.current)
      .filter((_, index) => !indexesToDelete.has(index))

    setHandleSelection(nextSelectedHandle)
    shapeRef.current = next
    syncPolygonPointColors(nextColors)
    setShape(next)
    commit(next)
    syncPresetForShape(next)
    if (nextSelectedHandle) focusSelectedHandle()
    return true
  }

  const duplicatePolygonPoint = (index: number, options: { commitChange?: boolean; selectDuplicate?: boolean } = {}) => {
    const current = shapeRef.current
    if (current.kind !== 'polygon') return null

    const point = current.points[index]
    if (!point) return null

    const duplicateIndex = index + 1
    const next: ClipShape = {
      kind: 'polygon',
      points: [
        ...current.points.slice(0, duplicateIndex),
        offsetDuplicatePoint(point),
        ...current.points.slice(duplicateIndex),
      ],
    }
    const duplicateHandle: HandleTarget = { kind: 'polygon-point', index: duplicateIndex }

    insertPolygonPointColor(duplicateIndex, current.points.length)
    shapeRef.current = next
    setShape(next)
    if (options.commitChange ?? true) commit(next)
    syncPresetForShape(next)
    if (options.selectDuplicate ?? true) setHandleSelection(duplicateHandle)

    return { shape: next, handle: duplicateHandle }
  }

  const duplicateSelectedPolygonPoint = () => {
    const [firstSelectedPoint] = getActivePolygonSelection()
    if (!firstSelectedPoint) return false
    return Boolean(duplicatePolygonPoint(firstSelectedPoint.index))
  }

  const closePresetDropdown = () => {
    setIsPresetOpen(false)
  }

  const focusPresetList = () => {
    window.requestAnimationFrame(() => presetListRef.current?.focus())
  }

  const openPresetDropdown = (index = PRESET_NAMES.indexOf(activePreset)) => {
    const nextIndex = index >= 0 ? index : 0
    setActivePresetIndex(nextIndex)
    setIsPresetOpen(true)
    focusPresetList()
  }

  const choosePreset = (name: string) => {
    const preset = PRESETS[name]
    let nextPreset = preset
    clearPastedShapeSvgCache()
    selectHandle(null)
    clearSnapGuides()
    if (preset.kind === 'circle') setCircleRadiusAngle(0)
    if (preset.kind === 'shape') {
      shapeScaleUseVariableRef.current = false
      shapeScaleVariableNameRef.current = DEFAULT_SHAPE_SCALE_VARIABLE_NAME
      shapeOffsetLeftVariableNameRef.current = DEFAULT_SHAPE_OFFSET_LEFT_VARIABLE_NAME
      shapeOffsetTopVariableNameRef.current = DEFAULT_SHAPE_OFFSET_TOP_VARIABLE_NAME
      setShapeScaleUseVariable(false)
      setShapeScaleVariableName(DEFAULT_SHAPE_SCALE_VARIABLE_NAME)
      setShapeOffsetLeftVariableName(DEFAULT_SHAPE_OFFSET_LEFT_VARIABLE_NAME)
      setShapeOffsetTopVariableName(DEFAULT_SHAPE_OFFSET_TOP_VARIABLE_NAME)
      const cache = cacheFromShapeFitVariants(preset, DEFAULT_SHAPE_SCALE_OPTIONS)
      if (cache) {
        pastedShapeSvgCacheRef.current = cache
        nextPreset = cache.contain
      }
      shapeFitModeRef.current = 'contain'
      setShapeFitMode('contain')
    }
    setActivePreset(name)
    shapeRef.current = nextPreset
    setCodeValue(formatCodeValue(nextPreset))
    setShape(nextPreset)
    syncPolygonPointColorsForShape(nextPreset, [])
    commit(nextPreset)
    setIsPresetOpen(false)
    window.requestAnimationFrame(() => presetButtonRef.current?.focus())
  }

  const resetCurrentBreakpointClipPath = () => {
    setIsClipPathLabelMenuOpen(false)
    writerRef.current?.clearNow()
    setClipPathStyleOrigin('none')
  }

  const onClipPathLabelClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    // Current → reset menu (Option-click resets immediately). None → nothing.
    if (clipPathStyleOrigin === 'none') return

    if (e.altKey) {
      resetCurrentBreakpointClipPath()
      return
    }

    setIsClipPathLabelMenuOpen((isOpen) => !isOpen)
  }

  const stopCodeTransition = () => {
    if (codeTransitionTimerRef.current !== null) {
      window.clearTimeout(codeTransitionTimerRef.current)
      codeTransitionTimerRef.current = null
    }
    setIsCodeTransitioning(false)
  }

  const startCodeTransition = () => {
    if (codeTransitionTimerRef.current !== null) {
      window.clearTimeout(codeTransitionTimerRef.current)
    }
    setIsCodeTransitioning(true)
    codeTransitionTimerRef.current = window.setTimeout(() => {
      setIsCodeTransitioning(false)
      codeTransitionTimerRef.current = null
    }, 420)
  }

  const onCodeChange = (nextValue: string) => {
    setCodeValue(nextValue)
    if (!nextValue.trim()) {
      if (shape.kind === 'none') return

      clearPastedShapeSvgCache()
      selectHandle(null)
      codeChangedShapeRef.current = true
      startCodeTransition()
      setShape(NONE_SHAPE)
      syncPolygonPointColorsForShape(NONE_SHAPE)
      commit(NONE_SHAPE)
      syncPresetForShape(NONE_SHAPE)
      return
    }

    const parsed = parseClipPathInput(nextValue)
    if (!parsed) return

    if (shapesClose(shape, parsed)) return
    clearPastedShapeSvgCache()
    selectHandle(null)
    codeChangedShapeRef.current = true
    startCodeTransition()
    if (parsed.kind === 'none') {
      setCodeValue('')
    }
    if (parsed.kind === 'circle' && shape.kind !== 'circle') {
      setCircleRadiusAngle(0)
    }
    syncShapeFitModeForLoadedShape(parsed)
    setShape(parsed)
    syncPolygonPointColorsForShape(parsed)
    commit(parsed)
    syncPresetForShape(parsed)
  }

  const onCodeSelectionChange = (position: number) => {
    if (dragTargetRef.current) return
    const activeElement = document.activeElement
    if (!(activeElement instanceof Element) || !activeElement.closest('.code-editor')) return

    const match = codeTokenHighlights.find((highlight) => position >= highlight.from && position <= highlight.to)
    if (!match) {
      selectHandle(null)
      return
    }

    const [primaryHandle] = match.handles
    setHandleSelection(primaryHandle || null, match.handles)
  }

  const applyPastedSvgClipPath = (
    next: ClipShape,
    options: { shapeSvgCache?: PastedShapeSvgCache | null; shapeFitMode?: ShapeFitMode } = {},
  ) => {
    if (options.shapeSvgCache !== undefined) {
      pastedShapeSvgCacheRef.current = normalizeShapeFitCache(options.shapeSvgCache, currentShapeScaleOptions())
    }
    syncShapeFitModeForLoadedShape(next, options.shapeFitMode)

    const current = shapeRef.current
    if (shapesClose(current, next)) return

    selectHandle(null)
    codeChangedShapeRef.current = false
    startCodeTransition()
    shapeRef.current = next
    syncPolygonPointColorsForShape(next, [])
    setCodeValue(formatCodeValue(next))
    setShape(next)
    commit(next)
    syncPresetForShape(next)
  }

  const parseClipboardSvgShape = (text: string, html: string, fitMode: ShapeFitMode) => {
    const textCache = cacheFromPastedShapeSvgSource(text)
    if (textCache) return { shape: shapeFromPastedSvgCache(textCache, fitMode), cache: textCache }

    const htmlCache = cacheFromPastedShapeSvgSource(html)
    return htmlCache ? { shape: shapeFromPastedSvgCache(htmlCache, fitMode), cache: htmlCache } : null
  }

  const setShapeFitModeFromControl = (nextMode: ShapeFitMode) => {
    if (nextMode === shapeFitModeRef.current) return
    const currentShape = shapeRef.current
    if (currentShape.kind !== 'shape') return

    const shapeScaleOptions = currentShapeScaleOptions()
    const cache = matchingPastedSvgCacheForShape(currentShape) || cacheFromShapeFitVariants(currentShape, shapeScaleOptions)
    const nextShape = cache
      ? shapeFromPastedSvgCache(cache, nextMode)
      : convertShapeFitMode(currentShape, nextMode, shapeScaleOptions)
    if (!nextShape) return

    setShapeFitMode(nextMode)
    shapeFitModeRef.current = nextMode

    if (cache) pastedShapeSvgCacheRef.current = cache
    applyPastedSvgClipPath(nextShape, { shapeSvgCache: cache, shapeFitMode: nextMode })
  }

  const setShapeScaleOptionsFromControl = (nextOptions: ShapeScaleOptions) => {
    const currentShape = shapeRef.current
    const previousOptions = currentShapeScaleOptions()
    // The contain encoding always uses variables now; sanitize for emit, but keep the raw typed
    // strings in state so the inputs stay editable. Empty fields fall back to the defaults.
    const rawSize = nextOptions.variableName
    const rawLeft = nextOptions.offsetLeftVariableName ?? shapeOffsetLeftVariableNameRef.current
    const rawTop = nextOptions.offsetTopVariableName ?? shapeOffsetTopVariableNameRef.current
    const normalizedOptions: ShapeScaleOptions = {
      useVariable: true,
      variableName: sanitizeShapeScaleVariableName(rawSize) || DEFAULT_SHAPE_SCALE_VARIABLE_NAME,
      offsetLeftVariableName: sanitizeShapeScaleVariableName(rawLeft) || DEFAULT_SHAPE_OFFSET_LEFT_VARIABLE_NAME,
      offsetTopVariableName: sanitizeShapeScaleVariableName(rawTop) || DEFAULT_SHAPE_OFFSET_TOP_VARIABLE_NAME,
    }

    shapeScaleUseVariableRef.current = true
    shapeScaleVariableNameRef.current = rawSize
    shapeOffsetLeftVariableNameRef.current = rawLeft
    shapeOffsetTopVariableNameRef.current = rawTop
    setShapeScaleUseVariable(true)
    setShapeScaleVariableName(rawSize)
    setShapeOffsetLeftVariableName(rawLeft)
    setShapeOffsetTopVariableName(rawTop)

    if (currentShape.kind !== 'shape') return

    const currentCache = matchingPastedSvgCacheForShape(currentShape, previousOptions) ||
      cacheFromShapeFitVariants(currentShape, previousOptions)
    const nextCache = currentCache ? normalizeShapeFitCache(currentCache, normalizedOptions) : null
    if (nextCache) pastedShapeSvgCacheRef.current = nextCache

    if (shapeFitModeRef.current !== 'contain') return

    const nextShape = nextCache?.contain || normalizeContainShapeCoordinates(currentShape, normalizedOptions)
    applyPastedSvgClipPath(nextShape, { shapeSvgCache: nextCache, shapeFitMode: 'contain' })
  }

  const moveActivePreset = (nextIndex: number) => {
    const wrappedIndex = (nextIndex + PRESET_NAMES.length) % PRESET_NAMES.length
    setActivePresetIndex(wrappedIndex)
  }

  const guidePointForHandle = (targetShape: ClipShape, handle: HandleTarget, circleAngle = circleRadiusAngleRef.current): Point | null => {
    if (targetShape.kind === 'raw' && targetShape.editable && canvasRef.current) {
      return rawEditableHandlePoint(targetShape.editable, handle, canvasRef.current)
    }

    if (handle.kind === 'polygon-point' && targetShape.kind === 'polygon') {
      return targetShape.points[handle.index] || null
    }

    if (handle.kind === 'circle-center' && targetShape.kind === 'circle') {
      return { x: targetShape.cx, y: targetShape.cy }
    }

    if (handle.kind === 'circle-radius' && targetShape.kind === 'circle') {
      return {
        x: targetShape.cx + Math.cos(circleAngle) * targetShape.radius,
        y: targetShape.cy + Math.sin(circleAngle) * targetShape.radius,
      }
    }

    if (handle.kind === 'ellipse-center' && targetShape.kind === 'ellipse') {
      return { x: targetShape.cx, y: targetShape.cy }
    }

    if (handle.kind === 'ellipse-rx' && targetShape.kind === 'ellipse') {
      return { x: targetShape.cx + targetShape.rx, y: targetShape.cy }
    }

    if (handle.kind === 'ellipse-ry' && targetShape.kind === 'ellipse') {
      return { x: targetShape.cx, y: targetShape.cy + targetShape.ry }
    }

    if (targetShape.kind !== 'inset') return null

    const { x0, y0, x1, y1, width, height } = insetBox(targetShape)
    if (handle.kind === 'inset-top') return { x: x0 + width / 2, y: targetShape.top }
    if (handle.kind === 'inset-right') return { x: 100 - targetShape.right, y: y0 + height / 2 }
    if (handle.kind === 'inset-bottom') return { x: x0 + width / 2, y: 100 - targetShape.bottom }
    if (handle.kind === 'inset-left') return { x: targetShape.left, y: y0 + height / 2 }

    if (handle.kind === 'inset-radius') {
      const radius = targetShape.radii[handle.corner]
      const canvasRadius = insetRadiusToCanvas(targetShape, radius)
      if (handle.corner === 'topLeft') return { x: targetShape.left + canvasRadius.x, y: targetShape.top + canvasRadius.y }
      if (handle.corner === 'topRight') return { x: x1 - canvasRadius.x, y: targetShape.top + canvasRadius.y }
      if (handle.corner === 'bottomRight') return { x: x1 - canvasRadius.x, y: y1 - canvasRadius.y }
      return { x: targetShape.left + canvasRadius.x, y: y1 - canvasRadius.y }
    }

    return null
  }

  const targetWithDragOrigin = (target: DragTarget, pointer: Point): DragTarget => {
    const handlePoint = guidePointForHandle(target.before, handleFromDragTarget(target))
    return handlePoint
      ? { ...target, dragOrigin: { pointer, handle: handlePoint } }
      : target
  }

  const dragPointForTarget = (target: DragTarget, rawPoint: Point) => {
    const origin = target.dragOrigin
    if (!origin) return rawPoint

    return {
      x: origin.handle.x + rawPoint.x - origin.pointer.x,
      y: origin.handle.y + rawPoint.y - origin.pointer.y,
    }
  }

  const keyboardGuidesForHandles = (
    targetShape: ClipShape,
    handles: HandleTarget[],
    circleAngle = circleRadiusAngleRef.current,
  ) => {
    const guides = handles.map((handle) => {
      const point = guidePointForHandle(targetShape, handle, circleAngle)
      if (!point) return emptySnapGuides()

      if (targetShape.kind === 'inset' && handle.kind === 'inset-radius') {
        const { x0, y0, x1, y1, width, height } = insetBox(targetShape)
        return pointAlignmentGuides(
          point,
          [0, x0, x0 + width / 2, 50, x1, 100],
          [0, y0, y0 + height / 2, 50, y1, 100],
        )
      }

      return pointAlignmentGuides(point, [0, 50, 100], [0, 50, 100])
    })

    return mergeSnapGuides(...guides)
  }

  const handlePresetTypeahead = (key: string) => {
    if (key.length !== 1) return false

    if (presetTypeaheadTimerRef.current !== null) {
      window.clearTimeout(presetTypeaheadTimerRef.current)
    }

    const query = `${presetTypeaheadRef.current}${key}`.toLowerCase()
    presetTypeaheadRef.current = query
    presetTypeaheadTimerRef.current = window.setTimeout(() => {
      presetTypeaheadRef.current = ''
      presetTypeaheadTimerRef.current = null
    }, 700)

    const startIndex = (activePresetIndex + 1) % PRESET_NAMES.length
    const orderedNames = [...PRESET_NAMES.slice(startIndex), ...PRESET_NAMES.slice(0, startIndex)]
    const match = orderedNames.find((name) => name.toLowerCase().startsWith(query))
    if (!match) return true

    setActivePresetIndex(PRESET_NAMES.indexOf(match))
    return true
  }

  const onPresetButtonKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      openPresetDropdown()
      return
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault()
      openPresetDropdown(PRESET_NAMES.length - 1)
      return
    }

    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      openPresetDropdown()
      return
    }

    if (e.key === 'Home') {
      e.preventDefault()
      openPresetDropdown(0)
      return
    }

    if (e.key === 'End') {
      e.preventDefault()
      openPresetDropdown(PRESET_NAMES.length - 1)
      return
    }

    if (handlePresetTypeahead(e.key)) {
      e.preventDefault()
      setIsPresetOpen(true)
      focusPresetList()
    }
  }

  const onPresetListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      moveActivePreset(activePresetIndex + 1)
      return
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault()
      moveActivePreset(activePresetIndex - 1)
      return
    }

    if (e.key === 'Home') {
      e.preventDefault()
      setActivePresetIndex(0)
      return
    }

    if (e.key === 'End') {
      e.preventDefault()
      setActivePresetIndex(PRESET_NAMES.length - 1)
      return
    }

    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      choosePreset(PRESET_NAMES[activePresetIndex])
      return
    }

    if (e.key === 'Escape') {
      e.preventDefault()
      closePresetDropdown()
      presetButtonRef.current?.focus()
      return
    }

    if (e.key === 'Tab') {
      closePresetDropdown()
      return
    }

    if (handlePresetTypeahead(e.key)) {
      e.preventDefault()
    }
  }

  const moveHandleWithKeyboard = (handle: HandleTarget, key: string, modifiers: KeyboardModifiers) => {
    if (!isArrowKey(key)) return false

    const currentShape = shapeRef.current
    const insetModifierMode = syncInsetModifierMode(modifiers)
    const insetRadiusMode = insetModifierMode
    const insetSideMode = insetModifierMode
    const insetRadiusUnlocked = modifiers.radiusUnlocked ?? radiusUnlockKeyPressedRef.current
    const polygonPointIndexes = getPolygonSelectionIndexes(handle)
    const result = updateShapeForKeyboard(currentShape, handle, key, {
      canvas: canvasRef.current,
      circleRadiusAngle: circleRadiusAngleRef.current,
      insetRadiusMode,
      insetRadiusUnlocked,
      insetSideMode,
      ellipseScaleProportional: modifiers.shiftKey,
      polygonPointIndexes,
      step: spaceKeyPressedRef.current ? KEYBOARD_FAST_STEP : KEYBOARD_STEP,
    })
    const shapeChanged = !shapesEqual(currentShape, result.shape)
    const angleChanged = typeof result.circleRadiusAngle === 'number' &&
      Math.abs(result.circleRadiusAngle - circleRadiusAngleRef.current) > 0.0001

    if (!shapeChanged && !angleChanged) return false

    if (typeof result.circleRadiusAngle === 'number') {
      circleRadiusAngleRef.current = result.circleRadiusAngle
      setCircleRadiusAngle(result.circleRadiusAngle)
    }
    if (shapeChanged) {
      shapeRef.current = result.shape
      setShape(result.shape)
      commit(result.shape)
      syncPresetForShape(result.shape)
    }
    const nextCircleAngle = result.circleRadiusAngle ?? circleRadiusAngleRef.current
    const guideHandles = isPolygonPointHandle(handle) && polygonPointIndexes.length
      ? polygonPointIndexes.map((index) => ({ kind: 'polygon-point' as const, index }))
      : [handle]
    showSnapGuides(keyboardGuidesForHandles(result.shape, guideHandles, nextCircleAngle))
    return true
  }

  const moveShapeWithKeyboard = (key: ArrowKey) => {
    const currentShape = shapeRef.current
    if (currentShape.kind !== 'shape') return false

    const bounds = shapeCssBounds(currentShape)
    if (!bounds) return false

    const delta = arrowDelta(key, spaceKeyPressedRef.current ? KEYBOARD_FAST_STEP : KEYBOARD_STEP)
    if (!delta) return false

    const fitMode: ShapeFitMode = shapeFitModeRef.current === 'contain' || hasContainerQueryUnit(currentShape.value)
      ? 'contain'
      : 'stretch'
    const containModel = fitMode === 'contain' ? containModelFromShape(currentShape) : null
    const next = containModel
      ? shapeFromContainModel(currentShape, moveContainModel(containModel, delta.x, delta.y))
      : transformShapeCanvasPoints(
          currentShape,
          fitMode,
          currentShapeScaleOptions(),
          (point) => ({ x: point.x + delta.x, y: point.y + delta.y }),
        )
    if (!next || shapesEqual(currentShape, next)) return false

    const nextBounds = shapeCssBounds(next)
    showSnapGuides(nextBounds ? shapeSnapGuidesForBounds(nextBounds) : emptySnapGuides())
    clearPastedShapeSvgCache()
    shapeRef.current = next
    setShape(next)
    commit(next)
    setActivePreset('Shape')
    return true
  }

  const runKeyboardMoveTick = () => {
    const handle = selectedHandleRef.current
    const shapeSelected = isShapeTransformSelectedRef.current
    if ((!handle && !shapeSelected) || isPresetOpenRef.current) {
      stopKeyboardMoveLoop()
      return
    }

    const keys = ARROW_KEYS.filter((key) => pressedArrowKeysRef.current.has(key))
    if (!keys.length) {
      stopKeyboardMoveLoop(false)
      return
    }

    keys.forEach((key) => {
      if (handle) {
        moveHandleWithKeyboard(handle, key, keyboardModifiersRef.current)
      } else if (shapeSelected) {
        moveShapeWithKeyboard(key)
      }
    })
  }

  const startKeyboardMoveLoop = () => {
    if (keyboardMoveDelayTimerRef.current !== null || keyboardMoveTimerRef.current !== null) return
    keyboardMoveDelayTimerRef.current = window.setTimeout(() => {
      keyboardMoveDelayTimerRef.current = null
      runKeyboardMoveTick()
      keyboardMoveTimerRef.current = window.setInterval(runKeyboardMoveTick, KEYBOARD_REPEAT_MS)
    }, KEYBOARD_REPEAT_DELAY_MS)
  }

  const updateKeyboardModifierRefs = (modifiers: KeyboardModifiers) => {
    keyboardModifiersRef.current = {
      altKey: modifiers.altKey,
      shiftKey: modifiers.shiftKey,
      radiusUnlocked: modifiers.radiusUnlocked ?? radiusUnlockKeyPressedRef.current,
    }
    if (isInsetHandle(selectedHandleRef.current)) {
      syncInsetModifierMode(keyboardModifiersRef.current)
    }
  }

  const pressKeyboardMoveKey = (handle: HandleTarget, key: ArrowKey, modifiers: KeyboardModifiers) => {
    updateKeyboardModifierRefs(modifiers)
    selectHandleForKeyboard(handle)
    const wasPressed = pressedArrowKeysRef.current.has(key)
    pressedArrowKeysRef.current.add(key)
    if (!wasPressed) {
      moveHandleWithKeyboard(handle, key, keyboardModifiersRef.current)
    }
    startKeyboardMoveLoop()
  }

  const pressShapeMoveKey = (key: ArrowKey, modifiers: KeyboardModifiers) => {
    updateKeyboardModifierRefs(modifiers)
    setShapeTransformSelection(true)
    const wasPressed = pressedArrowKeysRef.current.has(key)
    pressedArrowKeysRef.current.add(key)
    if (!wasPressed) {
      moveShapeWithKeyboard(key)
    }
    startKeyboardMoveLoop()
  }

  const releaseKeyboardMoveKey = (key: ArrowKey, modifiers: KeyboardModifiers) => {
    updateKeyboardModifierRefs(modifiers)
    pressedArrowKeysRef.current.delete(key)
    if (!pressedArrowKeysRef.current.size) {
      stopKeyboardMoveLoop(false)
    }
  }

  useEffect(() => {
    const updateShapeTransformDrag = (e: PointerEvent) => {
      const drag = shapeTransformDragRef.current
      if (!drag) return false
      if (e.pointerId !== drag.pointerId) return true

      const point = canvasPointFromClient(e.clientX, e.clientY)
      if (!point) return true

      updateKeyboardModifierRefs(e)
      const next = shapeFromTransformDrag(drag, point, keyboardModifiersRef.current)
      if (!next || shapesEqual(shapeRef.current, next)) return true

      shapeRef.current = next
      setShape(next)
      setActivePreset('Shape')
      return true
    }

    const updatePolygonSelectionDrag = (e: PointerEvent) => {
      const selection = polygonSelectionDragRef.current
      if (!selection) return false
      if (e.pointerId !== selection.pointerId) return true

      const point = canvasPointFromClient(e.clientX, e.clientY)
      if (!point) return true

      selection.current = point
      const dx = e.clientX - selection.startClient.x
      const dy = e.clientY - selection.startClient.y
      if (!selection.didMove && Math.hypot(dx, dy) >= SELECTION_DRAG_THRESHOLD_PX) {
        selection.didMove = true
      }

      if (selection.didMove) {
        const rect = rectFromPoints(selection.start, selection.current)
        setSelectionRect(rect)
        applyPolygonSelectionRect(selection)
      }

      return true
    }

    const onMove = (e: PointerEvent) => {
      if (shapeTransformDragRef.current && updateShapeTransformDrag(e)) return
      if (polygonSelectionDragRef.current && updatePolygonSelectionDrag(e)) return

      let target = dragTargetRef.current
      if (!target || !canvasRef.current) return
      if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return
      if (e.pointerType === 'mouse' && e.buttons === 0) {
        finishDrag()
        return
      }
      const rect = canvasRef.current.getBoundingClientRect()
      const rawX = ((e.clientX - rect.left) / rect.width) * 100
      const rawY = ((e.clientY - rect.top) / rect.height) * 100
      const rawPoint = { x: rawX, y: rawY }

      if (target.kind === 'polygon-point' && e.altKey && !target.optionDuplicated && target.before.kind === 'polygon') {
        const beforeShape = target.before
        const originalPoint = beforeShape.points[target.index]
        if (originalPoint) {
          const currentShape = shapeRef.current
          const draggedPoint = currentShape.kind === 'polygon'
            ? currentShape.points[target.index] || originalPoint
            : originalPoint
          const duplicatePoint = pointsNearlyEqual(draggedPoint, originalPoint)
            ? offsetDuplicatePoint(originalPoint)
            : draggedPoint
          const duplicateIndex = target.index + 1
          const duplicateShape: PolygonShape = {
            kind: 'polygon',
            points: [
              ...beforeShape.points.slice(0, duplicateIndex),
              duplicatePoint,
              ...beforeShape.points.slice(duplicateIndex),
            ],
          }
          const duplicateHandle: HandleTarget = { kind: 'polygon-point', index: duplicateIndex }
          insertPolygonPointColor(duplicateIndex, beforeShape.points.length)
          setHandleSelection(duplicateHandle)
          shapeRef.current = duplicateShape
          setShape(duplicateShape)
          target = {
            ...duplicateHandle,
            before: duplicateShape,
            polygonPointIndexes: [duplicateIndex],
            optionDuplicated: true,
            dragOrigin: { pointer: rawPoint, handle: duplicatePoint },
          }
          dragTargetRef.current = target
        }
      }

      const dragPoint = dragPointForTarget(target, rawPoint)
      const snapResult = snapDragPointForTarget(shapeRef.current, target, dragPoint.x, dragPoint.y)
      const snappedPoint = snapResult.point
      const { x, y } = snappedPoint
      if (target.kind === 'circle-radius' && shapeRef.current.kind === 'circle') {
        const dx = x - shapeRef.current.cx
        const dy = y - shapeRef.current.cy
        if (Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1) {
          const nextAngle = Math.atan2(dy, dx)
          circleRadiusAngleRef.current = nextAngle
          setCircleRadiusAngle(nextAngle)
        }
      }
      const insetModifierMode = syncInsetModifierMode(e)
      const insetRadiusMode = insetModifierMode
      const insetSideMode = insetModifierMode
      const insetRadiusUnlocked = radiusUnlockKeyPressedRef.current
      setShape((current) => {
        const dragShape = target.kind === 'polygon-point' &&
          target.before.kind === 'polygon' &&
          current.kind === 'polygon' &&
          target.before.points.length > current.points.length
          ? target.before
          : current
        const activeDragPoint = dragPointForTarget(target, rawPoint)
        const activeSnapResult = dragShape === shapeRef.current
          ? snapResult
          : snapDragPointForTarget(dragShape, target, activeDragPoint.x, activeDragPoint.y)
        showSnapGuides(activeSnapResult.guides)
        const point = activeSnapResult.point
        const next = updateShapeForDrag(dragShape, target, point.x, point.y, { canvas: canvasRef.current, insetRadiusMode, insetRadiusUnlocked, insetSideMode, ellipseScaleProportional: e.shiftKey })
        if (!shapesClose(dragShape, next)) {
          setActivePreset(matchPreset(next) || NONE_PRESET)
        }
        shapeRef.current = next
        return next
      })
    }
    const onUp = (e: PointerEvent) => {
      const shapeTransform = shapeTransformDragRef.current
      if (shapeTransform) {
        if (e.pointerId !== shapeTransform.pointerId) return
        updateShapeTransformDrag(e)
        finishShapeTransformDrag(true)
        return
      }
      const selection = polygonSelectionDragRef.current
      if (selection) {
        if (e.pointerId !== selection.pointerId) return
        updatePolygonSelectionDrag(e)
        finishPolygonSelectionDrag(true)
        return
      }
      if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return
      finishDrag(true, e)
    }
    const onCancel = (e: PointerEvent) => {
      const shapeTransform = shapeTransformDragRef.current
      if (shapeTransform) {
        if (e.pointerId !== shapeTransform.pointerId) return
        finishShapeTransformDrag(false)
        return
      }
      const selection = polygonSelectionDragRef.current
      if (selection) {
        if (e.pointerId !== selection.pointerId) return
        finishPolygonSelectionDrag(false)
        return
      }
      if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return
      finishDrag(false, e)
    }
    const onBlur = () => {
      if (shapeTransformDragRef.current) {
        finishShapeTransformDrag(false)
        return
      }
      if (polygonSelectionDragRef.current) {
        finishPolygonSelectionDrag(false)
        return
      }
      finishDrag(false)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  useEffect(() => {
    setShortcutHelpPortalTarget(document.getElementById('clip-path_header-shortcuts'))
  }, [])

  useEffect(() => {
    if (!isPresetOpen) return

    const onPointerDown = (event: MouseEvent) => {
      // eslint-disable-next-line local/no-unvalidated-assertion
      if (presetDropdownRef.current?.contains(event.target as Node)) return
      closePresetDropdown()
    }

    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [isPresetOpen])

  useEffect(() => {
    if (!isClipPathLabelMenuOpen) return

    const onPointerDown = (event: MouseEvent) => {
      // eslint-disable-next-line local/no-unvalidated-assertion
      if (clipPathLabelRef.current?.contains(event.target as Node)) return
      setIsClipPathLabelMenuOpen(false)
    }

    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [isClipPathLabelMenuOpen])

  useEffect(() => {
    if (!isShortcutHelpOpen) return

    const onPointerDown = (event: MouseEvent) => {
      // eslint-disable-next-line local/no-unvalidated-assertion
      if (shortcutHelpRef.current?.contains(event.target as Node)) return
      setIsShortcutHelpOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsShortcutHelpOpen(false)
    }

    document.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown) // widget-local: Escape closes the shortcut help.
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [isShortcutHelpOpen])

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if ((!selectedHandleRef.current && !isShapeTransformSelectedRef.current) || dragTargetRef.current || shapeTransformDragRef.current) return
      const target = event.target
      if (target instanceof Element && target.closest('.clip-path_handle')) return
      if (target instanceof Element && target.closest('.clip-path_shape-move')) return
      if (target instanceof Element && target.closest('.clip-path_shape-resize')) return
      if (target instanceof Element && target.closest('.code-editor')) return
      if (isShapeTransformSelectedRef.current) setShapeTransformSelection(false)
      selectHandle(null)
    }

    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [])

  useLayoutEffect(() => {
    const updateBounds = () => {
      const canvas = canvasRef.current
      const wrap = canvasWrapRef.current
      if (!canvas || !wrap) return

      const canvasRect = canvas.getBoundingClientRect()
      if (canvasRect.width <= 0 || canvasRect.height <= 0) return
      const nextSize = { width: canvasRect.width, height: canvasRect.height }
      setCanvasSize((current) => (
        current &&
        Math.abs(current.width - nextSize.width) < 0.1 &&
        Math.abs(current.height - nextSize.height) < 0.1
          ? current
          : nextSize
      ))

      const wrapRect = wrap.getBoundingClientRect()
      const handleRadius = HANDLE_SIZE_PX / 2
      const nextBounds = {
        minX: ((wrapRect.left - canvasRect.left + handleRadius) / canvasRect.width) * 100,
        maxX: ((wrapRect.right - canvasRect.left - handleRadius) / canvasRect.width) * 100,
        minY: ((wrapRect.top - canvasRect.top + handleRadius) / canvasRect.height) * 100,
        maxY: ((wrapRect.bottom - canvasRect.top - handleRadius) / canvasRect.height) * 100,
      }

      setHandleBounds((current) => (boundsClose(current, nextBounds) ? current : nextBounds))
    }

    updateBounds()

    let observer: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateBounds)
      if (canvasRef.current) observer.observe(canvasRef.current)
      if (canvasWrapRef.current) observer.observe(canvasWrapRef.current)
    }

    window.addEventListener('resize', updateBounds)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', updateBounds)
    }
  }, [])

  useLayoutEffect(() => {
    if (!isPresetOpen) return

    const list = presetListRef.current
    const selectedOption = list?.querySelector<HTMLElement>('[aria-selected="true"]')
    selectedOption?.scrollIntoView({ block: 'nearest' })
  }, [activePreset, isPresetOpen])

  useEffect(() => {
    if (codeChangedShapeRef.current) {
      codeChangedShapeRef.current = false
      return
    }

    setCodeValue(formatCodeValue(shape))
  }, [css, shape])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isInTextField(e.target)) return
      const mod = e.metaKey || e.ctrlKey
      const key = e.key.toLowerCase()

      if (!mod && (key === 'backspace' || key === 'delete')) {
        if (getActivePolygonSelection().length) {
          e.preventDefault()
          deleteSelectedPolygonPoints()
        }
        return
      }

      if (!mod) return

      if (key === 'd' && !e.shiftKey) {
        if (duplicateSelectedPolygonPoint()) e.preventDefault()
        return
      }

      if (key === 'z' && !e.shiftKey) {
        e.preventDefault()
        undo()
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault()
        redo()
      }
    }
    // widget-local: the clip-path editor's own point editing — undo, redo,
    // duplicate and delete of polygon points. It shadows the app's commands on the
    // same keys while the editor is open, which makes it a widget binding on a
    // command's accelerator rather than a command of its own.
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const text = event.clipboardData?.getData('text/plain') || ''
      const html = event.clipboardData?.getData('text/html') || ''
      const next = parseSvgClipPathPolygon(text) || parseSvgClipPathPolygon(html)
      if (!next) {
        const fitMode = shapeFitModeRef.current
        const nextShape = parseClipboardSvgShape(text, html, fitMode)
        if (!nextShape) return

        event.preventDefault()
        event.stopPropagation()
        applyPastedSvgClipPath(nextShape.shape, { shapeSvgCache: nextShape.cache, shapeFitMode: fitMode })
        return
      }

      event.preventDefault()
      event.stopPropagation()
      clearPastedShapeSvgCache()
      applyPastedSvgClipPath(next)
    }

    window.addEventListener('paste', onPaste, true)
    return () => window.removeEventListener('paste', onPaste, true)
  }, [])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (handledKeyboardEventsRef.current.has(e)) return
      if (e.metaKey || e.ctrlKey || isPresetOpenRef.current) return

      const target = e.target
      const handle = selectedHandleRef.current
      const shapeSelected = isShapeTransformSelectedRef.current
      const shouldIgnore = isInTextField(target) && !dragTargetRef.current
      const isHandleTarget = target instanceof Element && Boolean(target.closest('.clip-path_handle'))

      if (isRadiusUnlockKey(e.key, e.code)) {
        if (!shouldIgnore) {
          radiusUnlockKeyPressedRef.current = true
          updateKeyboardModifierRefs({ altKey: e.altKey, shiftKey: e.shiftKey, radiusUnlocked: true })
        }
        return
      }

      if ((!handle && !shapeSelected) || shouldIgnore) return

      if (isHandleTarget && (isSpaceKey(e.key, e.code) || isArrowKey(e.key))) return

      updateKeyboardModifierRefs(e)

      if (isSpaceKey(e.key, e.code)) {
        e.preventDefault()
        spaceKeyPressedRef.current = true
        return
      }

      if (!isArrowKey(e.key)) return

      e.preventDefault()
      if (handle) {
        pressKeyboardMoveKey(handle, e.key, e)
      } else {
        pressShapeMoveKey(e.key, e)
      }
    }

    const onKeyUp = (e: KeyboardEvent) => {
      if (handledKeyboardEventsRef.current.has(e)) return
      // eslint-disable-next-line local/no-unvalidated-assertion
      const target = e.target as HTMLElement | null
      const isHandleTarget = target instanceof Element && Boolean(target.closest('.clip-path_handle'))

      if (isRadiusUnlockKey(e.key, e.code)) {
        radiusUnlockKeyPressedRef.current = false
        updateKeyboardModifierRefs({ altKey: e.altKey, shiftKey: e.shiftKey, radiusUnlocked: false })
        return
      }

      if (isHandleTarget && (isSpaceKey(e.key, e.code) || isArrowKey(e.key))) return

      if (isSpaceKey(e.key, e.code)) {
        spaceKeyPressedRef.current = false
        if (selectedHandleRef.current || isShapeTransformSelectedRef.current) e.preventDefault()
        return
      }

      updateKeyboardModifierRefs(e)
      if (!isArrowKey(e.key)) return

      releaseKeyboardMoveKey(e.key, e)
    }

    const onBlur = () => {
      spaceKeyPressedRef.current = false
      radiusUnlockKeyPressedRef.current = false
      keyboardModifiersRef.current = { altKey: false, shiftKey: false, radiusUnlocked: false }
      stopKeyboardMoveLoop()
      setActiveInsetModifierMode('single')
    }

    // widget-local: keyboard nudging of the selected clip-path handle — arrows to
    // move, Space to drag, Option and Shift to modify. The keyup below is the
    // other half of the same binding.
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  // A shape opened from the panel needs its point colours and shape() fit mode.
  useEffect(() => {
    syncPolygonPointColorsForShape(initialShape, [])
    syncShapeFitModeForLoadedShape(initialShape)
  }, [])

  useEffect(() => {
    writerRef.current?.request(css)
  }, [css])

  useEffect(() => {
    return () => {
      writerRef.current?.dispose()
      if (presetTypeaheadTimerRef.current !== null) {
        window.clearTimeout(presetTypeaheadTimerRef.current)
        presetTypeaheadTimerRef.current = null
      }
      if (codeTransitionTimerRef.current !== null) {
        window.clearTimeout(codeTransitionTimerRef.current)
        codeTransitionTimerRef.current = null
      }
      stopKeyboardMoveLoop()
    }
  }, [])

  const selectedPresetShape = PRESETS[activePreset] || shape
  const activePresetOptionName = PRESET_NAMES[activePresetIndex] || PRESET_NAMES[0]
  const activePresetOptionId = presetOptionId(activePresetOptionName)
  const handleDisplayColorClass = (handle: HandleTarget) => {
    const codeColorClass = codeHandleColorClasses.get(handleKey(handle))
    if (codeColorClass) return codeColorClass
    if (handle.kind === 'polygon-point') return polygonPointColorClass(handle.index, polygonPointColors)
    if (handle.kind === 'inset-radius' && shape.kind === 'inset' && !hasRoundedCorners(shape.radii)) {
      return HANDLE_COLOR_CLASSES[4]
    }
    return handleColorClass(handle)
  }
  const handleClassName = (handle: HandleTarget, extra?: string) => [
    'clip-path_handle',
    handleDisplayColorClass(handle),
    extra,
    handlesMatch(selectedHandle, handle) || selectedCodeHandles.some((selected) => handlesMatch(selected, handle)) ? 'is-selected' : '',
    isInsetHandleAffected(selectedHandle, handle, activeInsetModifierMode) ? 'is-affected' : '',
  ].filter(Boolean).join(' ')
  const isHandleSelected = (handle: HandleTarget) => (
    handlesMatch(selectedHandle, handle) ||
    selectedCodeHandles.some((selected) => handlesMatch(selected, handle))
  )

  const onAddPoint = (e: React.MouseEvent) => {
    if (!canvasRef.current || shape.kind !== 'polygon') return
    const rect = canvasRef.current.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * 100
    const y = ((e.clientY - rect.top) / rect.height) * 100
    insertPolygonPointColor(shape.points.length, shape.points.length)
    setShape((current) => {
      if (current.kind !== 'polygon') return current
      const next: ClipShape = { kind: 'polygon', points: [...current.points, { x, y }] }
      shapeRef.current = next
      commit(next)
      return next
    })
    setActivePreset('Polygon')
  }

  const onRemovePoint = (index: number) => {
    if (shape.kind !== 'polygon' || shape.points.length <= 3) return
    const indexesToDelete = new Set([index])
    const previousOldIndex = previousSurvivingPolygonIndex(shape.points.length, indexesToDelete, index)
    const previousNewIndex = previousOldIndex === null
      ? null
      : remapPolygonIndexAfterDelete(previousOldIndex, indexesToDelete)
    const nextSelectedHandle: HandleTarget | null = previousNewIndex === null
      ? null
      : { kind: 'polygon-point', index: previousNewIndex }
    const next: ClipShape = {
      kind: 'polygon',
      points: shape.points.filter((_, i) => i !== index),
    }
    const nextColors = normalizePolygonPointColors(shape.points.length, polygonPointColorsRef.current)
      .filter((_, i) => i !== index)

    setHandleSelection(nextSelectedHandle)
    syncPolygonPointColors(nextColors)
    shapeRef.current = next
    setShape(next)
    commit(next)
    setActivePreset('Polygon')
    if (nextSelectedHandle) focusSelectedHandle()
  }

  const beginPolygonSelectionDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (dragTargetRef.current || polygonSelectionDragRef.current) return
    if (shapeRef.current.kind !== 'polygon') return
    if (e.target instanceof Element && e.target.closest('.clip-path_handle')) return

    const start = canvasPointFromClient(e.clientX, e.clientY)
    if (!start) return

    closePresetDropdown()
    stopCodeTransition()
    stopKeyboardMoveLoop()
    const baseHandles = e.shiftKey
      ? selectedHandlesRef.current.filter(isPolygonPointHandle)
      : []

    polygonSelectionDragRef.current = {
      pointerId: e.pointerId,
      start,
      current: start,
      startClient: { x: e.clientX, y: e.clientY },
      didMove: false,
      additive: e.shiftKey,
      baseHandles,
    }
    setSelectionRect(null)
    activePointerIdRef.current = e.pointerId
    activePointerCaptureRef.current = e.currentTarget

    try {
      e.currentTarget.setPointerCapture(e.pointerId)
      e.currentTarget.addEventListener('lostpointercapture', () => finishPolygonSelectionDrag(false), { once: true })
    } catch {
      /* setPointerCapture can fail if the host has already cancelled the pointer */
    }
  }

  const beginShapeTransformDrag = (
    mode: ShapeTransformDrag['mode'],
    corner?: CornerName,
  ) => (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (dragTargetRef.current || polygonSelectionDragRef.current || shapeTransformDragRef.current) return

    const currentShape = shapeRef.current
    if (currentShape.kind !== 'shape') return
    if (shapeFitModeRef.current === 'stretch' && !hasContainerQueryUnit(currentShape.value)) return

    const start = canvasPointFromClient(e.clientX, e.clientY)
    const bounds = shapeCssBounds(currentShape)
    if (!start || !bounds) return

    e.preventDefault()
    e.stopPropagation()
    closePresetDropdown()
    clearPastedShapeSvgCache()
    selectHandle(null)
    stopCodeTransition()
    stopKeyboardMoveLoop()
    setShapeTransformSelection(true)

    const fitMode: ShapeFitMode = shapeFitModeRef.current === 'contain' || hasContainerQueryUnit(currentShape.value)
      ? 'contain'
      : 'stretch'
    shapeTransformDragRef.current = {
      pointerId: e.pointerId,
      mode,
      corner,
      start,
      before: currentShape,
      bounds,
      fitMode,
      scaleOptions: currentShapeScaleOptions(),
    }
    activePointerIdRef.current = e.pointerId
    activePointerCaptureRef.current = e.currentTarget

    try {
      e.currentTarget.setPointerCapture(e.pointerId)
      e.currentTarget.addEventListener('lostpointercapture', () => finishShapeTransformDrag(false), { once: true })
    } catch {
      /* setPointerCapture can fail if the host has already cancelled the pointer */
    }
  }

  const beginDrag = (target: DragTarget) => (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const pointerStart = canvasPointFromClient(e.clientX, e.clientY)
    if (!pointerStart) return

    e.preventDefault()
    e.currentTarget.focus({ preventScroll: true })
    let handle = handleFromDragTarget(target)
    let dragStartTarget = target
    let nextSelection: HandleTarget[]

    if (target.kind === 'polygon-point' && e.altKey) {
      const duplicate = duplicatePolygonPoint(target.index, { commitChange: false, selectDuplicate: false })
      if (duplicate) {
        handle = duplicate.handle
        dragStartTarget = { ...duplicate.handle, before: duplicate.shape, optionDuplicated: true }
        setHandleSelection(duplicate.handle)
        nextSelection = [duplicate.handle]
      } else {
        nextSelection = selectHandleFromPointer(handle, e.shiftKey)
      }
    } else {
      nextSelection = selectHandleFromPointer(handle, e.shiftKey)
    }

    const selectedPolygonIndexes = isPolygonPointHandle(handle)
      ? nextSelection.filter(isPolygonPointHandle).map((selected) => selected.index)
      : undefined
    const nextTarget = selectedPolygonIndexes?.length
      ? { ...dragStartTarget, polygonPointIndexes: selectedPolygonIndexes }
      : dragStartTarget

    if (nextTarget.kind === 'polygon-point') {
      const projectionIndexes = nextTarget.polygonPointIndexes || [nextTarget.index]
      projectionIndexes.forEach((index) => {
        polygonDisplayProjectionsRef.current.delete(index)
      })
    }
    syncInsetModifierMode(e)
    stopCodeTransition()
    dragTargetRef.current = targetWithDragOrigin(nextTarget, pointerStart)
    activePointerIdRef.current = e.pointerId
    activePointerCaptureRef.current = e.currentTarget
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
      e.currentTarget.addEventListener('lostpointercapture', () => finishDrag(false), { once: true })
    } catch {
      /* setPointerCapture can fail if the host has already cancelled the pointer */
    }
  }

  const onHandleKeyDown = (handle: HandleTarget) => (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (isSpaceKey(e.key, e.code)) {
      handledKeyboardEventsRef.current.add(e.nativeEvent)
      stopKeyboardEvent(e)
      selectHandleForKeyboard(handle)
      spaceKeyPressedRef.current = true
      return
    }

    if (!isArrowKey(e.key) || e.metaKey || e.ctrlKey) return
    handledKeyboardEventsRef.current.add(e.nativeEvent)
    stopKeyboardEvent(e)
    pressKeyboardMoveKey(handle, e.key, e)
  }

  const onHandleKeyUp = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (isSpaceKey(e.key, e.code)) {
      handledKeyboardEventsRef.current.add(e.nativeEvent)
      stopKeyboardEvent(e)
      spaceKeyPressedRef.current = false
      return
    }

    updateKeyboardModifierRefs(e)
    if (!isArrowKey(e.key)) return

    handledKeyboardEventsRef.current.add(e.nativeEvent)
    stopKeyboardEvent(e)
    releaseKeyboardMoveKey(e.key, e)
  }

  const insetWidth = shape.kind === 'inset' ? 100 - shape.left - shape.right : 0
  const insetHeight = shape.kind === 'inset' ? 100 - shape.top - shape.bottom : 0
  const insetCenterX = shape.kind === 'inset' ? shape.left + insetWidth / 2 : 0
  const insetCenterY = shape.kind === 'inset' ? shape.top + insetHeight / 2 : 0
  const insetRadii = shape.kind === 'inset' ? shape.radii : makeInsetRadii(0)
  const insetRadiusHandlePosition = (corner: CornerName) => {
    const radius = insetRadii[corner]
    if (shape.kind !== 'inset') return { x: 0, y: 0 }
    const canvasRadius = insetRadiusToCanvas(shape, radius)
    if (corner === 'topLeft') return { x: shape.left + canvasRadius.x, y: shape.top + canvasRadius.y }
    if (corner === 'topRight') return { x: 100 - shape.right - canvasRadius.x, y: shape.top + canvasRadius.y }
    if (corner === 'bottomRight') return { x: 100 - shape.right - canvasRadius.x, y: 100 - shape.bottom - canvasRadius.y }
    return { x: shape.left + canvasRadius.x, y: 100 - shape.bottom - canvasRadius.y }
  }
  const circleRadiusHandleX = shape.kind === 'circle'
    ? shape.cx + Math.cos(circleRadiusAngle) * shape.radius
    : 0
  const circleRadiusHandleY = shape.kind === 'circle'
    ? shape.cy + Math.sin(circleRadiusAngle) * shape.radius
    : 0
  const handlePositionStyle = (x: number, y: number) => {
    const nextX = handleBounds && handleBounds.minX <= handleBounds.maxX
      ? clampValue(x, handleBounds.minX, handleBounds.maxX)
      : x
    const nextY = handleBounds && handleBounds.minY <= handleBounds.maxY
      ? clampValue(y, handleBounds.minY, handleBounds.maxY)
      : y
    return { left: `${nextX}%`, top: `${nextY}%` }
  }
  const handleCssPositionStyle = (x: string, y: string) => {
    const previewX = canvasSize ? previewCssCoordinateToken(x, 'x', canvasSize) : addPreviewVariableFallbacks(x)
    const previewY = canvasSize ? previewCssCoordinateToken(y, 'y', canvasSize) : addPreviewVariableFallbacks(y)
    const left = handleBounds && handleBounds.minX <= handleBounds.maxX
      ? `clamp(${handleBounds.minX}%, ${previewX}, ${handleBounds.maxX}%)`
      : previewX
    const top = handleBounds && handleBounds.minY <= handleBounds.maxY
      ? `clamp(${handleBounds.minY}%, ${previewY}, ${handleBounds.maxY}%)`
      : previewY
    return { left, top }
  }
  const activeShapeBounds = shape.kind === 'shape' ? shapeCssBounds(shape) : null
  const shapeBoundsStyle = activeShapeBounds ? {
    left: `${activeShapeBounds.left}%`,
    top: `${activeShapeBounds.top}%`,
    width: `${activeShapeBounds.width}%`,
    height: `${activeShapeBounds.height}%`,
  } : undefined

  const clipPathLabelClassName = [
    'clip-path_control-label',
    clipPathStyleOrigin === 'current' ? 'is-current' : '',
  ].filter(Boolean).join(' ')
  const presetControl = (
    <div
      className={[
        'clip-path_control-row',
        isPresetOpen ? 'is-dropdown-open' : '',
        isClipPathLabelMenuOpen && clipPathStyleOrigin !== 'none' ? 'is-label-menu-open' : '',
        isShortcutHelpOpen ? 'is-shortcuts-open' : '',
      ].filter(Boolean).join(' ')}
    >
      <div className="clip-path_control-label-wrap" ref={clipPathLabelRef}>
        {clipPathStyleOrigin !== 'none' ? (
          <button
            id="clip-path_preset-label"
            type="button"
            className={`${clipPathLabelClassName} clip-path_control-label-button`}
            aria-haspopup="menu"
            aria-expanded={isClipPathLabelMenuOpen}
            onClick={onClipPathLabelClick}
          >
            Clip Path
          </button>
        ) : (
          <span className={clipPathLabelClassName} id="clip-path_preset-label">Clip Path</span>
        )}
        {isClipPathLabelMenuOpen && clipPathStyleOrigin === 'current' ? (
          <div className="clip-path_label-menu" role="menu">
            <button
              type="button"
              className="clip-path_label-menu-item"
              role="menuitem"
              onClick={() => resetCurrentBreakpointClipPath()}
            >
              <RefreshIcon className="clip-path_label-menu-icon" />
              <span>Reset</span>
              <span className="clip-path_label-menu-shortcut">Option + click</span>
            </button>
          </div>
        ) : null}
      </div>
      <div className="clip-path_control-field">
        <div className="clip-path_preset" ref={presetDropdownRef}>
          <button
            id="clip-path_preset-button"
            ref={presetButtonRef}
            type="button"
            className="clip-path_preset-button"
            aria-haspopup="listbox"
            aria-expanded={isPresetOpen}
            aria-controls="clip-path_preset-listbox"
            aria-labelledby="clip-path_preset-label clip-path_preset-button"
            onClick={() => {
              if (isPresetOpen) {
                closePresetDropdown()
              } else {
                setIsShortcutHelpOpen(false)
                openPresetDropdown()
              }
            }}
            onKeyDown={onPresetButtonKeyDown}
          >
            <span className="clip-path_preset-value">
              <PresetIcon shape={selectedPresetShape} />
              <span className="clip-path_preset-name">{activePreset}</span>
            </span>
            <ChevronDownIcon className="clip-path_preset-chevron" />
          </button>

          {isPresetOpen ? (
            <div
              id="clip-path_preset-listbox"
              ref={presetListRef}
              className="clip-path_preset-list"
              role="listbox"
              tabIndex={-1}
              aria-labelledby="clip-path_preset-label"
              aria-activedescendant={activePresetOptionId}
              onKeyDown={onPresetListKeyDown}
            >
              {PRESET_NAMES.map((name, index) => {
                const optionShape = PRESETS[name]
                const isSelected = activePreset === name

                return (
                  <div
                    key={name}
                    id={presetOptionId(name)}
                    className={[
                      'clip-path_preset-option',
                      index === activePresetIndex ? 'is-active' : '',
                      isSelected ? 'is-selected' : '',
                    ].filter(Boolean).join(' ')}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActivePresetIndex(index)}
                    onClick={() => choosePreset(name)}
                  >
                    <PresetIcon shape={optionShape} />
                    <span className="clip-path_preset-name">{name}</span>
                  </div>
                )
              })}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
  const shapeFitControl = activePreset === 'Shape' ? (
    <div className="clip-path_control-row clip-path_control-row--with-help">
      <label className="clip-path_control-label" id="clip-path_shape-fit-label">Fit</label>
      <div className="clip-path_control-field">
        <SegmentedControl<ShapeFitMode>
          ariaLabel="Fit"
          value={shapeFitMode}
          onChange={setShapeFitModeFromControl}
          options={[
            { value: 'contain', label: 'Scale' },
            { value: 'stretch', label: 'Stretch' },
          ]}
        />
      </div>
      {shapeFitMode === 'contain' ? (
        <p className="clip-path_control-help">
          <HelpCircleIcon className="clip-path_control-help-icon" />
          <span>Apply container-type: size; to the parent</span>
        </p>
      ) : null}
    </div>
  ) : null
  const renderShapeVariableLabel = (id: string, text: string, tip: string) => (
    <div className="clip-path_label-with-help">
      <label className="clip-path_control-label" id={id}>{text}</label>
      <span className="clip-path_label-help">
        <button type="button" className="clip-path_label-help-button" aria-label={tip}>
          <HelpCircleIcon className="clip-path_label-help-icon" />
        </button>
        <span className="clip-path_label-help-tip" aria-hidden="true">{tip}</span>
      </span>
    </div>
  )
  const renderShapeVariableInput = (
    id: string,
    labelId: string,
    value: string,
    placeholder: string,
    apply: (name: string) => void,
  ) => (
    <div className="clip-path_control-field clip-path_variable-field">
      <input
        id={id}
        className="u-input clip-path_variable-input"
        value={value}
        onChange={(event) => apply(event.target.value)}
        onBlur={(event) => {
          const formatted = formatShapeVariableName(event.target.value)
          if (event.target.value !== formatted) apply(formatted)
        }}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        aria-labelledby={labelId}
      />
    </div>
  )
  const shapeScaleVariableControl = activePreset === 'Shape' && shapeFitMode === 'contain' ? (
    <>
      <div className="clip-path_control-row">
        {renderShapeVariableLabel(
          'clip-path_shape-variable-label',
          'Size',
          'This optional variable allows us to animate shape size or change size based on screen size',
        )}
        {renderShapeVariableInput(
          'clip-path_shape-variable-input',
          'clip-path_shape-variable-label',
          shapeScaleVariableName,
          SHAPE_SCALE_VARIABLE_PLACEHOLDER,
          (name) => setShapeScaleOptionsFromControl(currentShapeScaleOptions({ variableName: name })),
        )}
      </div>
      <div className="clip-path_control-row">
        {renderShapeVariableLabel(
          'clip-path_shape-offset-left-label',
          'Offset X',
          'Optional variable to animate or shift the shape horizontally (0 = left, 1 = right).',
        )}
        {renderShapeVariableInput(
          'clip-path_shape-offset-left-input',
          'clip-path_shape-offset-left-label',
          shapeOffsetLeftVariableName,
          SHAPE_OFFSET_LEFT_VARIABLE_PLACEHOLDER,
          (name) => setShapeScaleOptionsFromControl(currentShapeScaleOptions({ offsetLeftVariableName: name })),
        )}
      </div>
      <div className="clip-path_control-row">
        {renderShapeVariableLabel(
          'clip-path_shape-offset-top-label',
          'Offset Y',
          'Optional variable to animate or shift the shape vertically (0 = top, 1 = bottom).',
        )}
        {renderShapeVariableInput(
          'clip-path_shape-offset-top-input',
          'clip-path_shape-offset-top-label',
          shapeOffsetTopVariableName,
          SHAPE_OFFSET_TOP_VARIABLE_PLACEHOLDER,
          (name) => setShapeScaleOptionsFromControl(currentShapeScaleOptions({ offsetTopVariableName: name })),
        )}
      </div>
    </>
  ) : null

  const shortcutHelpControl = (
    <div className="clip-path_shortcuts" ref={shortcutHelpRef}>
      <button
        type="button"
        className="clip-path_shortcuts-button"
        aria-label="Show Clip Path shortcuts"
        aria-haspopup="dialog"
        aria-expanded={isShortcutHelpOpen}
        aria-controls="clip-path_shortcuts-popover"
        onClick={() => {
          closePresetDropdown()
          setIsShortcutHelpOpen((isOpen) => !isOpen)
        }}
      >
        <QuestionIcon className="clip-path_shortcuts-icon" />
      </button>
      {isShortcutHelpOpen ? (
        <div
          id="clip-path_shortcuts-popover"
          className="clip-path_shortcuts-popover"
          role="dialog"
          aria-label="Clip Path shortcuts"
        >
          <div className="clip-path_shortcuts-header">
            <span className="clip-path_shortcuts-title">Shortcuts</span>
            <span className="clip-path_shortcuts-preset">
              <PresetIcon shape={selectedPresetShape} />
              <span className="clip-path_shortcuts-preset-name">{activePreset}</span>
            </span>
          </div>
          <div className="clip-path_shortcuts-body">
            {shortcutHelpGroups.map((group) => (
              <section className="clip-path_shortcuts-group" key={group.title}>
                <h3>{group.title}</h3>
                <dl>
                  {group.items.map((item) => (
                    <div key={`${group.title}-${item.keys}`}>
                      <dt>
                        {item.keys.split(' + ').map((key, index) => (
                          <kbd className="clip-path_shortcuts-key" key={index}>{key}</kbd>
                        ))}
                      </dt>
                      <dd>{item.description}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )

  return (
    <div className="clip-path_component">
      {shortcutHelpPortalTarget ? createPortal(shortcutHelpControl, shortcutHelpPortalTarget) : null}
      {presetControl}

      <div
        className="clip-path_canvas-wrap"
        ref={canvasWrapRef}
        onPointerDown={beginPolygonSelectionDrag}
      >
        <div
          className={['clip-path_canvas', isCodeTransitioning ? 'is-code-transitioning' : ''].filter(Boolean).join(' ')}
          ref={canvasRef}
          onDoubleClick={shape.kind === 'polygon' ? onAddPoint : undefined}
        >
          <div
            className={['clip-path_preview', isCodeTransitioning ? 'is-code-transitioning' : ''].filter(Boolean).join(' ')}
            style={{ clipPath: previewCss, WebkitClipPath: previewCss }}
          />
          {snapGuides ? (
            <>
              {snapGuides.x.map((x) => (
                <div
                  key={`x-${x}`}
                  className="clip-path_snap-guide is-x"
                  style={{ left: `${x}%` }}
                />
              ))}
              {snapGuides.y.map((y) => (
                <div
                  key={`y-${y}`}
                  className="clip-path_snap-guide is-y"
                  style={{ top: `${y}%` }}
                />
              ))}
            </>
          ) : null}
          {selectionRect ? (
            <div
              className="clip-path_selection-box"
              style={{
                left: `${selectionRect.left}%`,
                top: `${selectionRect.top}%`,
                width: `${selectionRect.width}%`,
                height: `${selectionRect.height}%`,
              }}
            />
          ) : null}
          {shape.kind === 'shape' && activeShapeBounds && shapeFitMode === 'contain' ? (
            <>
              <div
                className={[
                  'clip-path_shape-bounds',
                  isShapeTransformSelected ? 'is-selected' : '',
                ].filter(Boolean).join(' ')}
                style={shapeBoundsStyle}
                aria-hidden="true"
              />
              <div
                className="clip-path_shape-move"
                style={shapeBoundsStyle}
                onPointerDown={beginShapeTransformDrag('move')}
                aria-label="Move shape"
                role="button"
                tabIndex={-1}
              />
              {CORNERS.map((corner) => {
                const point = shapeResizeCornerPoint(activeShapeBounds, corner)
                return (
                  <button
                    key={corner}
                    type="button"
                    className={[
                      'clip-path_shape-resize',
                      `is-${corner}`,
                      isShapeTransformSelected ? 'is-selected' : '',
                    ].filter(Boolean).join(' ')}
                    style={handlePositionStyle(point.x, point.y)}
                    onPointerDown={beginShapeTransformDrag('resize', corner)}
                    aria-label={`Resize shape from ${cornerLabel(corner)} corner`}
                  />
                )
              })}
            </>
          ) : null}
          {shape.kind === 'raw' && shape.editable?.kind === 'polygon' ? (
            shape.editable.points.map((point, index) => {
              const handle: HandleTarget = { kind: 'polygon-point', index }
              return (
                <button
                  key={index}
                  className={handleClassName(handle)}
                  style={handleCssPositionStyle(formatCssCoordinateValueForPreview(point.x), formatCssCoordinateValueForPreview(point.y))}
                  onPointerDown={beginDrag({ ...handle, before: shape })}
                  onKeyDown={onHandleKeyDown(handle)}
                  onKeyUp={onHandleKeyUp}
                  aria-pressed={isHandleSelected(handle)}
                  aria-label={`Point ${index + 1}. Drag or use arrow keys to move.`}
                />
              )
            })
          ) : null}
          {shape.kind === 'raw' && shape.editable?.kind === 'circle' ? (
            <>
              {(() => {
                const center: HandleTarget = { kind: 'circle-center' }
                const radius: HandleTarget = { kind: 'circle-radius' }
                const centerPoint = rawEditableHandleCssPoint(shape.editable!, center)
                const radiusPoint = rawEditableHandleCssPoint(shape.editable!, radius)
                return (
                  <>
                    {centerPoint ? (
                      <button
                        className={handleClassName(center, 'is-center')}
                        style={handleCssPositionStyle(centerPoint.x, centerPoint.y)}
                        onPointerDown={beginDrag({ ...center, before: shape })}
                        onKeyDown={onHandleKeyDown(center)}
                        onKeyUp={onHandleKeyUp}
                        aria-pressed={isHandleSelected(center)}
                        aria-label="Circle center. Drag or use arrow keys to move."
                      />
                    ) : null}
                    {radiusPoint ? (
                      <button
                        className={handleClassName(radius)}
                        style={handleCssPositionStyle(radiusPoint.x, radiusPoint.y)}
                        onPointerDown={beginDrag({ ...radius, before: shape })}
                        onKeyDown={onHandleKeyDown(radius)}
                        onKeyUp={onHandleKeyUp}
                        aria-pressed={isHandleSelected(radius)}
                        aria-label="Circle radius. Drag or use arrow keys to resize."
                      />
                    ) : null}
                  </>
                )
              })()}
            </>
          ) : null}
          {shape.kind === 'raw' && shape.editable?.kind === 'ellipse' ? (
            <>
              {(() => {
                const handles: HandleTarget[] = [
                  { kind: 'ellipse-center' },
                  { kind: 'ellipse-rx' },
                  { kind: 'ellipse-ry' },
                ]
                return handles.map((handle) => {
                  const point = rawEditableHandleCssPoint(shape.editable!, handle)
                  if (!point) return null
                  return (
                    <button
                      key={handle.kind}
                      className={handleClassName(handle, handle.kind === 'ellipse-center' ? 'is-center' : undefined)}
                      style={handleCssPositionStyle(point.x, point.y)}
                      onPointerDown={beginDrag({ ...handle, before: shape })}
                      onKeyDown={onHandleKeyDown(handle)}
                      onKeyUp={onHandleKeyUp}
                      aria-pressed={isHandleSelected(handle)}
                      aria-label={`${handle.kind === 'ellipse-center' ? 'Ellipse center' : handle.kind === 'ellipse-rx' ? 'Ellipse horizontal radius' : 'Ellipse vertical radius'}. Drag or use arrow keys to adjust.`}
                    />
                  )
                })
              })()}
            </>
          ) : null}
          {shape.kind === 'raw' && shape.editable?.kind === 'inset' ? (
            <>
              {/* eslint-disable-next-line local/no-unvalidated-assertion */}
              {([
                { kind: 'inset-top' },
                { kind: 'inset-right' },
                { kind: 'inset-bottom' },
                { kind: 'inset-left' },
              ] as HandleTarget[]).map((handle) => {
                const point = rawEditableHandleCssPoint(shape.editable!, handle)
                if (!point) return null
                return (
                  <button
                    key={handle.kind}
                    className={handleClassName(handle, 'is-inset-side')}
                    style={handleCssPositionStyle(point.x, point.y)}
                    onPointerDown={beginDrag({ ...handle, before: shape })}
                    onKeyDown={onHandleKeyDown(handle)}
                    onKeyUp={onHandleKeyUp}
                    aria-pressed={isHandleSelected(handle)}
                    aria-label="Inset edge. Drag or use arrow keys to resize."
                  />
                )
              })}
              {shape.editable.radii ? CORNERS.map((corner) => {
                const handle: HandleTarget = { kind: 'inset-radius', corner }
                const point = rawEditableHandleCssPoint(shape.editable!, handle)
                if (!point) return null
                return (
                  <button
                    key={corner}
                    className={handleClassName(handle, 'is-radius')}
                    style={handleCssPositionStyle(point.x, point.y)}
                    onPointerDown={beginDrag({ ...handle, before: shape })}
                    onKeyDown={onHandleKeyDown(handle)}
                    onKeyUp={onHandleKeyUp}
                    aria-pressed={isHandleSelected(handle)}
                    aria-label={`Inset ${cornerLabel(corner)} corner radius. Drag or use arrow keys to adjust.`}
                  />
                )
              }) : null}
            </>
          ) : null}
          {shape.kind === 'polygon' ? (
            shape.points.map((p, i) => {
              const handle: HandleTarget = { kind: 'polygon-point', index: i }
              const display = polygonHandleDisplayPoint(shape.points, i, handleBounds, polygonDisplayProjectionsRef.current.get(i))
              if (display.projection) {
                polygonDisplayProjectionsRef.current.set(i, display.projection)
              } else {
                polygonDisplayProjectionsRef.current.delete(i)
              }
              return (
              <button
                key={i}
                className={handleClassName(handle)}
                style={handlePositionStyle(display.point.x, display.point.y)}
                onPointerDown={beginDrag({ ...handle, before: shape })}
                onKeyDown={onHandleKeyDown(handle)}
                onKeyUp={onHandleKeyUp}
                onDoubleClick={(e) => {
                  e.stopPropagation()
                  onRemovePoint(i)
                }}
                aria-pressed={isHandleSelected(handle)}
                aria-label={`Point ${i + 1}. Drag to move, double-click to remove. Use arrow keys to move when selected.`}
              />
              )
            })
          ) : null}
          {shape.kind === 'circle' ? (
            <>
              <button
                className={handleClassName({ kind: 'circle-center' }, 'is-center')}
                style={handlePositionStyle(shape.cx, shape.cy)}
                onPointerDown={beginDrag({ kind: 'circle-center', before: shape })}
                onKeyDown={onHandleKeyDown({ kind: 'circle-center' })}
                onKeyUp={onHandleKeyUp}
                aria-pressed={isHandleSelected({ kind: 'circle-center' })}
                aria-label="Circle center. Drag or use arrow keys to move."
              />
              <button
                className={handleClassName({ kind: 'circle-radius' })}
                style={handlePositionStyle(circleRadiusHandleX, circleRadiusHandleY)}
                onPointerDown={beginDrag({ kind: 'circle-radius', before: shape })}
                onKeyDown={onHandleKeyDown({ kind: 'circle-radius' })}
                onKeyUp={onHandleKeyUp}
                aria-pressed={isHandleSelected({ kind: 'circle-radius' })}
                aria-label="Circle radius. Drag or use arrow keys to resize."
              />
            </>
          ) : null}
          {shape.kind === 'ellipse' ? (
            <>
              <button
                className={handleClassName({ kind: 'ellipse-center' }, 'is-center')}
                style={handlePositionStyle(shape.cx, shape.cy)}
                onPointerDown={beginDrag({ kind: 'ellipse-center', before: shape })}
                onKeyDown={onHandleKeyDown({ kind: 'ellipse-center' })}
                onKeyUp={onHandleKeyUp}
                aria-pressed={isHandleSelected({ kind: 'ellipse-center' })}
                aria-label="Ellipse center. Drag or use arrow keys to move."
              />
              <button
                className={handleClassName({ kind: 'ellipse-rx' })}
                style={handlePositionStyle(shape.cx + shape.rx, shape.cy)}
                onPointerDown={beginDrag({ kind: 'ellipse-rx', before: shape })}
                onKeyDown={onHandleKeyDown({ kind: 'ellipse-rx' })}
                onKeyUp={onHandleKeyUp}
                aria-pressed={isHandleSelected({ kind: 'ellipse-rx' })}
                aria-label="Ellipse horizontal radius. Drag or use any arrow key to resize."
              />
              <button
                className={handleClassName({ kind: 'ellipse-ry' })}
                style={handlePositionStyle(shape.cx, shape.cy + shape.ry)}
                onPointerDown={beginDrag({ kind: 'ellipse-ry', before: shape })}
                onKeyDown={onHandleKeyDown({ kind: 'ellipse-ry' })}
                onKeyUp={onHandleKeyUp}
                aria-pressed={isHandleSelected({ kind: 'ellipse-ry' })}
                aria-label="Ellipse vertical radius. Drag or use any arrow key to resize."
              />
            </>
          ) : null}
          {shape.kind === 'inset' ? (
            <>
              <button
                className={handleClassName({ kind: 'inset-top' }, 'is-inset-side')}
                style={handlePositionStyle(insetCenterX, shape.top)}
                onPointerDown={beginDrag({ kind: 'inset-top', before: shape })}
                onKeyDown={onHandleKeyDown({ kind: 'inset-top' })}
                onKeyUp={onHandleKeyUp}
                aria-pressed={isHandleSelected({ kind: 'inset-top' })}
                aria-label="Inset top edge. Drag or use arrow keys to resize. Hold Shift for all sides or Option for this side and the opposite side."
              />
              <button
                className={handleClassName({ kind: 'inset-right' }, 'is-inset-side')}
                style={handlePositionStyle(100 - shape.right, insetCenterY)}
                onPointerDown={beginDrag({ kind: 'inset-right', before: shape })}
                onKeyDown={onHandleKeyDown({ kind: 'inset-right' })}
                onKeyUp={onHandleKeyUp}
                aria-pressed={isHandleSelected({ kind: 'inset-right' })}
                aria-label="Inset right edge. Drag or use arrow keys to resize. Hold Shift for all sides or Option for this side and the opposite side."
              />
              <button
                className={handleClassName({ kind: 'inset-bottom' }, 'is-inset-side')}
                style={handlePositionStyle(insetCenterX, 100 - shape.bottom)}
                onPointerDown={beginDrag({ kind: 'inset-bottom', before: shape })}
                onKeyDown={onHandleKeyDown({ kind: 'inset-bottom' })}
                onKeyUp={onHandleKeyUp}
                aria-pressed={isHandleSelected({ kind: 'inset-bottom' })}
                aria-label="Inset bottom edge. Drag or use arrow keys to resize. Hold Shift for all sides or Option for this side and the opposite side."
              />
              <button
                className={handleClassName({ kind: 'inset-left' }, 'is-inset-side')}
                style={handlePositionStyle(shape.left, insetCenterY)}
                onPointerDown={beginDrag({ kind: 'inset-left', before: shape })}
                onKeyDown={onHandleKeyDown({ kind: 'inset-left' })}
                onKeyUp={onHandleKeyUp}
                aria-pressed={isHandleSelected({ kind: 'inset-left' })}
                aria-label="Inset left edge. Drag or use arrow keys to resize. Hold Shift for all sides or Option for this side and the opposite side."
              />
              {CORNERS.map((corner) => {
                const position = insetRadiusHandlePosition(corner)
                const handle: HandleTarget = { kind: 'inset-radius', corner }
                return (
                <button
                  key={corner}
                  className={handleClassName(handle, 'is-radius')}
                  style={handlePositionStyle(position.x, position.y)}
                  onPointerDown={beginDrag({ ...handle, before: shape })}
                  onKeyDown={onHandleKeyDown(handle)}
                  onKeyUp={onHandleKeyUp}
                  aria-pressed={isHandleSelected(handle)}
                  aria-label={`Inset ${cornerLabel(corner)} corner radius. Drag or use arrow keys to adjust. Hold U to unlock separate horizontal and vertical radii. Hold Shift for all corners or Option for this corner and the opposite corner.`}
                />
                )
              })}
            </>
          ) : null}
        </div>
      </div>

      {shapeFitControl}
      {shapeScaleVariableControl}

      <CodeEditor
        id="clip-path_css-output"
        className="clip-path_code"
        value={codeValue}
        language="css"
        ariaLabel="Editable clip-path CSS"
        tokenHighlights={selectedCodeTokenHighlights}
        onChange={onCodeChange}
        onSelectionChange={onCodeSelectionChange}
      />
    </div>
  )
}
