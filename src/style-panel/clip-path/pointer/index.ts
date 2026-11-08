// consumer: ClipPath view — pointer and drag geometry, pure (no React, no DOM).
//
//   types    handle/drag targets, modifier modes, bounds and snap types
//   snap     snap a point or shape move to anchors; the guides to draw
//   bounds   rect/bounds tests, polygon handle display projection, inset box
//   handles  handle identity, inset/radius modifier modes, polygon index bookkeeping
//   drag     percent-shape handle drags; shape() contain move/resize and resize anchor/scale
//
// Only what the view needs is exported here; the rest stays internal to the package.
// The view calls these during drags; it still owns the canvas (DOM unit conversion) and writes.
export {
  type CanvasHandleBounds,
  type DragTarget,
  type HandleTarget,
  type InsetModifierMode,
  type InsetRadiusMode,
  type InsetSide,
  type InsetSideMode,
  type KeyboardModifiers,
  type PolygonDisplayProjection,
  type SelectionRect,
  type ShapeContainModel,
  type ShapeResizeCorner,
  type SnapGuides,
} from './types'
export {
  emptySnapGuides,
  mergeSnapGuides,
  normalizeSnapGuides,
  pointAlignmentGuides,
  shapeSnapGuidesForBounds,
  snapDragPointForTarget,
  snappedShapeMoveDelta,
} from './snap'
export {
  boundsClose,
  insetBox,
  pointInRect,
  pointsNearlyEqual,
  polygonHandleDisplayPoint,
  rectFromPoints,
} from './bounds'
export {
  handleFromDragTarget,
  handleKey,
  handleListIncludes,
  handlesMatch,
  insetModifierModeFromKeys,
  insetSideForHandle,
  isInsetHandle,
  isInsetHandleAffected,
  isPolygonPointHandle,
  offsetDuplicatePoint,
  oppositeCorner,
  oppositeInsetSide,
  previousSurvivingPolygonIndex,
  remapPolygonIndexAfterDelete,
  uniqueHandles,
} from './handles'
export {
  type DragShapeOptions,
  moveContainModel,
  resizeContainModel,
  SHAPE_OFFSET_TRAVEL_EPSILON,
  shapeResizeAnchorScale,
  shapeResizeCornerPoint,
  updatePercentShapeForDrag,
} from './drag'
