// consumer: ClipPath view — drag + keyboard pointer machine (canvas-aware).
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import {
  canvasPercentToCssUnitValue,
  cssUnitCalcToken,
  cssUnitPx,
  cssUnitValueToCanvasPercent,
  cssUnitValueToken,
  expandCssUnitValues,
  insetRadiusToCanvas,
  rawEditableHandlePoint,
  rawInsetBox,
} from './canvas-units'
import {
  type ClipShape,
  type CornerName,
  type CornerRadius,
  CORNERS,
  type CssUnitValue,
  formatRawEditableClipPath,
  type InsetShape,
  isCssUnitValue,
  type RawEditableClipPath,
} from './css'
import {
  type DragShapeOptions,
  type DragTarget,
  type HandleTarget,
  insetCornersForMode,
  type InsetModifierMode,
  insetSideForHandle,
  insetSidesForMode,
  isPolygonPointHandle,
  oppositeInsetSide,
  type Side,
  updatePercentShapeForDrag,
} from './pointer'
import {
  type ArrowKey,
  KEYBOARD_STEP,
} from './view-types'

export function updateShapeForDrag(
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


export function isSpaceKey(key: string, code?: string) {
  return key === ' ' || key === 'Spacebar' || code === 'Space'
}

export function isRadiusUnlockKey(key: string, code?: string) {
  return key.toLowerCase() === 'u' || code === 'KeyU'
}

export function stopKeyboardEvent(e: ReactKeyboardEvent<HTMLElement>) {
  e.preventDefault()
  e.stopPropagation()
  e.nativeEvent.stopImmediatePropagation?.()
}

export function isArrowKey(key: string): key is ArrowKey {
  return key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown'
}

export function arrowDelta(key: string, step = KEYBOARD_STEP) {
  if (key === 'ArrowLeft') return { x: -step, y: 0 }
  if (key === 'ArrowRight') return { x: step, y: 0 }
  if (key === 'ArrowUp') return { x: 0, y: -step }
  if (key === 'ArrowDown') return { x: 0, y: step }
  return null
}

export function ellipseRadiusValueDelta(handle: Extract<HandleTarget, { kind: 'ellipse-rx' | 'ellipse-ry' }>, key: string, step = KEYBOARD_STEP) {
  if (handle.kind === 'ellipse-rx') {
    if (key === 'ArrowRight' || key === 'ArrowUp') return step
    if (key === 'ArrowLeft' || key === 'ArrowDown') return -step
  }

  if (key === 'ArrowDown' || key === 'ArrowRight') return step
  if (key === 'ArrowUp' || key === 'ArrowLeft') return -step
  return 0
}

export function insetValueDelta(side: Side, key: string, step = KEYBOARD_STEP) {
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

export function cornerRadiusDelta(corner: CornerName, key: string, step = KEYBOARD_STEP) {
  const delta = { x: 0, y: 0 }
  const horizontalSign = corner === 'topRight' || corner === 'bottomRight' ? -1 : 1
  const verticalSign = corner === 'bottomRight' || corner === 'bottomLeft' ? -1 : 1

  if (key === 'ArrowRight') delta.x = step * horizontalSign
  if (key === 'ArrowLeft') delta.x = -step * horizontalSign
  if (key === 'ArrowDown') delta.y = step * verticalSign
  if (key === 'ArrowUp') delta.y = -step * verticalSign

  return delta
}

export function lockedRadiusValue(radius: CornerRadius) {
  return Math.max(0, (radius.x + radius.y) / 2)
}

export function updateShapeForKeyboard(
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

