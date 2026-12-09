// consumer: ClipPath view — clip shape → clip-path CSS, presets and shape equality.

import {
  type ClipShape,
  type CornerRadii,
  CORNERS,
  type CssCoordinatePoint,
  type CssCoordinateValue,
  type CssUnitValue,
  CUSTOM_PRESET,
  CUSTOM_SHAPE,
  DEFAULT_SHAPE_PATH_DATA,
  DEFAULT_SHAPE_SCALE_OPTIONS,
  DEFAULT_SHAPE_VALUE,
  type InsetShape,
  NONE_PRESET,
  NONE_SHAPE,
  type Point,
  type RawEditableClipPath,
  type ShapeCssCommand,
  type ShapeCssPoint,
  type ShapeCssSubpath,
  type ShapeFunctionShape,
  type ShapeScaleOptions,
  type SvgShapeSubpath,
} from './types'

export function formatPercent(value: number) {
  const rounded = Math.round(value * 10) / 10
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}%`
}

export function formatCssNumber(value: number) {
  const rounded = Math.round(value * 10) / 10
  return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1)
}

export function formatCssUnitValue(value: CssUnitValue) {
  return `${formatCssNumber(value.value)}${value.unit}`
}

export function isCssUnitValue(value: CssCoordinateValue): value is CssUnitValue {
  return 'value' in value
}

export function formatCssCoordinateValue(value: CssCoordinateValue) {
  return isCssUnitValue(value) ? formatCssUnitValue(value) : value.expression
}

export function formatCssCoordinatePoint(point: CssCoordinatePoint) {
  return `${formatCssCoordinateValue(point.x)} ${formatCssCoordinateValue(point.y)}`
}

export function formatCssScaleNumber(value: number) {
  const rounded = Math.round(value * 10000) / 10000
  return Number.isInteger(rounded) ? `${rounded}` : `${rounded}`.replace(/0+$/, '').replace(/\.$/, '')
}

export function sanitizeShapeScaleVariableName(value: string) {
  const trimmed = value.trim()
  return trimmed.replace(/[^a-zA-Z0-9_-]/g, '')
}

export function clampValue(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

export function distanceSquared(a: Point, b: Point) {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2
}

export function makeInsetRadii(radius: number): CornerRadii {
  return {
    topLeft: { x: radius, y: radius },
    topRight: { x: radius, y: radius },
    bottomRight: { x: radius, y: radius },
    bottomLeft: { x: radius, y: radius },
  }
}

export function radiusValuesClose(a: number, b: number) {
  return Math.abs(a - b) < 1
}

export function radiiClose(a: CornerRadii, b: CornerRadii) {
  return CORNERS.every((corner) => (
    radiusValuesClose(a[corner].x, b[corner].x) &&
    radiusValuesClose(a[corner].y, b[corner].y)
  ))
}

export function hasRoundedCorners(radii: CornerRadii) {
  return CORNERS.some((corner) => radii[corner].x > 0 || radii[corner].y > 0)
}

export function formatRadiusList(values: number[]) {
  const formatted = values.map(formatPercent)
  if (formatted[0] === formatted[1] && formatted[0] === formatted[2] && formatted[0] === formatted[3]) {
    return formatted[0]
  }
  if (formatted[0] === formatted[2] && formatted[1] === formatted[3]) {
    return `${formatted[0]} ${formatted[1]}`
  }
  if (formatted[1] === formatted[3]) {
    return `${formatted[0]} ${formatted[1]} ${formatted[2]}`
  }
  return formatted.join(' ')
}

export function formatRadii(radii: CornerRadii) {
  const horizontal = CORNERS.map((corner) => radii[corner].x)
  const vertical = CORNERS.map((corner) => radii[corner].y)
  const horizontalPart = formatRadiusList(horizontal)
  const verticalPart = formatRadiusList(vertical)
  return horizontalPart === verticalPart ? horizontalPart : `${horizontalPart} / ${verticalPart}`
}

export function formatInsetSides(shape: InsetShape) {
  return formatRadiusList([shape.top, shape.right, shape.bottom, shape.left])
}

export function formatCssUnitList(values: CssUnitValue[]) {
  return values.map(formatCssUnitValue).join(' ')
}

export function formatRawEditableClipPath(editable: RawEditableClipPath) {
  if (editable.kind === 'polygon') {
    const prefix = editable.fillRule ? `${editable.fillRule}, ` : ''
    return `polygon(${prefix}${editable.points.map(formatCssCoordinatePoint).join(', ')})`
  }

  if (editable.kind === 'circle') {
    return `circle(${formatCssUnitValue(editable.radius)} at ${formatCssUnitValue(editable.cx)} ${formatCssUnitValue(editable.cy)})`
  }

  if (editable.kind === 'ellipse') {
    return `ellipse(${formatCssUnitValue(editable.rx)} ${formatCssUnitValue(editable.ry)} at ${formatCssUnitValue(editable.cx)} ${formatCssUnitValue(editable.cy)})`
  }

  const sides = formatCssUnitList([editable.top, editable.right, editable.bottom, editable.left])
  if (!editable.radii) return `inset(${sides})`
  const horizontal = formatCssUnitList(editable.radii.horizontal)
  const vertical = editable.radii.vertical ? ` / ${formatCssUnitList(editable.radii.vertical)}` : ''
  return `inset(${sides} round ${horizontal}${vertical})`
}

export function pointsClose(a: Point[], b: Point[]) {
  if (a.length !== b.length) return false
  return a.every((pt, i) => Math.abs(pt.x - b[i].x) < 1 && Math.abs(pt.y - b[i].y) < 1)
}

export function shapesClose(a: ClipShape, b: ClipShape) {
  if (a.kind !== b.kind) return false
  if (a.kind === 'none' && b.kind === 'none') return true
  if (a.kind === 'raw' && b.kind === 'raw') return a.value === b.value
  if (a.kind === 'polygon' && b.kind === 'polygon') return pointsClose(a.points, b.points)
  if (a.kind === 'circle' && b.kind === 'circle') {
    return Math.abs(a.radius - b.radius) < 1 && Math.abs(a.cx - b.cx) < 1 && Math.abs(a.cy - b.cy) < 1
  }
  if (a.kind === 'ellipse' && b.kind === 'ellipse') {
    return Math.abs(a.rx - b.rx) < 1 &&
      Math.abs(a.ry - b.ry) < 1 &&
      Math.abs(a.cx - b.cx) < 1 &&
      Math.abs(a.cy - b.cy) < 1
  }
  if (a.kind === 'inset' && b.kind === 'inset') {
    return Math.abs(a.top - b.top) < 1 &&
      Math.abs(a.right - b.right) < 1 &&
      Math.abs(a.bottom - b.bottom) < 1 &&
      Math.abs(a.left - b.left) < 1 &&
      radiiClose(a.radii, b.radii)
  }
  if (a.kind === 'shape' && b.kind === 'shape') {
    return a.value === b.value && (a.fillRule || 'nonzero') === (b.fillRule || 'nonzero')
  }
  return false
}

export function pointsEqual(a: Point[], b: Point[]) {
  if (a.length !== b.length) return false
  return a.every((pt, index) => pt.x === b[index].x && pt.y === b[index].y)
}

export function radiiEqual(a: CornerRadii, b: CornerRadii) {
  return CORNERS.every((corner) => a[corner].x === b[corner].x && a[corner].y === b[corner].y)
}

export function shapesEqual(a: ClipShape, b: ClipShape) {
  if (a.kind !== b.kind) return false
  if (a.kind === 'none' && b.kind === 'none') return true
  if (a.kind === 'raw' && b.kind === 'raw') return a.value === b.value
  if (a.kind === 'polygon' && b.kind === 'polygon') return pointsEqual(a.points, b.points)
  if (a.kind === 'circle' && b.kind === 'circle') return a.radius === b.radius && a.cx === b.cx && a.cy === b.cy
  if (a.kind === 'ellipse' && b.kind === 'ellipse') return a.rx === b.rx && a.ry === b.ry && a.cx === b.cx && a.cy === b.cy
  if (a.kind === 'inset' && b.kind === 'inset') {
    return a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left && radiiEqual(a.radii, b.radii)
  }
  if (a.kind === 'shape' && b.kind === 'shape') {
    return a.value === b.value &&
      (a.fillRule || 'nonzero') === (b.fillRule || 'nonzero') &&
      (a.pathData || '') === (b.pathData || '')
  }
  return false
}

export const PRESETS: Record<string, ClipShape> = {
  [NONE_PRESET]: NONE_SHAPE,
  Polygon: { kind: 'polygon', points: [
    { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 },
  ] },
  Inset: { kind: 'inset', top: 12, right: 12, bottom: 12, left: 12, radii: makeInsetRadii(24) },
  Circle: { kind: 'circle', radius: 42, cx: 50, cy: 50 },
  Ellipse: { kind: 'ellipse', rx: 44, ry: 30, cx: 50, cy: 50 },
  Shape: { kind: 'shape', value: DEFAULT_SHAPE_VALUE, pathData: DEFAULT_SHAPE_PATH_DATA },
  [CUSTOM_PRESET]: CUSTOM_SHAPE,
}

export const PRESET_NAMES = Object.keys(PRESETS)

export function formatPolygon(points: Point[]) {
  const coords = points.map((p) => `${formatPercent(p.x)} ${formatPercent(p.y)}`).join(', ')
  return `polygon(${coords})`
}

export function formatShapeValueFromPoints(points: Point[]) {
  const [firstPoint, ...restPoints] = points
  if (!firstPoint) return DEFAULT_SHAPE_VALUE

  return [
    `from ${formatPercent(firstPoint.x)} ${formatPercent(firstPoint.y)}`,
    ...restPoints.map((point) => `line to ${formatPercent(point.x)} ${formatPercent(point.y)}`),
    'close',
  ].join(', ')
}

export function formatShapeCssPoint(point: ShapeCssPoint) {
  return `${point.x} ${point.y}`
}

export function mapShapeSubpathsToCss(subpaths: SvgShapeSubpath[], mapPoint: (point: Point) => ShapeCssPoint): ShapeCssSubpath[] {
  return subpaths.map((subpath) => ({
    start: mapPoint(subpath.start),
    commands: subpath.commands.map((command) => {
      if (command.kind === 'line') return { kind: 'line' as const, to: mapPoint(command.to) }
      if (command.kind === 'curve') {
        return {
          kind: 'curve' as const,
          to: mapPoint(command.to),
          control1: mapPoint(command.control1),
          control2: command.control2 ? mapPoint(command.control2) : undefined,
        }
      }
      return command
    }),
  }))
}

export function formatShapeValueFromCssSubpaths(subpaths: ShapeCssSubpath[]) {
  const [firstSubpath, ...restSubpaths] = subpaths
  if (!firstSubpath) return DEFAULT_SHAPE_VALUE

  const commandToShapeValue = (command: ShapeCssCommand) => {
    if (command.kind === 'line') return `line to ${formatShapeCssPoint(command.to)}`
    if (command.kind === 'curve') {
      const control2 = command.control2
        ? ` / ${formatShapeCssPoint(command.control2)}`
        : ''
      return [
        `curve to ${formatShapeCssPoint(command.to)}`,
        `with ${formatShapeCssPoint(command.control1)}${control2}`,
      ].join(' ')
    }
    return 'close'
  }
  const subpathCommands = (subpath: ShapeCssSubpath, isFirstSubpath: boolean) => [
    `${isFirstSubpath ? 'from' : 'move to'} ${formatShapeCssPoint(subpath.start)}`,
    ...subpath.commands.map(commandToShapeValue),
  ]

  return [
    ...subpathCommands(firstSubpath, true),
    ...restSubpaths.flatMap((subpath) => subpathCommands(subpath, false)),
  ].join(', ')
}

export function formatShapeValueFromSubpaths(subpaths: SvgShapeSubpath[]) {
  return formatShapeValueFromCssSubpaths(mapShapeSubpathsToCss(subpaths, (point) => ({
    x: formatPercent(point.x),
    y: formatPercent(point.y),
  })))
}

export function formatPathDataFromPoints(points: Point[]) {
  const [firstPoint, ...restPoints] = points
  if (!firstPoint) return DEFAULT_SHAPE_PATH_DATA

  return [
    `M${firstPoint.x} ${firstPoint.y}`,
    ...restPoints.map((point) => `L${point.x} ${point.y}`),
    'Z',
  ].join('')
}

export function formatPathDataFromSubpaths(subpaths: SvgShapeSubpath[]) {
  const pathData = subpaths.flatMap((subpath) => [
    `M${subpath.start.x} ${subpath.start.y}`,
    ...subpath.commands.map((command) => {
      if (command.kind === 'line') return `L${command.to.x} ${command.to.y}`
      if (command.kind === 'curve') {
        return command.control2
          ? `C${command.control1.x} ${command.control1.y} ${command.control2.x} ${command.control2.y} ${command.to.x} ${command.to.y}`
          : `Q${command.control1.x} ${command.control1.y} ${command.to.x} ${command.to.y}`
      }
      return 'Z'
    }),
  ])

  return pathData.length ? pathData.join('') : DEFAULT_SHAPE_PATH_DATA
}

export function shapeFromPolygonPoints(points: Point[]): ShapeFunctionShape {
  return {
    kind: 'shape',
    value: formatShapeValueFromPoints(points),
    pathData: formatPathDataFromPoints(points),
  }
}

export function resolveShapeScaleVarNames(options: ShapeScaleOptions = DEFAULT_SHAPE_SCALE_OPTIONS) {
  // Any empty name stays empty -> the coordinate emits the raw value instead of a var() wrapper.
  return {
    sizeVar: sanitizeShapeScaleVariableName(options.variableName || ''),
    offsetLeftVar: sanitizeShapeScaleVariableName(options.offsetLeftVariableName || ''),
    offsetTopVar: sanitizeShapeScaleVariableName(options.offsetTopVariableName || ''),
  }
}

// span = WU (x) or HU (y); size = S (cqw); offset = OL/OT. See SHAPE_OFFSET_COORDINATE_PATTERN.
export function formatShapeOffsetCoordinate(
  u: number,
  span: number,
  size: number,
  offset: number,
  sizeVar: string,
  offsetVar: string,
  axis: 'x' | 'y',
) {
  const travelUnit = axis === 'x' ? 'cqw' : 'cqh'
  // No variable -> emit the raw value (100cqw / 0.5) instead of a var(name, value) wrapper.
  const sizeToken = sizeVar
    ? `var(${sizeVar}, ${formatCssNumber(size)}cqw)`
    : `${formatCssNumber(size)}cqw`
  const offsetToken = offsetVar
    ? `var(${offsetVar}, ${formatCssScaleNumber(offset)})`
    : formatCssScaleNumber(offset)
  return `calc(${formatCssScaleNumber(u)} * ${sizeToken} + ${offsetToken} * (100${travelUnit} - ${formatCssScaleNumber(span)} * ${sizeToken}))`
}

export type ShapeOffsetBounds = { minAx: number; minAy: number; wu: number; hu: number; size: number; ol: number; ot: number }

export function formatShapeOffsetPoint(
  point: Point,
  bounds: ShapeOffsetBounds,
  names: { sizeVar: string; offsetLeftVar: string; offsetTopVar: string },
): ShapeCssPoint {
  return {
    x: formatShapeOffsetCoordinate((point.x - 50) / 100 - bounds.minAx, bounds.wu, bounds.size, bounds.ol, names.sizeVar, names.offsetLeftVar, 'x'),
    y: formatShapeOffsetCoordinate((point.y - 50) / 100 - bounds.minAy, bounds.hu, bounds.size, bounds.ot, names.sizeVar, names.offsetTopVar, 'y'),
  }
}

export function formatClipPath(shape: ClipShape) {
  if (shape.kind === 'none') return 'none'
  if (shape.kind === 'raw') return shape.editable ? formatRawEditableClipPath(shape.editable) : shape.value
  if (shape.kind === 'polygon') return formatPolygon(shape.points)
  if (shape.kind === 'shape') {
    const prefix = shape.fillRule && shape.fillRule !== 'nonzero' ? `${shape.fillRule} ` : ''
    return `shape(${prefix}${shape.value})`
  }
  if (shape.kind === 'circle') {
    return `circle(${formatPercent(shape.radius)} at ${formatPercent(shape.cx)} ${formatPercent(shape.cy)})`
  }
  if (shape.kind === 'ellipse') {
    return `ellipse(${formatPercent(shape.rx)} ${formatPercent(shape.ry)} at ${formatPercent(shape.cx)} ${formatPercent(shape.cy)})`
  }
  const sides = formatInsetSides(shape)
  return hasRoundedCorners(shape.radii) ? `inset(${sides} round ${formatRadii(shape.radii)})` : `inset(${sides})`
}

export function formatCodeValue(shape: ClipShape) {
  return shape.kind === 'none' ? '' : formatClipPath(shape)
}
