// consumer: ClipPath view — pasted SVG markup → shape() or polygon.

import {
  DEFAULT_SHAPE_SCALE_OPTIONS,
  type Point,
  type PolygonShape,
  type ShapeFitMode,
  type ShapeFunctionShape,
  type ShapeScaleOptions,
  SVG_PARSE_CELL_LIMIT,
  SVG_POINT_EPSILON,
  type SvgBoundaryEdge,
  type SvgClipPathOutline,
  type SvgLoopPair,
  type SvgLoopPoint,
  type SvgShapeSubpath,
  type SvgViewBox,
} from './types'
import {
  distanceSquared,
  formatPathDataFromSubpaths,
  formatShapeValueFromCssSubpaths,
} from './format'
import {
  containShapeSubpathsToCss,
  fitShapeSubpathsToPercentBox,
  shapeFromSvgSubpaths,
  svgShapeBoundsFromViewBox,
  svgShapeSubpathPoints,
} from './svg-geometry'
import {
  extractSvgMarkup,
  hasSvgTransform,
  inheritedSvgAttribute,
  isInsideSkippedSvgElement,
  isRenderableSvgElement,
  parseClosedSvgPolyline,
  parseSimpleSvgPath,
  parseSvgCircleShape,
  parseSvgEllipseElementShape,
  parseSvgPoints,
  parseSvgPolygonShape,
  parseSvgRect,
  parseSvgRectShape,
  parseSvgViewBox,
  simplifySvgContour,
  svgTagName,
} from './svg-elements'
import {
  parseSvgPathShape,
} from './svg-path'

export function isAxisAlignedSvgContour(points: Point[]) {
  return points.every((point, index) => {
    const next = points[(index + 1) % points.length]
    return Math.abs(point.x - next.x) < SVG_POINT_EPSILON || Math.abs(point.y - next.y) < SVG_POINT_EPSILON
  })
}

export function polygonArea(points: Point[]) {
  return points.reduce((area, point, index) => {
    const next = points[(index + 1) % points.length]
    return area + point.x * next.y - next.x * point.y
  }, 0) / 2
}

export function pointInsidePolygon(point: Point, polygon: Point[]) {
  let inside = false
  for (let index = 0, previousIndex = polygon.length - 1; index < polygon.length; previousIndex = index, index += 1) {
    const current = polygon[index]
    const previous = polygon[previousIndex]
    const crossesY = current.y > point.y !== previous.y > point.y
    if (!crossesY) continue

    const x = ((previous.x - current.x) * (point.y - current.y)) / (previous.y - current.y) + current.x
    if (point.x < x) inside = !inside
  }

  return inside
}

export function sortedUniqueSvgValues(values: number[]) {
  return [...new Set(values.map((value) => Math.round(value * 100000) / 100000))]
    .sort((a, b) => a - b)
}

export function svgGridPointKey(point: Point) {
  return `${point.x},${point.y}`
}

export function traceSvgBoundary(edges: SvgBoundaryEdge[]) {
  const outgoing = new Map<string, SvgBoundaryEdge[]>()
  edges.forEach((edge) => {
    outgoing.set(edge.from, [...(outgoing.get(edge.from) || []), edge])
  })

  const unused = new Set(edges)
  const loops: Point[][] = []

  while (unused.size) {
    // eslint-disable-next-line local/no-unvalidated-assertion
    let edge = unused.values().next().value as SvgBoundaryEdge | undefined
    if (!edge) break

    const startKey = edge.from
    const loop: Point[] = [edge.fromPoint]

    while (edge) {
      unused.delete(edge)
      loop.push(edge.toPoint)
      if (edge.to === startKey) break

      edge = (outgoing.get(edge.to) || []).find((candidate) => unused.has(candidate))
      if (!edge) return null
    }

    const simplified = simplifySvgContour(loop)
    if (simplified.length >= 3 && Math.abs(polygonArea(simplified)) > SVG_POINT_EPSILON) {
      loops.push(simplified)
    }
  }

  return loops
}

export function svgContourBounds(points: Point[]) {
  return {
    minX: Math.min(...points.map((point) => point.x)),
    minY: Math.min(...points.map((point) => point.y)),
  }
}

export function rotateClosedSvgContour(points: Point[], startIndex: number) {
  const rotated = [
    ...points.slice(startIndex),
    ...points.slice(0, startIndex),
  ]
  return [...rotated, rotated[0]]
}

export function closestSvgLoopPair(source: Point[], targets: Point[][]): SvgLoopPair | null {
  let best: SvgLoopPair | null = null

  for (let sourceIndex = 0; sourceIndex < source.length; sourceIndex += 1) {
    const sourcePoint = source[sourceIndex]
    for (let targetLoopIndex = 0; targetLoopIndex < targets.length; targetLoopIndex += 1) {
      const target = targets[targetLoopIndex]
      for (let targetIndex = 0; targetIndex < target.length; targetIndex += 1) {
        const targetPoint = target[targetIndex]
        const distance = distanceSquared(sourcePoint, targetPoint)
        if (!best || distance < best.distance) {
          best = { sourceIndex, targetLoopIndex, targetIndex, distance }
        }
      }
    }
  }

  return best
}

export function closestSvgPointToLoop(point: Point, targets: Point[][]): SvgLoopPoint | null {
  let best: SvgLoopPoint | null = null

  for (let targetLoopIndex = 0; targetLoopIndex < targets.length; targetLoopIndex += 1) {
    const target = targets[targetLoopIndex]
    for (let targetIndex = 0; targetIndex < target.length; targetIndex += 1) {
      const targetPoint = target[targetIndex]
      const distance = distanceSquared(point, targetPoint)
      if (!best || distance < best.distance) {
        best = { targetLoopIndex, targetIndex, distance }
      }
    }
  }

  return best
}

export function connectSvgBoundaryLoops(loops: Point[][]) {
  if (!loops.length) return null
  if (loops.length === 1) return loops[0]

  const sortedLoops = [...loops].sort((a, b) => {
    const boundsA = svgContourBounds(a)
    const boundsB = svgContourBounds(b)
    return boundsA.minY - boundsB.minY || boundsA.minX - boundsB.minX
  })
  const [firstLoop, ...restLoops] = sortedLoops
  const firstBridge = closestSvgLoopPair(firstLoop, restLoops)
  if (!firstBridge) return null

  const connected = rotateClosedSvgContour(firstLoop, firstBridge.sourceIndex)
  let currentLoop = restLoops[firstBridge.targetLoopIndex]
  let currentIndex = firstBridge.targetIndex
  restLoops.splice(firstBridge.targetLoopIndex, 1)

  while (currentLoop) {
    connected.push(...rotateClosedSvgContour(currentLoop, currentIndex))
    if (!restLoops.length) break

    const currentPoint = currentLoop[currentIndex]
    const nextBridge = closestSvgPointToLoop(currentPoint, restLoops)
    if (!nextBridge) return null

    currentLoop = restLoops[nextBridge.targetLoopIndex]
    currentIndex = nextBridge.targetIndex
    restLoops.splice(nextBridge.targetLoopIndex, 1)
  }

  return connected
}

export function unionAxisAlignedSvgContours(contours: Point[][]): SvgClipPathOutline | null {
  const xs = sortedUniqueSvgValues(contours.flatMap((contour) => contour.map((point) => point.x)))
  const ys = sortedUniqueSvgValues(contours.flatMap((contour) => contour.map((point) => point.y)))
  if (xs.length < 2 || ys.length < 2) return null
  if ((xs.length - 1) * (ys.length - 1) > SVG_PARSE_CELL_LIMIT) return null

  const filled = new Set<string>()
  const cellKey = (xIndex: number, yIndex: number) => `${xIndex}:${yIndex}`
  const isFilled = (xIndex: number, yIndex: number) => filled.has(cellKey(xIndex, yIndex))

  for (let xIndex = 0; xIndex < xs.length - 1; xIndex += 1) {
    for (let yIndex = 0; yIndex < ys.length - 1; yIndex += 1) {
      const center = {
        x: (xs[xIndex] + xs[xIndex + 1]) / 2,
        y: (ys[yIndex] + ys[yIndex + 1]) / 2,
      }
      if (contours.some((contour) => pointInsidePolygon(center, contour))) {
        filled.add(cellKey(xIndex, yIndex))
      }
    }
  }

  if (!filled.size) return null

  const edges: SvgBoundaryEdge[] = []
  const addEdge = (fromPoint: Point, toPoint: Point) => {
    edges.push({
      from: svgGridPointKey(fromPoint),
      to: svgGridPointKey(toPoint),
      fromPoint,
      toPoint,
    })
  }

  for (let xIndex = 0; xIndex < xs.length - 1; xIndex += 1) {
    for (let yIndex = 0; yIndex < ys.length - 1; yIndex += 1) {
      if (!isFilled(xIndex, yIndex)) continue

      const topLeft = { x: xs[xIndex], y: ys[yIndex] }
      const topRight = { x: xs[xIndex + 1], y: ys[yIndex] }
      const bottomRight = { x: xs[xIndex + 1], y: ys[yIndex + 1] }
      const bottomLeft = { x: xs[xIndex], y: ys[yIndex + 1] }

      if (!isFilled(xIndex, yIndex - 1)) addEdge(topLeft, topRight)
      if (!isFilled(xIndex + 1, yIndex)) addEdge(topRight, bottomRight)
      if (!isFilled(xIndex, yIndex + 1)) addEdge(bottomRight, bottomLeft)
      if (!isFilled(xIndex - 1, yIndex)) addEdge(bottomLeft, topLeft)
    }
  }

  const loops = traceSvgBoundary(edges)
  if (!loops) return null

  const connectedPoints = connectSvgBoundaryLoops(loops)
  return connectedPoints ? { points: connectedPoints, loops } : null
}

export function parseSvgElementContour(element: Element) {
  const tagName = svgTagName(element)
  if (tagName === 'rect') return parseSvgRect(element)
  if (tagName === 'polygon') return parseSvgPoints(element.getAttribute('points'))
  if (tagName === 'polyline') return parseClosedSvgPolyline(element.getAttribute('points'))
  if (tagName === 'path') return parseSimpleSvgPath(element)
  return null
}

export function parseSvgElementShape(element: Element) {
  const tagName = svgTagName(element)
  if (tagName === 'rect') return parseSvgRectShape(element)
  if (tagName === 'circle') return parseSvgCircleShape(element)
  if (tagName === 'ellipse') return parseSvgEllipseElementShape(element)
  if (tagName === 'polygon') return parseSvgPolygonShape(element, false)
  if (tagName === 'polyline') return parseSvgPolygonShape(element, true)
  if (tagName === 'path') return parseSvgPathShape(element)
  return null
}

export function svgShapeFillRule(svg: Element, elements: Element[]): ShapeFunctionShape['fillRule'] | undefined {
  const values = [svg, ...elements].map((element) => (
    inheritedSvgAttribute(element, 'fill-rule') || inheritedSvgAttribute(element, 'clip-rule')
  ))
  return values.some((value) => value?.trim().toLowerCase() === 'evenodd') ? 'evenodd' : undefined
}

export function normalizeSvgContourToPercent(points: Point[], viewBox: SvgViewBox) {
  const normalized = points.map((point) => ({
    x: ((point.x - viewBox.x) / viewBox.width) * 100,
    y: ((point.y - viewBox.y) / viewBox.height) * 100,
  }))

  return normalized.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)) && normalized.length >= 3
    ? normalized
    : null
}

export function parseSvgDocument(value: string) {
  const markup = extractSvgMarkup(value)
  if (!markup || typeof DOMParser === 'undefined') return null

  const document = new DOMParser().parseFromString(markup, 'image/svg+xml')
  if (document.querySelector('parsererror')) return null

  const svg = svgTagName(document.documentElement) === 'svg'
    ? document.documentElement
    : document.querySelector('svg')
  return svg ? { document, svg } : null
}

export function parseSvgClipPathOutline(value: string): SvgClipPathOutline | null {
  const parsedDocument = parseSvgDocument(value)
  if (!parsedDocument) return null
  const { svg } = parsedDocument

  const supportedElements = Array.from(svg.querySelectorAll('rect, polygon, polyline, path'))
  const unsupportedElements = Array.from(svg.querySelectorAll('circle, ellipse, line'))
    .filter((element) => !isInsideSkippedSvgElement(element) && isRenderableSvgElement(element))
  if (unsupportedElements.length) return null

  const contours: Point[][] = []
  for (const element of supportedElements) {
    if (isInsideSkippedSvgElement(element) || !isRenderableSvgElement(element)) continue
    if (hasSvgTransform(element)) return null

    const contour = parseSvgElementContour(element)
    if (contour === null) return null
    if (contour.length >= 3) contours.push(simplifySvgContour(contour))
  }

  if (!contours.length) return null

  const outline = contours.length === 1
    ? { points: contours[0], loops: [contours[0]] }
    : contours.every(isAxisAlignedSvgContour)
      ? unionAxisAlignedSvgContours(contours)
      : null
  if (!outline?.points.length) return null

  const viewBox = parseSvgViewBox(svg, contours)
  if (!viewBox) return null

  const points = normalizeSvgContourToPercent(outline.points, viewBox)
  const loops = outline.loops
    .map((loop) => normalizeSvgContourToPercent(loop, viewBox))
    .filter((loop): loop is Point[] => Boolean(loop?.length))
  return points && loops.length ? { points, loops } : null
}

export function parseSvgClipPathShape(
  value: string,
  fitMode: ShapeFitMode = 'stretch',
  options: ShapeScaleOptions = DEFAULT_SHAPE_SCALE_OPTIONS,
): ShapeFunctionShape | null {
  const parsedDocument = parseSvgDocument(value)
  if (!parsedDocument) return null
  const { svg } = parsedDocument

  const supportedElements = Array.from(svg.querySelectorAll('rect, circle, ellipse, polygon, polyline, path'))
  const unsupportedElements = Array.from(svg.querySelectorAll('image, text, use, line'))
    .filter((element) => !isInsideSkippedSvgElement(element) && isRenderableSvgElement(element))
  if (unsupportedElements.length) return null

  const renderedElements: Element[] = []
  const subpaths: SvgShapeSubpath[] = []
  for (const element of supportedElements) {
    if (isInsideSkippedSvgElement(element) || !isRenderableSvgElement(element)) continue
    if (hasSvgTransform(element)) return null

    const elementSubpaths = parseSvgElementShape(element)
    if (elementSubpaths === null) return null
    if (elementSubpaths.length) {
      renderedElements.push(element)
      subpaths.push(...elementSubpaths)
    }
  }

  const viewBox = parseSvgViewBox(svg, [svgShapeSubpathPoints(subpaths)])
  const viewBoxBounds = viewBox ? svgShapeBoundsFromViewBox(viewBox) : null
  const fitted = fitShapeSubpathsToPercentBox(subpaths, viewBoxBounds)
  if (!fitted) return null

  const fillRule = svgShapeFillRule(svg, renderedElements)
  if (fitMode === 'contain') {
    const contained = containShapeSubpathsToCss(subpaths, viewBoxBounds, options)
    return contained
      ? {
          kind: 'shape',
          value: formatShapeValueFromCssSubpaths(contained),
          fillRule,
          pathData: formatPathDataFromSubpaths(fitted),
        }
      : null
  }

  return shapeFromSvgSubpaths(fitted, fillRule)
}

export function parseSvgClipPathPolygon(value: string): PolygonShape | null {
  const outline = parseSvgClipPathOutline(value)
  return outline ? { kind: 'polygon', points: outline.points } : null
}
