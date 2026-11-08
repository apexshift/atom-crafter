// consumer: ClipPath view — clip-path CSS in / CSS out, pure (no React).
//
//   types         clip shape model (ClipShape and friends) and shared constants
//   format        clip shape → CSS, presets, shape equality
//   parse         CSS → clip shape (none, polygon, circle, ellipse, inset, shape(), raw)
//   svg-geometry  SVG subpath bounds, fitting and shape() conversion
//   svg-elements  one SVG element → contour or subpaths
//   svg-path      SVG <path> data and arcs → subpaths
//   svg           pasted SVG markup → shape() or polygon
//
// Only what the view needs is exported here; the rest stays internal to the package.
// Pointer math lives in ../pointer; writes stay in the view.
export {
  type ClipShape,
  type CornerName,
  type CornerRadius,
  CORNERS,
  type CssCoordinatePoint,
  type CssCoordinateValue,
  type CssUnitValue,
  DEFAULT_SHAPE_OFFSET_LEFT_VARIABLE_NAME,
  DEFAULT_SHAPE_OFFSET_TOP_VARIABLE_NAME,
  DEFAULT_SHAPE_OFFSET_VALUE,
  DEFAULT_SHAPE_PATH_DATA,
  DEFAULT_SHAPE_SCALE_OPTIONS,
  DEFAULT_SHAPE_SCALE_VARIABLE_NAME,
  DEFAULT_SHAPE_VALUE,
  type InsetShape,
  NONE_PRESET,
  NONE_SHAPE,
  type Point,
  type PolygonShape,
  type RawEditableClipPath,
  type ShapeCssPoint,
  type ShapeCssSubpath,
  type ShapeFitMode,
  type ShapeFunctionShape,
  type ShapeScaleOptions,
  SVG_POINT_EPSILON,
} from './types'
export {
  clampValue,
  distanceSquared,
  formatClipPath,
  formatCodeValue,
  formatCssCoordinateValue,
  formatCssNumber,
  formatCssScaleNumber,
  formatCssUnitValue,
  formatPercent,
  formatRawEditableClipPath,
  formatShapeOffsetCoordinate,
  formatShapeOffsetPoint,
  formatShapeValueFromCssSubpaths,
  hasRoundedCorners,
  isCssUnitValue,
  makeInsetRadii,
  PRESET_NAMES,
  PRESETS,
  resolveShapeScaleVarNames,
  sanitizeShapeScaleVariableName,
  shapeFromPolygonPoints,
  type ShapeOffsetBounds,
  shapesClose,
  shapesEqual,
} from './format'
export {
  isNoneClipPathValue,
  matchPreset,
  normalizeClipPathValue,
  parseClipPath,
  parseClipPathInput,
  parsePercent,
  splitShapeCommandList,
  splitTopLevelChar,
  splitTopLevelKeyword,
  splitTopLevelWhitespace,
} from './parse'
export {
  simplifySvgContour,
} from './svg-elements'
export {
  parseSvgClipPathPolygon,
  parseSvgClipPathShape,
} from './svg'
