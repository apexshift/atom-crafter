// consumer: clip-path svg module — SVG <path> data and arcs → subpaths.

import {
  type Point,
  SVG_POINT_EPSILON,
  type SvgShapeCommand,
  type SvgShapeSubpath,
} from './types'
import {
  clampValue,
} from './format'
import {
  closeSvgSubpath,
  isSvgPathCommand,
  svgPointsAlmostEqual,
  svgSubpathHasArea,
} from './svg-elements'

export function transformSvgArcPoint(point: Point, cosPhi: number, sinPhi: number, center: Point) {
  return {
    x: cosPhi * point.x - sinPhi * point.y + center.x,
    y: sinPhi * point.x + cosPhi * point.y + center.y,
  }
}

export function svgVectorAngle(ux: number, uy: number, vx: number, vy: number) {
  const dot = ux * vx + uy * vy
  const length = Math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy))
  const sign = ux * vy - uy * vx < 0 ? -1 : 1
  return sign * Math.acos(clampValue(dot / length, -1, 1))
}

export function svgArcToCubicCurves(from: Point, rawRx: number, rawRy: number, rotation: number, largeArc: boolean, sweep: boolean, to: Point) {
  if (svgPointsAlmostEqual(from, to)) return []

  let rx = Math.abs(rawRx)
  let ry = Math.abs(rawRy)
  if (rx <= SVG_POINT_EPSILON || ry <= SVG_POINT_EPSILON) {
    return [{ kind: 'line' as const, to }]
  }

  const phi = (rotation * Math.PI) / 180
  const cosPhi = Math.cos(phi)
  const sinPhi = Math.sin(phi)
  const dx = (from.x - to.x) / 2
  const dy = (from.y - to.y) / 2
  const x1p = cosPhi * dx + sinPhi * dy
  const y1p = -sinPhi * dx + cosPhi * dy

  const radiusScale = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry)
  if (radiusScale > 1) {
    const scale = Math.sqrt(radiusScale)
    rx *= scale
    ry *= scale
  }

  const rx2 = rx * rx
  const ry2 = ry * ry
  const x1p2 = x1p * x1p
  const y1p2 = y1p * y1p
  const denominator = rx2 * y1p2 + ry2 * x1p2
  if (denominator === 0) return [{ kind: 'line' as const, to }]

  const sign = largeArc === sweep ? -1 : 1
  const coefficient = sign * Math.sqrt(Math.max(0, (rx2 * ry2 - rx2 * y1p2 - ry2 * x1p2) / denominator))
  const cxp = coefficient * (rx * y1p) / ry
  const cyp = coefficient * (-ry * x1p) / rx
  const center = {
    x: cosPhi * cxp - sinPhi * cyp + (from.x + to.x) / 2,
    y: sinPhi * cxp + cosPhi * cyp + (from.y + to.y) / 2,
  }
  const startVector = { x: (x1p - cxp) / rx, y: (y1p - cyp) / ry }
  const endVector = { x: (-x1p - cxp) / rx, y: (-y1p - cyp) / ry }
  let startAngle = svgVectorAngle(1, 0, startVector.x, startVector.y)
  let deltaAngle = svgVectorAngle(startVector.x, startVector.y, endVector.x, endVector.y)

  if (!sweep && deltaAngle > 0) deltaAngle -= Math.PI * 2
  if (sweep && deltaAngle < 0) deltaAngle += Math.PI * 2

  const segments = Math.ceil(Math.abs(deltaAngle) / (Math.PI / 2))
  const segmentAngle = deltaAngle / segments
  const curves: SvgShapeCommand[] = []

  for (let segment = 0; segment < segments; segment += 1) {
    const nextAngle = startAngle + segmentAngle
    const alpha = (4 / 3) * Math.tan((nextAngle - startAngle) / 4)
    const p1 = { x: rx * Math.cos(startAngle), y: ry * Math.sin(startAngle) }
    const p2 = { x: rx * Math.cos(nextAngle), y: ry * Math.sin(nextAngle) }
    const c1 = {
      x: rx * (Math.cos(startAngle) - alpha * Math.sin(startAngle)),
      y: ry * (Math.sin(startAngle) + alpha * Math.cos(startAngle)),
    }
    const c2 = {
      x: rx * (Math.cos(nextAngle) + alpha * Math.sin(nextAngle)),
      y: ry * (Math.sin(nextAngle) - alpha * Math.cos(nextAngle)),
    }

    curves.push({
      kind: 'curve',
      to: transformSvgArcPoint(p2, cosPhi, sinPhi, center),
      control1: transformSvgArcPoint(c1, cosPhi, sinPhi, center),
      control2: transformSvgArcPoint(c2, cosPhi, sinPhi, center),
    })
    startAngle = nextAngle
  }

  const lastCurve = curves[curves.length - 1]
  if (lastCurve?.kind === 'curve') lastCurve.to = to
  return curves
}

export function parseSvgPathShape(element: Element) {
  const d = element.getAttribute('d')
  const tokens = d?.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g)
  if (!tokens?.length) return null

  let index = 0
  let command = ''
  let current: Point = { x: 0, y: 0 }
  let activeSubpath: SvgShapeSubpath | null = null
  let previousCubicControl: Point | null = null
  let previousQuadraticControl: Point | null = null
  let previousCommand = ''
  const subpaths: SvgShapeSubpath[] = []

  const hasNumber = () => index < tokens.length && !isSvgPathCommand(tokens[index])
  const readNumber = () => {
    if (!hasNumber()) return null
    const value = Number(tokens[index])
    index += 1
    return Number.isFinite(value) ? value : null
  }
  const toPoint = (x: number, y: number, relative: boolean) => (
    relative ? { x: current.x + x, y: current.y + y } : { x, y }
  )
  const ensureSubpath = () => {
    if (!activeSubpath) activeSubpath = { start: current, commands: [] }
    return activeSubpath
  }
  const finishSubpath = () => {
    if (!activeSubpath) return
    const closed = closeSvgSubpath(activeSubpath)
    if (svgSubpathHasArea(closed)) subpaths.push(closed)
    activeSubpath = null
  }
  const addCommand = (nextCommand: SvgShapeCommand) => {
    ensureSubpath().commands.push(nextCommand)
    if (nextCommand.kind !== 'close') current = nextCommand.to
  }
  const resetControlPoints = () => {
    previousCubicControl = null
    previousQuadraticControl = null
  }

  while (index < tokens.length) {
    if (isSvgPathCommand(tokens[index])) {
      command = tokens[index]
      index += 1
    }
    if (!command) return null

    const relative = command === command.toLowerCase()
    switch (command.toUpperCase()) {
      case 'M': {
        const x = readNumber()
        const y = readNumber()
        if (x === null || y === null) return null
        finishSubpath()
        current = toPoint(x, y, relative)
        activeSubpath = { start: current, commands: [] }
        resetControlPoints()
        previousCommand = 'M'
        command = relative ? 'l' : 'L'
        break
      }
      case 'L': {
        while (hasNumber()) {
          const x = readNumber()
          const y = readNumber()
          if (x === null || y === null) return null
          addCommand({ kind: 'line', to: toPoint(x, y, relative) })
        }
        resetControlPoints()
        previousCommand = 'L'
        break
      }
      case 'H': {
        while (hasNumber()) {
          const x = readNumber()
          if (x === null) return null
          addCommand({ kind: 'line', to: { x: relative ? current.x + x : x, y: current.y } })
        }
        resetControlPoints()
        previousCommand = 'H'
        break
      }
      case 'V': {
        while (hasNumber()) {
          const y = readNumber()
          if (y === null) return null
          addCommand({ kind: 'line', to: { x: current.x, y: relative ? current.y + y : y } })
        }
        resetControlPoints()
        previousCommand = 'V'
        break
      }
      case 'C': {
        while (hasNumber()) {
          const x1 = readNumber()
          const y1 = readNumber()
          const x2 = readNumber()
          const y2 = readNumber()
          const x = readNumber()
          const y = readNumber()
          if (x1 === null || y1 === null || x2 === null || y2 === null || x === null || y === null) return null
          const control1 = toPoint(x1, y1, relative)
          const control2 = toPoint(x2, y2, relative)
          const to = toPoint(x, y, relative)
          addCommand({ kind: 'curve', to, control1, control2 })
          previousCubicControl = control2
          previousQuadraticControl = null
        }
        previousCommand = 'C'
        break
      }
      case 'S': {
        while (hasNumber()) {
          const x2 = readNumber()
          const y2 = readNumber()
          const x = readNumber()
          const y = readNumber()
          if (x2 === null || y2 === null || x === null || y === null) return null
          const control1: Point = previousCubicControl && ['C', 'S'].includes(previousCommand)
            ? { x: current.x * 2 - previousCubicControl.x, y: current.y * 2 - previousCubicControl.y }
            : current
          const control2 = toPoint(x2, y2, relative)
          const to = toPoint(x, y, relative)
          addCommand({ kind: 'curve', to, control1, control2 })
          previousCubicControl = control2
          previousQuadraticControl = null
        }
        previousCommand = 'S'
        break
      }
      case 'Q': {
        while (hasNumber()) {
          const x1 = readNumber()
          const y1 = readNumber()
          const x = readNumber()
          const y = readNumber()
          if (x1 === null || y1 === null || x === null || y === null) return null
          const control1 = toPoint(x1, y1, relative)
          const to = toPoint(x, y, relative)
          addCommand({ kind: 'curve', to, control1 })
          previousQuadraticControl = control1
          previousCubicControl = null
        }
        previousCommand = 'Q'
        break
      }
      case 'T': {
        while (hasNumber()) {
          const x = readNumber()
          const y = readNumber()
          if (x === null || y === null) return null
          const control1: Point = previousQuadraticControl && ['Q', 'T'].includes(previousCommand)
            ? { x: current.x * 2 - previousQuadraticControl.x, y: current.y * 2 - previousQuadraticControl.y }
            : current
          const to = toPoint(x, y, relative)
          addCommand({ kind: 'curve', to, control1 })
          previousQuadraticControl = control1
          previousCubicControl = null
        }
        previousCommand = 'T'
        break
      }
      case 'A': {
        while (hasNumber()) {
          const rx = readNumber()
          const ry = readNumber()
          const rotation = readNumber()
          const largeArc = readNumber()
          const sweep = readNumber()
          const x = readNumber()
          const y = readNumber()
          if (
            rx === null || ry === null || rotation === null ||
            largeArc === null || sweep === null || x === null || y === null
          ) return null
          const to = toPoint(x, y, relative)
          const arcCommands = svgArcToCubicCurves(current, rx, ry, rotation, largeArc !== 0, sweep !== 0, to)
          arcCommands.forEach(addCommand)
          resetControlPoints()
        }
        previousCommand = 'A'
        break
      }
      case 'Z': {
        if (!activeSubpath) return null
        activeSubpath.commands.push({ kind: 'close' })
        current = activeSubpath.start
        finishSubpath()
        resetControlPoints()
        previousCommand = 'Z'
        command = ''
        break
      }
      default:
        return null
    }
  }

  finishSubpath()
  return subpaths
}
