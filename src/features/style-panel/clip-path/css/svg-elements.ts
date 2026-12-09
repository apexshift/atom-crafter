// consumer: ClipPath view (contour simplify) and the clip-path svg modules — one SVG element → contour or subpaths.

import {
  type Point,
  SVG_ARC_KAPPA,
  SVG_POINT_EPSILON,
  type SvgShapeSubpath,
  type SvgViewBox,
} from './types'
import {
  svgShapeCommandPoints,
} from './svg-geometry'

export function parseSvgNumber(value: string | null | undefined) {
  if (!value) return null
  const match = value.trim().match(/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/i)
  if (!match) return null
  const parsed = Number(match[0])
  return Number.isFinite(parsed) ? parsed : null
}

export function parseSvgNumberList(value: string | null | undefined) {
  if (!value) return []
  return Array.from(value.matchAll(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi), (match) => Number(match[0]))
    .filter(Number.isFinite)
}

export function extractSvgMarkup(value: string) {
  return value.match(/<svg\b[\s\S]*<\/svg>/i)?.[0] || null
}

export function svgTagName(element: Element) {
  return element.tagName.toLowerCase()
}

export function svgStyleValue(element: Element, property: string) {
  const style = element.getAttribute('style')
  if (!style) return null

  const match = style.match(new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`, 'i'))
  return match?.[1].trim() || null
}

export function inheritedSvgAttribute(element: Element, attribute: string) {
  let current: Element | null = element
  while (current) {
    const styleValue = svgStyleValue(current, attribute)
    if (styleValue) return styleValue

    const value = current.getAttribute(attribute)
    if (value !== null) return value

    current = current.parentElement
  }

  return null
}

export function isRenderableSvgElement(element: Element) {
  const display = inheritedSvgAttribute(element, 'display')?.trim().toLowerCase()
  const visibility = inheritedSvgAttribute(element, 'visibility')?.trim().toLowerCase()
  const fill = inheritedSvgAttribute(element, 'fill')?.trim().toLowerCase()
  const opacity = inheritedSvgAttribute(element, 'opacity')?.trim()
  const fillOpacity = inheritedSvgAttribute(element, 'fill-opacity')?.trim()

  return display !== 'none' &&
    visibility !== 'hidden' &&
    visibility !== 'collapse' &&
    fill !== 'none' &&
    opacity !== '0' &&
    fillOpacity !== '0'
}

export function isInsideSkippedSvgElement(element: Element) {
  let current = element.parentElement
  while (current) {
    const tagName = svgTagName(current)
    if (tagName === 'defs' || tagName === 'clippath' || tagName === 'mask' || tagName === 'pattern' || tagName === 'symbol') {
      return true
    }
    current = current.parentElement
  }

  return false
}

export function hasSvgTransform(element: Element) {
  let current: Element | null = element
  while (current && svgTagName(current) !== 'svg') {
    const transform = current.getAttribute('transform')
    if (transform && transform.trim()) return true
    current = current.parentElement
  }

  return false
}

export function parseSvgViewBox(svg: Element, contours: Point[][]): SvgViewBox | null {
  const viewBoxValues = parseSvgNumberList(svg.getAttribute('viewBox'))
  if (viewBoxValues.length === 4 && viewBoxValues[2] > 0 && viewBoxValues[3] > 0) {
    return { x: viewBoxValues[0], y: viewBoxValues[1], width: viewBoxValues[2], height: viewBoxValues[3] }
  }

  const width = parseSvgNumber(svg.getAttribute('width'))
  const height = parseSvgNumber(svg.getAttribute('height'))
  if (width !== null && height !== null && width > 0 && height > 0) {
    return { x: 0, y: 0, width, height }
  }

  const points = contours.flat()
  if (!points.length) return null

  const minX = Math.min(...points.map((point) => point.x))
  const maxX = Math.max(...points.map((point) => point.x))
  const minY = Math.min(...points.map((point) => point.y))
  const maxY = Math.max(...points.map((point) => point.y))
  if (maxX <= minX || maxY <= minY) return null

  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

export function svgPointsAlmostEqual(a: Point, b: Point) {
  return Math.abs(a.x - b.x) < SVG_POINT_EPSILON && Math.abs(a.y - b.y) < SVG_POINT_EPSILON
}

export function isSvgPointCollinear(a: Point, b: Point, c: Point) {
  const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  return Math.abs(area) < SVG_POINT_EPSILON
}

export function simplifySvgContour(points: Point[]) {
  const withoutDuplicates = points.reduce<Point[]>((unique, point) => {
    const previous = unique[unique.length - 1]
    if (!previous || !svgPointsAlmostEqual(previous, point)) unique.push(point)
    return unique
  }, [])

  if (withoutDuplicates.length > 1 && svgPointsAlmostEqual(withoutDuplicates[0], withoutDuplicates[withoutDuplicates.length - 1])) {
    withoutDuplicates.pop()
  }

  let simplified = withoutDuplicates
  let changed = true
  while (changed && simplified.length >= 3) {
    changed = false
    simplified = simplified.filter((point, index, list) => {
      const previous = list[(index - 1 + list.length) % list.length]
      const next = list[(index + 1) % list.length]
      const keep = !isSvgPointCollinear(previous, point, next)
      if (!keep) changed = true
      return keep
    })
  }

  return simplified.length >= 3 ? simplified : []
}

export function parseSvgPoints(value: string | null | undefined) {
  const values = parseSvgNumberList(value)
  if (values.length < 6 || values.length % 2 !== 0) return null

  const points: Point[] = []
  for (let index = 0; index < values.length; index += 2) {
    points.push({ x: values[index], y: values[index + 1] })
  }

  return simplifySvgContour(points)
}

export function parseClosedSvgPolyline(value: string | null | undefined) {
  const values = parseSvgNumberList(value)
  if (values.length < 8 || values.length % 2 !== 0) return null

  const points: Point[] = []
  for (let index = 0; index < values.length; index += 2) {
    points.push({ x: values[index], y: values[index + 1] })
  }
  if (!svgPointsAlmostEqual(points[0], points[points.length - 1])) return null

  return simplifySvgContour(points)
}

export function parseSvgRect(element: Element) {
  const rx = parseSvgNumber(element.getAttribute('rx')) || 0
  const ry = parseSvgNumber(element.getAttribute('ry')) || 0
  if (rx > 0 || ry > 0) return null

  const x = parseSvgNumber(element.getAttribute('x')) || 0
  const y = parseSvgNumber(element.getAttribute('y')) || 0
  const width = parseSvgNumber(element.getAttribute('width'))
  const height = parseSvgNumber(element.getAttribute('height'))
  if (width === null || height === null || width <= 0 || height <= 0) return []

  return [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height },
  ]
}

export function svgSubpathHasArea(subpath: SvgShapeSubpath) {
  const points = [
    subpath.start,
    ...subpath.commands.flatMap(svgShapeCommandPoints),
  ]
  if (points.length < 3) return false

  const minX = Math.min(...points.map((point) => point.x))
  const maxX = Math.max(...points.map((point) => point.x))
  const minY = Math.min(...points.map((point) => point.y))
  const maxY = Math.max(...points.map((point) => point.y))
  return maxX - minX > SVG_POINT_EPSILON && maxY - minY > SVG_POINT_EPSILON
}

export function closeSvgSubpath(subpath: SvgShapeSubpath) {
  const lastCommand = subpath.commands[subpath.commands.length - 1]
  return lastCommand?.kind === 'close'
    ? subpath
    : { ...subpath, commands: [...subpath.commands, { kind: 'close' as const }] }
}

export function parseSvgRectShape(element: Element) {
  const x = parseSvgNumber(element.getAttribute('x')) || 0
  const y = parseSvgNumber(element.getAttribute('y')) || 0
  const width = parseSvgNumber(element.getAttribute('width'))
  const height = parseSvgNumber(element.getAttribute('height'))
  if (width === null || height === null || width <= 0 || height <= 0) return []

  const rawRx = parseSvgNumber(element.getAttribute('rx'))
  const rawRy = parseSvgNumber(element.getAttribute('ry'))
  const rx = Math.min(width / 2, Math.max(0, rawRx ?? rawRy ?? 0))
  const ry = Math.min(height / 2, Math.max(0, rawRy ?? rawRx ?? 0))
  const right = x + width
  const bottom = y + height

  if (rx <= SVG_POINT_EPSILON || ry <= SVG_POINT_EPSILON) {
    return [{
      start: { x, y },
      commands: [
        { kind: 'line' as const, to: { x: right, y } },
        { kind: 'line' as const, to: { x: right, y: bottom } },
        { kind: 'line' as const, to: { x, y: bottom } },
        { kind: 'close' as const },
      ],
    }]
  }

  const kx = rx * SVG_ARC_KAPPA
  const ky = ry * SVG_ARC_KAPPA
  return [{
    start: { x: x + rx, y },
    commands: [
      { kind: 'line' as const, to: { x: right - rx, y } },
      {
        kind: 'curve' as const,
        to: { x: right, y: y + ry },
        control1: { x: right - rx + kx, y },
        control2: { x: right, y: y + ry - ky },
      },
      { kind: 'line' as const, to: { x: right, y: bottom - ry } },
      {
        kind: 'curve' as const,
        to: { x: right - rx, y: bottom },
        control1: { x: right, y: bottom - ry + ky },
        control2: { x: right - rx + kx, y: bottom },
      },
      { kind: 'line' as const, to: { x: x + rx, y: bottom } },
      {
        kind: 'curve' as const,
        to: { x, y: bottom - ry },
        control1: { x: x + rx - kx, y: bottom },
        control2: { x, y: bottom - ry + ky },
      },
      { kind: 'line' as const, to: { x, y: y + ry } },
      {
        kind: 'curve' as const,
        to: { x: x + rx, y },
        control1: { x, y: y + ry - ky },
        control2: { x: x + rx - kx, y },
      },
      { kind: 'close' as const },
    ],
  }]
}

export function parseSvgEllipseShape(cx: number, cy: number, rx: number, ry: number) {
  if (rx <= 0 || ry <= 0) return []

  const kx = rx * SVG_ARC_KAPPA
  const ky = ry * SVG_ARC_KAPPA
  return [{
    start: { x: cx + rx, y: cy },
    commands: [
      {
        kind: 'curve' as const,
        to: { x: cx, y: cy + ry },
        control1: { x: cx + rx, y: cy + ky },
        control2: { x: cx + kx, y: cy + ry },
      },
      {
        kind: 'curve' as const,
        to: { x: cx - rx, y: cy },
        control1: { x: cx - kx, y: cy + ry },
        control2: { x: cx - rx, y: cy + ky },
      },
      {
        kind: 'curve' as const,
        to: { x: cx, y: cy - ry },
        control1: { x: cx - rx, y: cy - ky },
        control2: { x: cx - kx, y: cy - ry },
      },
      {
        kind: 'curve' as const,
        to: { x: cx + rx, y: cy },
        control1: { x: cx + kx, y: cy - ry },
        control2: { x: cx + rx, y: cy - ky },
      },
      { kind: 'close' as const },
    ],
  }]
}

export function parseSvgCircleShape(element: Element) {
  const cx = parseSvgNumber(element.getAttribute('cx')) || 0
  const cy = parseSvgNumber(element.getAttribute('cy')) || 0
  const r = parseSvgNumber(element.getAttribute('r')) || 0
  return parseSvgEllipseShape(cx, cy, r, r)
}

export function parseSvgEllipseElementShape(element: Element) {
  const cx = parseSvgNumber(element.getAttribute('cx')) || 0
  const cy = parseSvgNumber(element.getAttribute('cy')) || 0
  const rx = parseSvgNumber(element.getAttribute('rx')) || 0
  const ry = parseSvgNumber(element.getAttribute('ry')) || 0
  return parseSvgEllipseShape(cx, cy, rx, ry)
}

export function parseSvgPolygonShape(element: Element, requireClosed = true) {
  const values = parseSvgNumberList(element.getAttribute('points'))
  if (values.length < 6 || values.length % 2 !== 0) return null

  const points: Point[] = []
  for (let index = 0; index < values.length; index += 2) {
    points.push({ x: values[index], y: values[index + 1] })
  }
  if (requireClosed && points.length >= 2 && !svgPointsAlmostEqual(points[0], points[points.length - 1])) return null

  const simplified = simplifySvgContour(points)
  const [start, ...rest] = simplified
  if (!start || rest.length < 2) return []

  return [{
    start,
    commands: [
      ...rest.map((point) => ({ kind: 'line' as const, to: point })),
      { kind: 'close' as const },
    ],
  }]
}

export function isSvgPathCommand(token: string) {
  return /^[a-z]$/i.test(token)
}

export function parseSimpleSvgPath(element: Element) {
  const d = element.getAttribute('d')
  const tokens = d?.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g)
  if (!tokens?.length) return null

  let index = 0
  let command = ''
  let current: Point = { x: 0, y: 0 }
  let start: Point | null = null
  let closed = false
  const points: Point[] = []

  const hasNumber = () => index < tokens.length && !isSvgPathCommand(tokens[index])
  const readNumber = () => {
    if (!hasNumber()) return null
    const value = Number(tokens[index])
    index += 1
    return Number.isFinite(value) ? value : null
  }
  const lineTo = (point: Point) => {
    current = point
    points.push(point)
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
        if (points.length) return null
        const x = readNumber()
        const y = readNumber()
        if (x === null || y === null) return null
        current = relative ? { x: current.x + x, y: current.y + y } : { x, y }
        start = current
        points.push(current)
        command = relative ? 'l' : 'L'
        closed = false
        break
      }
      case 'L': {
        while (hasNumber()) {
          const x = readNumber()
          const y = readNumber()
          if (x === null || y === null) return null
          lineTo(relative ? { x: current.x + x, y: current.y + y } : { x, y })
        }
        break
      }
      case 'H': {
        while (hasNumber()) {
          const x = readNumber()
          if (x === null) return null
          lineTo({ x: relative ? current.x + x : x, y: current.y })
        }
        break
      }
      case 'V': {
        while (hasNumber()) {
          const y = readNumber()
          if (y === null) return null
          lineTo({ x: current.x, y: relative ? current.y + y : y })
        }
        break
      }
      case 'Z': {
        if (!start) return null
        current = start
        closed = true
        command = ''
        break
      }
      default:
        return null
    }
  }

  if (!closed && points.length > 1 && !svgPointsAlmostEqual(points[0], points[points.length - 1])) {
    return null
  }

  return simplifySvgContour(points)
}
