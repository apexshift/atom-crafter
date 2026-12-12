// consumer: ClipPath view — preview CSS formatting and code-editor token highlights.
import type { CodeEditorTokenHighlight } from '../../../primitives/ui/CodeEditor'
import { expandCssUnitValues } from './canvas-units'
import { mapShapeCssSubpathPoints, parseShapeCssSubpaths } from './shape-fit'
import {
  type ClipShape,
  type CornerName,
  CORNERS,
  type CssCoordinateValue,
  type CssUnitValue,
  DEFAULT_SHAPE_OFFSET_VALUE,
  DEFAULT_SHAPE_PATH_DATA,
  DEFAULT_SHAPE_SCALE_OPTIONS,
  DEFAULT_SHAPE_VALUE,
  formatCssCoordinateValue,
  formatCssNumber,
  formatCssScaleNumber,
  formatCssUnitValue,
  formatPercent,
  formatShapeValueFromCssSubpaths,
  type Point,
  type RawEditableClipPath,
  sanitizeShapeScaleVariableName,
  shapeFromPolygonPoints,
  type ShapeFunctionShape,
  type ShapeOffsetBounds,
  type ShapeScaleOptions,
  simplifySvgContour,
  splitShapeCommandList,
  splitTopLevelChar,
  splitTopLevelKeyword,
  splitTopLevelWhitespace,
  SVG_POINT_EPSILON,
} from './css'
import {
  type HandleTarget,
  SHAPE_OFFSET_TRAVEL_EPSILON,
} from './pointer'
import {
  type CanvasSize,
  type CssUnitPoint,
} from './view-types'

export function formatCssCoordinateValueForPreview(value: CssCoordinateValue, axis?: 'x' | 'y', size?: CanvasSize) {
  const formatted = formatCssCoordinateValue(value)
  return axis && size ? previewCssCoordinateToken(formatted, axis, size) : addPreviewVariableFallbacks(formatted)
}

export function formatCssUnitPoint(point: CssUnitPoint) {
  return `${formatCssUnitValue(point.x)} ${formatCssUnitValue(point.y)}`
}

export function formatCqw(value: number) {
  return `${formatCssNumber(value)}cqw`
}

// Coerce free-text into a valid CSS custom-property name (e.g. "Element Size" -> "--element-size").
// An already-valid `--name` is left untouched so existing variables keep their casing.
export function formatShapeVariableName(value: string) {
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

export function cornerLabel(corner: CornerName) {
  if (corner === 'topLeft') return 'top left'
  if (corner === 'topRight') return 'top right'
  if (corner === 'bottomRight') return 'bottom right'
  return 'bottom left'
}

export const HANDLE_COLOR_CLASSES = [
  'clip-path_color-a',
  'clip-path_color-b',
  'clip-path_color-c',
  'clip-path_color-d',
  'clip-path_color-e',
  'clip-path_color-f',
  'clip-path_color-g',
  'clip-path_color-h',
]

export function handleColorClass(handle: HandleTarget) {
  if (handle.kind === 'polygon-point') return HANDLE_COLOR_CLASSES[handle.index % HANDLE_COLOR_CLASSES.length]
  if (handle.kind === 'circle-center' || handle.kind === 'ellipse-center') return 'clip-path_color-center'
  if (handle.kind === 'circle-radius' || handle.kind === 'ellipse-rx' || handle.kind === 'inset-top') return 'clip-path_color-a'
  if (handle.kind === 'ellipse-ry' || handle.kind === 'inset-right') return 'clip-path_color-b'
  if (handle.kind === 'inset-bottom') return 'clip-path_color-c'
  if (handle.kind === 'inset-left') return 'clip-path_color-d'
  if (handle.kind === 'inset-radius') return HANDLE_COLOR_CLASSES[(CORNERS.indexOf(handle.corner) + 4) % HANDLE_COLOR_CLASSES.length]
  return 'clip-path_color-a'
}

export function polygonPointColorClass(index: number, colorClasses: string[] = []) {
  return colorClasses[index] || HANDLE_COLOR_CLASSES[index % HANDLE_COLOR_CLASSES.length] || ''
}

export function normalizePolygonPointColors(count: number, colors: string[] = []) {
  return Array.from({ length: count }, (_, index) => polygonPointColorClass(index, colors))
}

export function nextPolygonPointColor(colors: string[], insertIndex: number) {
  const blocked = new Set([colors[insertIndex - 1], colors[insertIndex]].filter(Boolean))
  const unusedColor = HANDLE_COLOR_CLASSES.find((colorClass) => !colors.includes(colorClass) && !blocked.has(colorClass))
  if (unusedColor) return unusedColor
  return HANDLE_COLOR_CLASSES.find((colorClass) => !blocked.has(colorClass)) || HANDLE_COLOR_CLASSES[0]
}

export function shorthandGroups<T>(items: T[], count = items.length) {
  // eslint-disable-next-line local/no-unvalidated-assertion
  if (count <= 1) return items.length ? [[items[0], items[1], items[2], items[3]].filter(Boolean) as T[]] : []
  if (count === 2) return [[items[0], items[2]], [items[1], items[3]]]
  if (count === 3) return [[items[0]], [items[1], items[3]], [items[2]]]
  return [[items[0]], [items[1]], [items[2]], [items[3]]]
}

export function formatShapeValueFromLoops(loops: Point[][]) {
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

export function formatPathDataFromLoops(loops: Point[][]) {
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

export function shapeFromPointLoops(loops: Point[][]): ShapeFunctionShape {
  const normalizedLoops = loops.map(simplifySvgContour).filter((loop) => loop.length >= 3)
  if (!normalizedLoops.length) return shapeFromPolygonPoints([])

  return {
    kind: 'shape',
    value: formatShapeValueFromLoops(normalizedLoops),
    fillRule: normalizedLoops.length > 1 ? 'evenodd' : undefined,
    pathData: formatPathDataFromLoops(normalizedLoops),
  }
}

export function fitPointsToPercentBox(points: Point[]) {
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

export function fitPointLoopsToPercentBox(loops: Point[][]) {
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

export function formatShapeContainCoordinate(offset: number, options: ShapeScaleOptions = DEFAULT_SHAPE_SCALE_OPTIONS) {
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
export function shapeOffsetBoundsFromCanvasPoints(points: Point[]): ShapeOffsetBounds | null {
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

export function addPreviewVariableFallbacks(value: string) {
  return value.replace(/var\(\s*(--[a-zA-Z0-9_-]+)\s*\)/g, 'var($1, 1rem)')
}

export function previewAxisSize(axis: 'x' | 'y', size: CanvasSize) {
  return axis === 'x' ? size.width : size.height
}

export function previewUnitPx(unit: string, axis: 'x' | 'y', size: CanvasSize) {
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

export function previewCssLengthPercentageToken(token: string, axis: 'x' | 'y', size: CanvasSize) {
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

export function addPreviewVariableFallbacksForAxis(value: string, axis: 'x' | 'y', size: CanvasSize) {
  const fallback = previewCssLengthPercentageToken('1rem', axis, size)
  return value.replace(/var\(\s*(--[a-zA-Z0-9_-]+)\s*\)/g, `var($1, ${fallback})`)
}

export function previewCssCoordinateToken(value: string, axis: 'x' | 'y', size: CanvasSize) {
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

export function formatCssUnitValueForPreview(value: CssUnitValue, axis: 'x' | 'y', size: CanvasSize) {
  return previewCssCoordinateToken(formatCssUnitValue(value), axis, size)
}

export function expandCssShorthandTokens(tokens: string[]) {
  const first = tokens[0] || '0%'
  return [
    first,
    tokens[1] || first,
    tokens[2] || first,
    tokens[3] || tokens[1] || first,
  ]
}

export function formatRawEditableClipPathForPreview(editable: RawEditableClipPath, size: CanvasSize) {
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

export function formatShapeFunctionForPreview(shape: ShapeFunctionShape, size: CanvasSize) {
  const subpaths = parseShapeCssSubpaths(shape.value)
  const prefix = shape.fillRule && shape.fillRule !== 'nonzero' ? `${shape.fillRule} ` : ''
  if (!subpaths) return `shape(${prefix}${addPreviewVariableFallbacks(shape.value)})`

  const transformed = mapShapeCssSubpathPoints(subpaths, (point) => ({
    x: previewCssCoordinateToken(point.x, 'x', size),
    y: previewCssCoordinateToken(point.y, 'y', size),
  }))
  return `shape(${prefix}${formatShapeValueFromCssSubpaths(transformed)})`
}

export function formatRawClipPathStringForPreview(value: string, size: CanvasSize) {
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

export function formatClipPathForPreview(shape: ClipShape, css: string, size: CanvasSize | null) {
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

export function tokenRangesFromParts(value: string, parts: string[]) {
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

export function functionContentRange(value: string) {
  const open = value.indexOf('(')
  const close = value.lastIndexOf(')')
  return open >= 0 && close > open ? { from: open + 1, to: close, content: value.slice(open + 1, close) } : null
}

export function splitPolygonCoordinateTokens(value: string) {
  const range = functionContentRange(value)
  if (!range) return []
  const parts = splitShapeCommandList(range.content)
  const pointParts = /^(evenodd|nonzero)$/i.test(parts[0] || '') ? parts.slice(1) : parts
  return pointParts.flatMap((part) => splitTopLevelWhitespace(part))
}

export function splitCircleCoordinateTokens(value: string) {
  const range = functionContentRange(value)
  if (!range) return []
  const [radiusPart, centerPart] = splitTopLevelKeyword(range.content, 'at')
  return [
    ...splitTopLevelWhitespace(radiusPart),
    ...(centerPart ? splitTopLevelWhitespace(centerPart) : []),
  ]
}

export function splitEllipseCoordinateTokens(value: string) {
  return splitCircleCoordinateTokens(value)
}

export function splitInsetCoordinateTokens(value: string) {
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

export function clipPathValueTokenRanges(value: string, shape: ClipShape) {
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

export function codeTokenClassName(colorClass: string) {
  return `clip-path_code-token ${colorClass}`
}

export type ClipPathCodeHighlight = CodeEditorTokenHighlight & {
  colorClass: string
  handles: HandleTarget[]
}

export function buildClipPathCodeHighlights(shape: ClipShape, value: string, polygonPointColors: string[] = []): ClipPathCodeHighlight[] {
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


