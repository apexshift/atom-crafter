// consumer: clip-path svg modules — SVG subpath bounds, fitting and shape() conversion.

import {
  DEFAULT_SHAPE_OFFSET_VALUE,
  DEFAULT_SHAPE_SCALE_OPTIONS,
  type Point,
  type ShapeFunctionShape,
  type ShapeScaleOptions,
  SVG_POINT_EPSILON,
  type SvgShapeBounds,
  type SvgShapeCommand,
  type SvgShapeSubpath,
  type SvgViewBox,
} from './types'
import {
  formatPathDataFromSubpaths,
  formatShapeOffsetPoint,
  formatShapeValueFromSubpaths,
  mapShapeSubpathsToCss,
  resolveShapeScaleVarNames,
  shapeFromPolygonPoints,
  type ShapeOffsetBounds,
} from './format'

export function shapeFromSvgSubpaths(subpaths: SvgShapeSubpath[], fillRule?: ShapeFunctionShape['fillRule']): ShapeFunctionShape {
  if (!subpaths.length) return shapeFromPolygonPoints([])

  return {
    kind: 'shape',
    value: formatShapeValueFromSubpaths(subpaths),
    fillRule,
    pathData: formatPathDataFromSubpaths(subpaths),
  }
}

export function svgShapeCommandPoints(command: SvgShapeCommand) {
  if (command.kind === 'close') return []
  return command.kind === 'curve'
    // eslint-disable-next-line local/no-unvalidated-assertion
    ? [command.to, command.control1, command.control2].filter(Boolean) as Point[]
    : [command.to]
}

export function svgShapeSubpathPoints(subpaths: SvgShapeSubpath[]) {
  return subpaths.flatMap((subpath) => [
    subpath.start,
    ...subpath.commands.flatMap(svgShapeCommandPoints),
  ])
}

export function svgShapeSubpathBounds(subpaths: SvgShapeSubpath[]): SvgShapeBounds | null {
  const points = svgShapeSubpathPoints(subpaths)
  if (!points.length) return null

  const minX = Math.min(...points.map((point) => point.x))
  const maxX = Math.max(...points.map((point) => point.x))
  const minY = Math.min(...points.map((point) => point.y))
  const maxY = Math.max(...points.map((point) => point.y))
  const width = maxX - minX
  const height = maxY - minY
  if (width <= SVG_POINT_EPSILON || height <= SVG_POINT_EPSILON) return null

  return { minX, maxX, minY, maxY, width, height }
}

export function svgShapeBoundsFromViewBox(viewBox: SvgViewBox): SvgShapeBounds | null {
  if (viewBox.width <= SVG_POINT_EPSILON || viewBox.height <= SVG_POINT_EPSILON) return null
  return {
    minX: viewBox.x,
    maxX: viewBox.x + viewBox.width,
    minY: viewBox.y,
    maxY: viewBox.y + viewBox.height,
    width: viewBox.width,
    height: viewBox.height,
  }
}

export function mapSvgShapeCommandPoints(command: SvgShapeCommand, mapper: (point: Point) => Point): SvgShapeCommand {
  if (command.kind === 'close') return command
  if (command.kind === 'line') return { ...command, to: mapper(command.to) }
  return {
    ...command,
    to: mapper(command.to),
    control1: mapper(command.control1),
    control2: command.control2 ? mapper(command.control2) : undefined,
  }
}

export function fitShapeSubpathsToPercentBox(subpaths: SvgShapeSubpath[], preferredBounds?: SvgShapeBounds | null) {
  const bounds = preferredBounds || svgShapeSubpathBounds(subpaths)
  if (!bounds) return null

  const fitPoint = (point: Point) => ({
    x: ((point.x - bounds.minX) / bounds.width) * 100,
    y: ((point.y - bounds.minY) / bounds.height) * 100,
  })

  return subpaths.map((subpath) => ({
    start: fitPoint(subpath.start),
    commands: subpath.commands.map((command) => mapSvgShapeCommandPoints(command, fitPoint)),
  }))
}

export function containShapeSubpathsToCss(
  subpaths: SvgShapeSubpath[],
  preferredBounds?: SvgShapeBounds | null,
  options: ShapeScaleOptions = DEFAULT_SHAPE_SCALE_OPTIONS,
) {
  const bounds = preferredBounds || svgShapeSubpathBounds(subpaths)
  if (!bounds) return null

  const names = resolveShapeScaleVarNames(options)
  const centerX = bounds.minX + bounds.width / 2
  const centerY = bounds.minY + bounds.height / 2
  // A freshly fitted SVG is normalized to its own bounds: x spans ±0.5 (WU = 1), y spans the aspect
  // ratio, centered (OL = OT = 0.5).
  const offsetBounds: ShapeOffsetBounds = {
    minAx: -0.5,
    minAy: -bounds.height / (2 * bounds.width),
    wu: 1,
    hu: bounds.height / bounds.width,
    size: 100,
    ol: DEFAULT_SHAPE_OFFSET_VALUE,
    ot: DEFAULT_SHAPE_OFFSET_VALUE,
  }

  return mapShapeSubpathsToCss(subpaths, (point) => formatShapeOffsetPoint(
    { x: 50 + ((point.x - centerX) / bounds.width) * 100, y: 50 + ((point.y - centerY) / bounds.width) * 100 },
    offsetBounds,
    names,
  ))
}
