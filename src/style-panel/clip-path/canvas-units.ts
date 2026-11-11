// consumer: ClipPath view — CSS unit ↔ canvas percent conversion (needs a live canvas element).
import { formatCssCoordinateValueForPreview, previewCssCoordinateToken, previewUnitPx } from './preview'
import {
  type CornerRadius,
  CORNERS,
  type CssCoordinatePoint,
  type CssCoordinateValue,
  type CssUnitValue,
  formatCssUnitValue,
  type InsetShape,
  isCssUnitValue,
  type Point,
  type RawEditableClipPath,
} from './css'
import {
  type HandleTarget,
  insetBox,
} from './pointer'
import {
  type CssUnitPoint,
} from './view-types'

/** True when keyboard focus sits in an open option list (the preset Select),
    whose arrow keys must not also nudge the selected handle. */
export function isInListbox(target: EventTarget | null) {
  return target instanceof Element && Boolean(target.closest('[role="listbox"]'))
}

export function cssUnitPx(unit: string, axis: 'x' | 'y', canvas: HTMLElement) {
  const rect = canvas.getBoundingClientRect()
  return previewUnitPx(unit, axis, { width: rect.width, height: rect.height })
}

export function cssUnitValueToCanvasPercent(value: CssUnitValue, axis: 'x' | 'y', canvas: HTMLElement) {
  const rect = canvas.getBoundingClientRect()
  const axisSize = axis === 'x' ? rect.width : rect.height
  if (axisSize <= 0) return value.value
  return (value.value * cssUnitPx(value.unit, axis, canvas) / axisSize) * 100
}

export function canvasPercentToCssUnitValue(percent: number, axis: 'x' | 'y', unit: string, canvas: HTMLElement): CssUnitValue {
  const rect = canvas.getBoundingClientRect()
  const axisSize = axis === 'x' ? rect.width : rect.height
  const unitPx = cssUnitPx(unit, axis, canvas)
  const value = unitPx > 0 ? (percent / 100) * axisSize / unitPx : percent
  return { value, unit }
}

export function cssUnitValueToken(value: CssUnitValue) {
  return formatCssUnitValue(value)
}

export function cssUnitCalcToken(a: CssUnitValue, operator: '+' | '-', b: CssUnitValue) {
  return `calc(${cssUnitValueToken(a)} ${operator} ${cssUnitValueToken(b)})`
}

export function insetRadiusToCanvas(shape: InsetShape, radius: CornerRadius): CornerRadius {
  const { width, height } = insetBox(shape)
  return {
    x: Math.max(0, (radius.x / 100) * width),
    y: Math.max(0, (radius.y / 100) * height),
  }
}

export function expandCssUnitValues(values: CssUnitValue[], fallback: CssUnitValue = { value: 0, unit: '%' }): [CssUnitValue, CssUnitValue, CssUnitValue, CssUnitValue] {
  const first = values[0] || fallback
  return [
    first,
    values[1] || first,
    values[2] || first,
    values[3] || values[1] || first,
  ]
}

export function cssUnitPointToCanvasPoint(point: CssUnitPoint, canvas: HTMLElement): Point {
  return {
    x: cssUnitValueToCanvasPercent(point.x, 'x', canvas),
    y: cssUnitValueToCanvasPercent(point.y, 'y', canvas),
  }
}

export function cssCoordinateExpressionToCanvasPercent(expression: string, axis: 'x' | 'y', canvas: HTMLElement) {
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

export function cssCoordinateValueToCanvasPercent(value: CssCoordinateValue, axis: 'x' | 'y', canvas: HTMLElement) {
  return isCssUnitValue(value)
    ? cssUnitValueToCanvasPercent(value, axis, canvas)
    : cssCoordinateExpressionToCanvasPercent(value.expression, axis, canvas)
}

export function cssCoordinatePointToCanvasPoint(point: CssCoordinatePoint, canvas: HTMLElement): Point | null {
  const x = cssCoordinateValueToCanvasPercent(point.x, 'x', canvas)
  const y = cssCoordinateValueToCanvasPercent(point.y, 'y', canvas)
  return x === null || y === null ? null : { x, y }
}

export function partialCssCoordinatePointToCanvasPoint(point: CssCoordinatePoint, canvas: HTMLElement): Point | null {
  const x = cssCoordinateValueToCanvasPercent(point.x, 'x', canvas)
  const y = cssCoordinateValueToCanvasPercent(point.y, 'y', canvas)
  if (x === null && y === null) return null
  return {
    x: x ?? 0,
    y: y ?? 0,
  }
}

export function rawInsetBox(shape: Extract<RawEditableClipPath, { kind: 'inset' }>, canvas: HTMLElement) {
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

export function rawEditableHandlePoint(editable: RawEditableClipPath, handle: HandleTarget, canvas: HTMLElement): Point | null {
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

export function rawEditableHandleCssPoint(editable: RawEditableClipPath, handle: HandleTarget): { x: string; y: string } | null {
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

