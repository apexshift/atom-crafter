// consumer: ClipPath view — clip-path CSS (or a pasted declaration) → clip shape.

import {
  type CircleShape,
  type ClipShape,
  type CornerRadii,
  CSS_GEOMETRY_BOX_CLIP_PATH_VALUES,
  CSS_GLOBAL_CLIP_PATH_VALUES,
  type CssCoordinatePoint,
  type CssCoordinateValue,
  type CssUnitValue,
  CUSTOM_PRESET,
  type EllipseShape,
  type InsetShape,
  NONE_SHAPE,
  type Point,
  type RawClipPathShape,
  type ShapeFunctionShape,
} from './types'
import {
  formatClipPath,
  makeInsetRadii,
  PRESETS,
  shapesClose,
} from './format'

export function parsePercent(value: string): number | null {
  if (value.trim() === '0') return 0
  const m = value.trim().match(/^(-?\d+(?:\.\d+)?)\s*%$/)
  return m ? parseFloat(m[1]) : null
}

export function splitTopLevelWhitespace(value: string) {
  const tokens: string[] = []
  let depth = 0
  let start: number | null = null

  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]
    if (char === '(') depth += 1
    if (char === ')') depth = Math.max(0, depth - 1)

    if (/\s/.test(char) && depth === 0) {
      if (start !== null) {
        tokens.push(value.slice(start, index))
        start = null
      }
    } else if (start === null) {
      start = index
    }
  }

  if (start !== null) tokens.push(value.slice(start))
  return tokens.map((token) => token.trim()).filter(Boolean)
}

export function splitTopLevelChar(value: string, separator: string) {
  const parts: string[] = []
  let depth = 0
  let start = 0

  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]
    if (char === '(') depth += 1
    if (char === ')') depth = Math.max(0, depth - 1)
    if (char === separator && depth === 0) {
      parts.push(value.slice(start, index).trim())
      start = index + 1
    }
  }

  parts.push(value.slice(start).trim())
  return parts.filter(Boolean)
}

export function splitTopLevelKeyword(value: string, keyword: string) {
  let depth = 0
  const lowerValue = value.toLowerCase()
  const lowerKeyword = keyword.toLowerCase()

  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]
    if (char === '(') depth += 1
    if (char === ')') depth = Math.max(0, depth - 1)
    if (depth !== 0 || lowerValue.slice(index, index + lowerKeyword.length) !== lowerKeyword) continue

    const before = value[index - 1]
    const after = value[index + lowerKeyword.length]
    if ((before && !/\s/.test(before)) || (after && !/\s/.test(after))) continue

    return [
      value.slice(0, index).trim(),
      value.slice(index + lowerKeyword.length).trim(),
    ] as const
  }

  return [value.trim(), undefined] as const
}

export function hasBalancedParens(value: string) {
  let depth = 0
  for (const char of value) {
    if (char === '(') depth += 1
    if (char === ')') {
      depth -= 1
      if (depth < 0) return false
    }
  }
  return depth === 0
}

export function isCssLengthPercentageToken(value: string) {
  const token = value.trim()
  if (!token) return false
  if (/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(token)) return Number(token) === 0
  if (/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?(?:%|[a-z][a-z0-9]*)$/i.test(token)) return true
  if (/^[a-z_][a-z0-9_-]*\(.*\)$/i.test(token)) return hasBalancedParens(token)
  return false
}

export function parseCssUnitValue(value: string): CssUnitValue | null {
  const token = value.trim()
  const match = token.match(/^([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)(%|[a-z][a-z0-9]*)?$/i)
  if (!match) return null
  const parsed = Number(match[1])
  if (!Number.isFinite(parsed)) return null
  const unit = match[2] || (parsed === 0 ? '%' : '')
  return unit ? { value: parsed, unit } : null
}

export function parseCssCoordinateValue(value: string): CssCoordinateValue | null {
  const unitValue = parseCssUnitValue(value)
  if (unitValue) return unitValue
  return isCssLengthPercentageToken(value) ? { expression: value.trim() } : null
}

export function parseCssUnitList(value: string, min: number, max: number) {
  const tokens = splitTopLevelWhitespace(value)
  if (tokens.length < min || tokens.length > max) return null
  const values = tokens.map(parseCssUnitValue)
  // eslint-disable-next-line local/no-unvalidated-assertion
  return values.every(Boolean) ? values as CssUnitValue[] : null
}

export function validLengthPercentageList(value: string, min: number, max: number) {
  const tokens = splitTopLevelWhitespace(value)
  return tokens.length >= min && tokens.length <= max && tokens.every(isCssLengthPercentageToken)
}

export function validRawCenter(value: string | undefined) {
  return !value || validLengthPercentageList(value, 2, 2)
}

export function parsePolygon(value: string): Point[] | null {
  if (!value) return null
  const m = value.match(/polygon\s*\(([^)]+)\)/i)
  if (!m) return null
  const parts = m[1].split(',')
  const points: Point[] = []
  for (const part of parts) {
    const tokens = part.trim().split(/\s+/)
    if (tokens.length !== 2) return null
    const x = parsePercent(tokens[0])
    const y = parsePercent(tokens[1])
    if (x === null || y === null) return null
    points.push({ x, y })
  }
  return points.length >= 3 ? points : null
}

export function parseCenter(value: string): Point | null {
  const tokens = value.trim().split(/\s+/)
  if (tokens.length !== 2) return null
  const x = parsePercent(tokens[0])
  const y = parsePercent(tokens[1])
  return x === null || y === null ? null : { x, y }
}

export function parseCircle(value: string): CircleShape | null {
  const m = value.match(/^circle\s*\((.*)\)$/i)
  if (!m) return null
  const [radiusPart, centerPart] = m[1].split(/\s+at\s+/i).map((part) => part.trim())
  const radius = parsePercent(radiusPart)
  if (radius === null) return null
  const center = centerPart ? parseCenter(centerPart) : { x: 50, y: 50 }
  return center ? { kind: 'circle', radius, cx: center.x, cy: center.y } : null
}

export function parseEllipse(value: string): EllipseShape | null {
  const m = value.match(/^ellipse\s*\((.*)\)$/i)
  if (!m) return null
  const [radiiPart, centerPart] = m[1].split(/\s+at\s+/i).map((part) => part.trim())
  const radii = radiiPart.split(/\s+/)
  if (radii.length !== 2) return null
  const rx = parsePercent(radii[0])
  const ry = parsePercent(radii[1])
  if (rx === null || ry === null) return null
  const center = centerPart ? parseCenter(centerPart) : { x: 50, y: 50 }
  return center ? { kind: 'ellipse', rx, ry, cx: center.x, cy: center.y } : null
}

export function expandRadiusValues(values: number[]): [number, number, number, number] | null {
  if (values.length < 1 || values.length > 4) return null
  const topLeft = values[0]
  const topRight = values[1] ?? values[0]
  const bottomRight = values[2] ?? values[0]
  const bottomLeft = values[3] ?? values[1] ?? values[0]
  return [topLeft, topRight, bottomRight, bottomLeft]
}

export function parseRadiusList(value: string): [number, number, number, number] | null {
  const values = value.trim().split(/\s+/).filter(Boolean).map(parsePercent)
  if (values.length < 1 || values.length > 4 || values.some((item) => item === null)) return null
  // eslint-disable-next-line local/no-unvalidated-assertion
  return expandRadiusValues(values as number[])
}

export function parseInsetRadii(value: string | undefined): CornerRadii | null {
  if (!value) return makeInsetRadii(0)
  const parts = value.split(/\s*\/\s*/)
  if (parts.length > 2) return null
  const horizontal = parseRadiusList(parts[0])
  if (!horizontal) return null
  const vertical = parts[1] ? parseRadiusList(parts[1]) : horizontal
  if (!vertical) return null

  return {
    topLeft: { x: horizontal[0], y: vertical[0] },
    topRight: { x: horizontal[1], y: vertical[1] },
    bottomRight: { x: horizontal[2], y: vertical[2] },
    bottomLeft: { x: horizontal[3], y: vertical[3] },
  }
}

export function parseInset(value: string): InsetShape | null {
  const m = value.match(/^inset\s*\((.*)\)$/i)
  if (!m) return null
  const [insetPart, roundPart] = m[1].split(/\s+round\s+/i)
  const values = insetPart.trim().split(/\s+/).map(parsePercent)
  if (values.length < 1 || values.length > 4 || values.some((item) => item === null)) return null
  // eslint-disable-next-line local/no-unvalidated-assertion
  const nums = values as number[]
  const top = nums[0]
  const right = nums[1] ?? nums[0]
  const bottom = nums[2] ?? nums[0]
  const left = nums[3] ?? nums[1] ?? nums[0]
  const radii = parseInsetRadii(roundPart)
  return radii ? { kind: 'inset', top, right, bottom, left, radii } : null
}

export function isCssRadiusToken(value: string) {
  return isCssLengthPercentageToken(value) || /^(closest-side|farthest-side)$/i.test(value.trim())
}

export function validRawRadiusList(value: string, min: number, max: number) {
  const tokens = splitTopLevelWhitespace(value)
  return tokens.length >= min && tokens.length <= max && tokens.every(isCssRadiusToken)
}

export function validRawInsetRadii(value: string | undefined) {
  if (!value) return true
  const parts = splitTopLevelChar(value, '/')
  return parts.length >= 1 &&
    parts.length <= 2 &&
    validLengthPercentageList(parts[0], 1, 4) &&
    (!parts[1] || validLengthPercentageList(parts[1], 1, 4))
}

export function parseRawPolygon(value: string): RawClipPathShape | null {
  const m = value.match(/^polygon\s*\((.*)\)$/is)
  if (!m) return null

  const parts = splitShapeCommandList(m[1])
  const fillRule = /^(evenodd|nonzero)$/i.test(parts[0] || '')
    // eslint-disable-next-line local/no-unvalidated-assertion
    ? parts[0].toLowerCase() as 'evenodd' | 'nonzero'
    : undefined
  const pointParts = fillRule ? parts.slice(1) : parts
  if (pointParts.length < 3) return null

  const parsedPoints: CssCoordinatePoint[] = []
  const valid = pointParts.every((part) => {
    const tokens = splitTopLevelWhitespace(part)
    const x = parseCssCoordinateValue(tokens[0] || '')
    const y = parseCssCoordinateValue(tokens[1] || '')
    if (tokens.length === 2 && x && y) {
      parsedPoints.push({ x, y })
      return true
    }
    return tokens.length === 2 && tokens.every(isCssLengthPercentageToken)
  })

  return valid
    ? {
      kind: 'raw',
      value: value.trim(),
      preset: 'Polygon',
      editable: parsedPoints.length === pointParts.length ? { kind: 'polygon', points: parsedPoints, fillRule } : undefined,
    }
    : null
}

export function parseRawCircle(value: string): RawClipPathShape | null {
  const m = value.match(/^circle\s*\((.*)\)$/is)
  if (!m) return null

  const [radiusPart, centerPart] = splitTopLevelKeyword(m[1], 'at')
  const radiusTokens = splitTopLevelWhitespace(radiusPart)
  const validRadius = radiusTokens.length === 1 && isCssRadiusToken(radiusTokens[0])
  if (!validRadius || !validRawCenter(centerPart)) return null

  const centerTokens = centerPart ? splitTopLevelWhitespace(centerPart) : []
  const radius = parseCssUnitValue(radiusTokens[0])
  const cx = centerPart ? parseCssUnitValue(centerTokens[0] || '') : { value: 50, unit: '%' }
  const cy = centerPart ? parseCssUnitValue(centerTokens[1] || '') : { value: 50, unit: '%' }
  return {
    kind: 'raw',
    value: value.trim(),
    preset: 'Circle',
    editable: radius && cx && cy ? { kind: 'circle', radius, cx, cy } : undefined,
  }
}

export function parseRawEllipse(value: string): RawClipPathShape | null {
  const m = value.match(/^ellipse\s*\((.*)\)$/is)
  if (!m) return null

  const [radiiPart, centerPart] = splitTopLevelKeyword(m[1], 'at')
  if (!validRawRadiusList(radiiPart, 2, 2) || !validRawCenter(centerPart)) return null

  const radii = splitTopLevelWhitespace(radiiPart)
  const center = centerPart ? splitTopLevelWhitespace(centerPart) : []
  const rx = parseCssUnitValue(radii[0] || '')
  const ry = parseCssUnitValue(radii[1] || '')
  const cx = centerPart ? parseCssUnitValue(center[0] || '') : { value: 50, unit: '%' }
  const cy = centerPart ? parseCssUnitValue(center[1] || '') : { value: 50, unit: '%' }
  return {
    kind: 'raw',
    value: value.trim(),
    preset: 'Ellipse',
    editable: rx && ry && cx && cy ? { kind: 'ellipse', rx, ry, cx, cy } : undefined,
  }
}

export function parseRawInset(value: string): RawClipPathShape | null {
  const m = value.match(/^inset\s*\((.*)\)$/is)
  if (!m) return null

  const [insetPart, roundPart] = splitTopLevelKeyword(m[1], 'round')
  if (!validLengthPercentageList(insetPart, 1, 4) || !validRawInsetRadii(roundPart)) return null

  const sideValues = parseCssUnitList(insetPart, 1, 4)
  const top = sideValues?.[0]
  const right = sideValues?.[1] ?? sideValues?.[0]
  const bottom = sideValues?.[2] ?? sideValues?.[0]
  const left = sideValues?.[3] ?? sideValues?.[1] ?? sideValues?.[0]
  const radiusParts = roundPart ? splitTopLevelChar(roundPart, '/') : []
  const horizontal = radiusParts[0] ? parseCssUnitList(radiusParts[0], 1, 4) : null
  const vertical = radiusParts[1] ? parseCssUnitList(radiusParts[1], 1, 4) : null
  const editable = top && right && bottom && left && (!roundPart || horizontal)
    ? {
      kind: 'inset' as const,
      top,
      right,
      bottom,
      left,
      radii: horizontal ? { horizontal, vertical: vertical || undefined } : undefined,
    }
    : undefined

  return { kind: 'raw', value: value.trim(), preset: 'Inset', editable }
}

export function parseRawBasicClipPath(value: string): RawClipPathShape | null {
  return parseRawPolygon(value) || parseRawCircle(value) || parseRawEllipse(value) || parseRawInset(value)
}

export function parseCustomClipPath(value: string): RawClipPathShape | null {
  const trimmed = value.trim().replace(/;$/, '')
  const lowerValue = trimmed.toLowerCase()
  if (!trimmed || lowerValue === 'none') return null
  if (CSS_GLOBAL_CLIP_PATH_VALUES.has(lowerValue)) return { kind: 'raw', value: trimmed, preset: CUSTOM_PRESET }
  if (CSS_GEOMETRY_BOX_CLIP_PATH_VALUES.has(lowerValue)) return { kind: 'raw', value: trimmed, preset: CUSTOM_PRESET }
  if (/^[a-z][a-z0-9-]*\s*\(/is.test(trimmed) && hasBalancedParens(trimmed)) {
    return { kind: 'raw', value: trimmed, preset: CUSTOM_PRESET }
  }
  return null
}

export function parseShape(value: string): ShapeFunctionShape | null {
  const m = value.match(/^shape\s*\((.*)\)$/is)
  if (!m) return null

  let content = m[1].trim()
  let fillRule: ShapeFunctionShape['fillRule']
  const fillRuleMatch = content.match(/^(evenodd|nonzero)\s+(from\b.*)$/is)
  if (fillRuleMatch) {
    // eslint-disable-next-line local/no-unvalidated-assertion
    fillRule = fillRuleMatch[1].toLowerCase() as ShapeFunctionShape['fillRule']
    content = fillRuleMatch[2].trim()
  }

  return /^from\b/i.test(content) ? { kind: 'shape', value: content, fillRule } : null
}

export function splitShapeCommandList(value: string) {
  const parts: string[] = []
  let depth = 0
  let start = 0

  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]
    if (char === '(') {
      depth += 1
    } else if (char === ')') {
      depth = Math.max(0, depth - 1)
    } else if (char === ',' && depth === 0) {
      parts.push(value.slice(start, index))
      start = index + 1
    }
  }

  parts.push(value.slice(start))
  return parts.map((part) => part.trim()).filter(Boolean)
}

export function parseClipPath(value: string): ClipShape | null {
  if (value.trim().toLowerCase() === 'none') return NONE_SHAPE
  const shape = parseShape(value)
  if (shape) return shape
  const polygon = parsePolygon(value)
  if (polygon) return { kind: 'polygon', points: polygon }
  return parseCircle(value) || parseEllipse(value) || parseInset(value) || parseRawBasicClipPath(value) || parseCustomClipPath(value)
}

export function parseClipPathInput(value: string): ClipShape | null {
  const trimmed = value.trim()
  if (!trimmed) return null

  const declarationMatch = trimmed.match(/(?:^|[;{\s])(?:-webkit-)?clip-path\s*:\s*([^;}]+)/i)
  const clipPathValue = declarationMatch ? declarationMatch[1] : trimmed
  return parseClipPath(clipPathValue.trim().replace(/;$/, ''))
}

export function isNoneClipPathValue(value: string | null | undefined) {
  return !value || value.trim().toLowerCase() === 'none'
}

export function normalizeClipPathValue(value: string | null | undefined) {
  if (isNoneClipPathValue(value)) {
    return { shape: NONE_SHAPE, css: 'none' }
  }

  const parsed = parseClipPathInput(value || '')
  return {
    shape: parsed || NONE_SHAPE,
    css: parsed ? formatClipPath(parsed) : 'none',
  }
}

export function matchPreset(shape: ClipShape): string | null {
  if (shape.kind === 'polygon') return 'Polygon'
  if (shape.kind === 'circle') return 'Circle'
  if (shape.kind === 'ellipse') return 'Ellipse'
  if (shape.kind === 'inset') return 'Inset'
  if (shape.kind === 'shape') return 'Shape'
  if (shape.kind === 'raw') return shape.preset || null

  for (const [name, preset] of Object.entries(PRESETS)) {
    if (shapesClose(preset, shape)) return name
  }
  return null
}
