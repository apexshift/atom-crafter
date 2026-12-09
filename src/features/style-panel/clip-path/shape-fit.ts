// consumer: ClipPath view — shape() fit/contain coordinate model (pure).
import {
  addPreviewVariableFallbacks,
  formatCqw,
  formatShapeContainCoordinate,
  formatShapeVariableName,
  previewUnitPx,
  shapeOffsetBoundsFromCanvasPoints,
} from './preview'
import {
  type ClipShape,
  DEFAULT_SHAPE_SCALE_OPTIONS,
  formatPercent,
  formatShapeOffsetCoordinate,
  formatShapeOffsetPoint,
  formatShapeValueFromCssSubpaths,
  parsePercent,
  type Point,
  resolveShapeScaleVarNames,
  type ShapeCssPoint,
  type ShapeCssSubpath,
  type ShapeFitMode,
  type ShapeFunctionShape,
  type ShapeScaleOptions,
  splitShapeCommandList,
  SVG_POINT_EPSILON,
} from './css'
import {
  type SelectionRect,
  type ShapeContainModel,
} from './pointer'
import {
  type PastedShapeSvgCache,
  type ShapeOffsetCoordinate,
} from './view-types'

export const SHAPE_ABSOLUTE_NUMBER = '(?:\\d+\\.?\\d*|\\.\\d+)'
export const SHAPE_SIGNED_NUMBER = `[-+]?${SHAPE_ABSOLUTE_NUMBER}`
export const SHAPE_CQW_COORDINATE_PATTERN = [
  'calc\\(\\s*(?:',
  `50%\\s*([+-])\\s*(${SHAPE_ABSOLUTE_NUMBER})cqw`,
  '|',
  `(${SHAPE_SIGNED_NUMBER})cqw\\s*\\+\\s*50%`,
  ')\\s*\\)',
].join('')
export const SHAPE_MIN_COORDINATE_PATTERN = [
  'calc\\(\\s*50%\\s*([+-])\\s*min\\(\\s*',
  `(${SHAPE_ABSOLUTE_NUMBER})cqw\\s*,\\s*${SHAPE_ABSOLUTE_NUMBER}cqh`,
  '\\s*\\)\\s*\\)',
].join('')
export const SHAPE_SCALE_COORDINATE_PATTERN = [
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
export const SHAPE_VAR_NAME = '([a-zA-Z0-9_-]+)'
// Size token: var(name, S cqw) or a bare S cqw (capturing name + both number forms).
export const SHAPE_SIZE_TOKEN = `(?:var\\(\\s*${SHAPE_VAR_NAME}\\s*,\\s*(${SHAPE_ABSOLUTE_NUMBER})cqw\\s*\\)|(${SHAPE_ABSOLUTE_NUMBER})cqw)`
// Second size occurrence inside the travel term — match either form, capture nothing.
export const SHAPE_SIZE_TOKEN_LOOSE = `(?:var\\(\\s*[a-zA-Z0-9_-]+\\s*,\\s*${SHAPE_ABSOLUTE_NUMBER}cqw\\s*\\)|${SHAPE_ABSOLUTE_NUMBER}cqw)`
const buildShapeOffsetCoordinatePattern = (travelUnit: string) => [
  'calc\\(\\s*',
  `(${SHAPE_SIGNED_NUMBER})\\s*\\*\\s*${SHAPE_SIZE_TOKEN}`,
  '\\s*\\+\\s*',
  `(?:var\\(\\s*${SHAPE_VAR_NAME}\\s*,\\s*(${SHAPE_SIGNED_NUMBER})\\s*\\)|(${SHAPE_SIGNED_NUMBER}))`,
  `\\s*\\*\\s*\\(\\s*100${travelUnit}\\s*-\\s*(${SHAPE_ABSOLUTE_NUMBER})\\s*\\*\\s*${SHAPE_SIZE_TOKEN_LOOSE}\\s*\\)`,
  '\\s*\\)',
].join('')
export const SHAPE_OFFSET_COORDINATE_PATTERN_X = buildShapeOffsetCoordinatePattern('cqw')
export const SHAPE_OFFSET_COORDINATE_PATTERN_Y = buildShapeOffsetCoordinatePattern('cqh')
export const SHAPE_OFFSET_COORDINATE_X_RE = new RegExp(`^${SHAPE_OFFSET_COORDINATE_PATTERN_X}`, 'i')
export const SHAPE_OFFSET_COORDINATE_Y_RE = new RegExp(`^${SHAPE_OFFSET_COORDINATE_PATTERN_Y}`, 'i')
export const SHAPE_OFFSET_COORDINATE_X_EXACT_RE = new RegExp(`^${SHAPE_OFFSET_COORDINATE_PATTERN_X}$`, 'i')
export const SHAPE_OFFSET_COORDINATE_Y_EXACT_RE = new RegExp(`^${SHAPE_OFFSET_COORDINATE_PATTERN_Y}$`, 'i')
export const SHAPE_OFFSET_LEFT_VARIABLE_NAME_RE = new RegExp(SHAPE_OFFSET_COORDINATE_PATTERN_X, 'i')
export const SHAPE_OFFSET_TOP_VARIABLE_NAME_RE = new RegExp(SHAPE_OFFSET_COORDINATE_PATTERN_Y, 'i')
// Offset patterns must come first so the longer, more specific match wins coordinate splitting.
export const SHAPE_CALC_COORDINATE_RE = new RegExp(`^(?:${SHAPE_OFFSET_COORDINATE_PATTERN_X}|${SHAPE_OFFSET_COORDINATE_PATTERN_Y}|${SHAPE_MIN_COORDINATE_PATTERN}|${SHAPE_SCALE_COORDINATE_PATTERN}|${SHAPE_CQW_COORDINATE_PATTERN})`, 'i')
export const SHAPE_CQW_COORDINATE_EXACT_RE = new RegExp(`^${SHAPE_CQW_COORDINATE_PATTERN}$`, 'i')
export const SHAPE_MIN_COORDINATE_EXACT_RE = new RegExp(`^${SHAPE_MIN_COORDINATE_PATTERN}$`, 'i')
export const SHAPE_SCALE_COORDINATE_RE = new RegExp(`^${SHAPE_SCALE_COORDINATE_PATTERN}`, 'i')
export const SHAPE_SCALE_COORDINATE_EXACT_RE = new RegExp(`^${SHAPE_SCALE_COORDINATE_PATTERN}$`, 'i')
export const SHAPE_SCALE_VARIABLE_NAME_RE = new RegExp(SHAPE_SCALE_COORDINATE_PATTERN, 'i')

export function parseShapeOffsetCoordinate(value: string, exact = false): ShapeOffsetCoordinate | null {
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

export function shapeOffsetCoordinateToCanvas(parsed: ShapeOffsetCoordinate) {
  return parsed.u * parsed.size + parsed.offset * (100 - parsed.span * parsed.size)
}

export function shapeOffsetVariableNamesFromValue(value: string) {
  const xMatch = value.match(SHAPE_OFFSET_LEFT_VARIABLE_NAME_RE)
  const yMatch = value.match(SHAPE_OFFSET_TOP_VARIABLE_NAME_RE)
  if (!xMatch && !yMatch) return null
  return {
    sizeVar: xMatch?.[2] || yMatch?.[2] || null,
    offsetLeftVar: xMatch?.[5] || null,
    offsetTopVar: yMatch?.[5] || null,
  }
}

export function shapeCalcCoordinateOffset(value: string, exact = false) {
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

export function readShapeCssCoordinate(value: string) {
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

export function parseShapeCssPoint(value: string): ShapeCssPoint | null {
  const parsed = readShapeCssPoint(value)
  return parsed && !parsed.rest ? parsed.point : null
}

export function hasContainerQueryUnit(value: string) {
  return /cq[wh]\b/i.test(value)
}

export function shapeScaleVariableNameFromValue(value: string) {
  const offsetNames = shapeOffsetVariableNamesFromValue(value)
  if (offsetNames?.sizeVar) return offsetNames.sizeVar
  return value.match(SHAPE_SCALE_VARIABLE_NAME_RE)?.[3] || null
}

export function readShapeCssPoint(value: string) {
  const x = readShapeCssCoordinate(value)
  if (!x) return null

  const y = readShapeCssCoordinate(x.rest)
  if (!y) return null

  return {
    point: { x: x.coordinate, y: y.coordinate },
    rest: y.rest,
  }
}

export function shapeCoordinateOffset(value: string) {
  const percent = parsePercent(value)
  if (percent !== null) return percent - 50

  return shapeCalcCoordinateOffset(value, true)
}

export function shapeCssPointToCanvasPoint(point: ShapeCssPoint): Point | null {
  const xOffset = shapeCoordinateOffset(point.x)
  const yOffset = shapeCoordinateOffset(point.y)
  return xOffset === null || yOffset === null
    ? null
    : { x: 50 + xOffset, y: 50 + yOffset }
}

export function shapeCssBounds(shape: ShapeFunctionShape): SelectionRect | null {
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

export function parseShapeCssSubpaths(value: string): ShapeCssSubpath[] | null {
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

export function collectShapeCssPoints(subpaths: ShapeCssSubpath[]) {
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

export function mapShapeCssSubpathPoints(subpaths: ShapeCssSubpath[], mapper: (point: ShapeCssPoint) => ShapeCssPoint): ShapeCssSubpath[] {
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
export function emitContainCssFromSubpaths(subpaths: ShapeCssSubpath[], options: ShapeScaleOptions): ShapeCssSubpath[] | null {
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
export function containModelFromShape(shape: ShapeFunctionShape): ShapeContainModel | null {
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
export function shapeFromContainModel(shape: ShapeFunctionShape, model: ShapeContainModel): ShapeFunctionShape {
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

export function convertShapeFitMode(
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

export function cacheFromShapeFitVariants(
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

export function normalizeContainShapeCoordinates(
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

export function normalizeShapeFitCache(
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

export function formatShapeCanvasPoint(point: Point, fitMode: ShapeFitMode, options: ShapeScaleOptions): ShapeCssPoint {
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

export function transformShapeCanvasPoints(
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

export function shapeFromPastedSvgCache(cache: PastedShapeSvgCache, fitMode: ShapeFitMode) {
  return fitMode === 'contain' ? cache.contain : cache.stretch
}

export function shortcutShapeKind(shape: ClipShape) {
  if (shape.kind !== 'raw') return shape.kind
  return shape.editable?.kind || 'raw'
}


