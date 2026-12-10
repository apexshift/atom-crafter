// consumer: ClipPath view — editor state, pointer machine wiring, and control fragments.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import CodeEditor, { type CodeEditorTokenHighlight } from '../../../primitives/ui/CodeEditor'
import SegmentedControl from '../../../primitives/ui/SegmentedControl'
import Select from '../../../primitives/ui/Select'
import PropDocHint from '../../../primitives/ui/PropDocHint'
import { isInTextField } from '../../../shortcuts/focus-context'
import { RefreshIcon, HelpCircleIcon, QuestionIcon } from '../../../primitives/icons/index.ts'
import { type ClipPathWriter, createClipPathWriter } from './write'
import {
  PRESET_OPTIONS,
  PresetIcon,
} from './presets'
import {
  clipPathShortcutGroups,
} from './shortcuts-help'
import {
  addPreviewVariableFallbacks,
  addPreviewVariableFallbacksForAxis,
  buildClipPathCodeHighlights,
  type ClipPathCodeHighlight,
  clipPathValueTokenRanges,
  codeTokenClassName,
  cornerLabel,
  expandCssShorthandTokens,
  fitPointLoopsToPercentBox,
  fitPointsToPercentBox,
  formatClipPathForPreview,
  formatCqw,
  formatCssCoordinateValueForPreview,
  formatCssUnitPoint,
  formatCssUnitValueForPreview,
  formatPathDataFromLoops,
  formatRawClipPathStringForPreview,
  formatRawEditableClipPathForPreview,
  formatShapeContainCoordinate,
  formatShapeFunctionForPreview,
  formatShapeValueFromLoops,
  formatShapeVariableName,
  functionContentRange,
  HANDLE_COLOR_CLASSES,
  handleColorClass,
  nextPolygonPointColor,
  normalizePolygonPointColors,
  polygonPointColorClass,
  previewAxisSize,
  previewCssCoordinateToken,
  previewCssLengthPercentageToken,
  previewUnitPx,
  shapeFromPointLoops,
  shapeOffsetBoundsFromCanvasPoints,
  shorthandGroups,
  splitCircleCoordinateTokens,
  splitEllipseCoordinateTokens,
  splitInsetCoordinateTokens,
  splitPolygonCoordinateTokens,
  tokenRangesFromParts,
} from './preview'
import {
  cacheFromShapeFitVariants,
  collectShapeCssPoints,
  containModelFromShape,
  convertShapeFitMode,
  emitContainCssFromSubpaths,
  formatShapeCanvasPoint,
  hasContainerQueryUnit,
  mapShapeCssSubpathPoints,
  normalizeContainShapeCoordinates,
  normalizeShapeFitCache,
  parseShapeCssPoint,
  parseShapeCssSubpaths,
  parseShapeOffsetCoordinate,
  readShapeCssCoordinate,
  readShapeCssPoint,
  shapeCalcCoordinateOffset,
  shapeCoordinateOffset,
  shapeCssBounds,
  shapeCssPointToCanvasPoint,
  shapeFromContainModel,
  shapeFromPastedSvgCache,
  shapeOffsetCoordinateToCanvas,
  shapeOffsetVariableNamesFromValue,
  shapeScaleVariableNameFromValue,
  shortcutShapeKind,
  transformShapeCanvasPoints,
} from './shape-fit'
import {
  canvasPercentToCssUnitValue,
  cssCoordinateExpressionToCanvasPercent,
  cssCoordinatePointToCanvasPoint,
  cssCoordinateValueToCanvasPercent,
  cssUnitCalcToken,
  cssUnitPointToCanvasPoint,
  cssUnitPx,
  cssUnitValueToCanvasPercent,
  cssUnitValueToken,
  expandCssUnitValues,
  insetRadiusToCanvas,
  isInListbox,
  rawEditableHandleCssPoint,
  rawEditableHandlePoint,
  rawInsetBox,
} from './canvas-units'
import {
  arrowDelta,
  cornerRadiusDelta,
  ellipseRadiusValueDelta,
  insetValueDelta,
  isArrowKey,
  isRadiusUnlockKey,
  isSpaceKey,
  lockedRadiusValue,
  stopKeyboardEvent,
  updateShapeForDrag,
  updateShapeForKeyboard,
} from './update-shape'
import {
  clampValue,
  type ClipShape,
  type CornerName,
  DEFAULT_SHAPE_OFFSET_LEFT_VARIABLE_NAME,
  DEFAULT_SHAPE_OFFSET_TOP_VARIABLE_NAME,
  DEFAULT_SHAPE_SCALE_OPTIONS,
  DEFAULT_SHAPE_SCALE_VARIABLE_NAME,
  formatClipPath,
  formatCodeValue,
  hasRoundedCorners,
  isNoneClipPathValue,
  makeInsetRadii,
  matchPreset,
  NONE_PRESET,
  NONE_SHAPE,
  normalizeClipPathValue,
  parseClipPathInput,
  parseSvgClipPathPolygon,
  parseSvgClipPathShape,
  type Point,
  type PolygonShape,
  PRESETS,
  sanitizeShapeScaleVariableName,
  type ShapeFitMode,
  type ShapeScaleOptions,
  shapesClose,
  shapesEqual,
} from './css'
import {
  boundsClose,
  type CanvasHandleBounds,
  type DragTarget,
  emptySnapGuides,
  handleFromDragTarget,
  handleKey,
  handleListIncludes,
  handlesMatch,
  type HandleTarget,
  insetBox,
  type InsetModifierMode,
  insetModifierModeFromKeys,
  isInsetHandle,
  isInsetHandleAffected,
  isPolygonPointHandle,
  type KeyboardModifiers,
  mergeSnapGuides,
  moveContainModel,
  normalizeSnapGuides,
  offsetDuplicatePoint,
  pointAlignmentGuides,
  pointInRect,
  pointsNearlyEqual,
  type PolygonDisplayProjection,
  polygonHandleDisplayPoint,
  previousSurvivingPolygonIndex,
  rectFromPoints,
  remapPolygonIndexAfterDelete,
  resizeContainModel,
  type SelectionRect,
  shapeResizeAnchorScale,
  shapeSnapGuidesForBounds,
  snapDragPointForTarget,
  type SnapGuides,
  snappedShapeMoveDelta,
  uniqueHandles,
} from './pointer'
import {
  ARROW_KEYS,
  type ArrowKey,
  type CanvasSize,
  type ClipPathStyleOrigin,
  HANDLE_SIZE_PX,
  HISTORY_LIMIT,
  KEYBOARD_FAST_STEP,
  KEYBOARD_REPEAT_DELAY_MS,
  KEYBOARD_REPEAT_MS,
  KEYBOARD_STEP,
  type PastedShapeSvgCache,
  type PolygonSelectionDrag,
  SELECTION_DRAG_THRESHOLD_PX,
  SHAPE_OFFSET_LEFT_VARIABLE_PLACEHOLDER,
  SHAPE_OFFSET_TOP_VARIABLE_PLACEHOLDER,
  SHAPE_SCALE_VARIABLE_PLACEHOLDER,
  type ShapeTransformDrag,
} from './view-types'

export type UseClipPathEditorArgs = {
  value?: string | null
  onApply: (value: string) => void
  onClear: () => void
}

export function useClipPathEditor({ value, onApply, onClear }: UseClipPathEditorArgs) {
  const [initialShape] = useState<ClipShape>(() => (value ? normalizeClipPathValue(value).shape : NONE_SHAPE))
  const [shape, setShape] = useState<ClipShape>(initialShape)
  const [codeValue, setCodeValue] = useState(() => formatCodeValue(initialShape))
  const [activePreset, setActivePreset] = useState<string>(() => matchPreset(initialShape) || NONE_PRESET)
  const [isCodeTransitioning, setIsCodeTransitioning] = useState(false)
  const [circleRadiusAngle, setCircleRadiusAngle] = useState(0)
  const [selectedHandle, setSelectedHandle] = useState<HandleTarget | null>(null)
  const [selectedCodeHandles, setSelectedCodeHandles] = useState<HandleTarget[]>([])
  const [isShapeTransformSelected, setIsShapeTransformSelected] = useState(false)
  const [activeInsetModifierMode, setActiveInsetModifierMode] = useState<InsetModifierMode>('single')
  const [handleBounds, setHandleBounds] = useState<CanvasHandleBounds | null>(null)
  const [canvasSize, setCanvasSize] = useState<CanvasSize | null>(null)
  const [polygonPointColors, setPolygonPointColors] = useState<string[]>([])
  const [shapeFitMode, setShapeFitMode] = useState<ShapeFitMode>('contain')
  const [shapeScaleUseVariable, setShapeScaleUseVariable] = useState(false)
  const [shapeScaleVariableName, setShapeScaleVariableName] = useState(DEFAULT_SHAPE_SCALE_VARIABLE_NAME)
  const [shapeOffsetLeftVariableName, setShapeOffsetLeftVariableName] = useState(DEFAULT_SHAPE_OFFSET_LEFT_VARIABLE_NAME)
  const [shapeOffsetTopVariableName, setShapeOffsetTopVariableName] = useState(DEFAULT_SHAPE_OFFSET_TOP_VARIABLE_NAME)
  const [selectionRect, setSelectionRect] = useState<SelectionRect | null>(null)
  const [snapGuides, setSnapGuides] = useState<SnapGuides | null>(null)
  const [clipPathStyleOrigin, setClipPathStyleOrigin] = useState<ClipPathStyleOrigin>('none')
  const [isClipPathLabelMenuOpen, setIsClipPathLabelMenuOpen] = useState(false)
  const [isShortcutHelpOpen, setIsShortcutHelpOpen] = useState(false)
  const [shortcutHelpPortalTarget, setShortcutHelpPortalTarget] = useState<HTMLElement | null>(null)

  const canvasWrapRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLDivElement | null>(null)
  const clipPathLabelRef = useRef<HTMLDivElement | null>(null)
  const shortcutHelpRef = useRef<HTMLDivElement | null>(null)
  const dragTargetRef = useRef<DragTarget | null>(null)
  const polygonSelectionDragRef = useRef<PolygonSelectionDrag | null>(null)
  const shapeTransformDragRef = useRef<ShapeTransformDrag | null>(null)
  const activePointerIdRef = useRef<number | null>(null)
  const activePointerCaptureRef = useRef<HTMLElement | null>(null)

  const selectedHandleRef = useRef<HandleTarget | null>(null)
  const selectedHandlesRef = useRef<HandleTarget[]>([])
  const isShapeTransformSelectedRef = useRef(false)
  const handleBoundsRef = useRef<CanvasHandleBounds | null>(null)
  const polygonPointColorsRef = useRef<string[]>([])
  const spaceKeyPressedRef = useRef(false)
  const radiusUnlockKeyPressedRef = useRef(false)
  const keyboardModifiersRef = useRef<KeyboardModifiers>({ altKey: false, shiftKey: false, radiusUnlocked: false })
  const pressedArrowKeysRef = useRef<Set<ArrowKey>>(new Set())
  const handledKeyboardEventsRef = useRef<WeakSet<Event>>(new WeakSet())
  const keyboardMoveDelayTimerRef = useRef<number | null>(null)
  const keyboardMoveTimerRef = useRef<number | null>(null)
  const polygonDisplayProjectionsRef = useRef<Map<number, PolygonDisplayProjection>>(new Map())
  const circleRadiusAngleRef = useRef(0)
  const codeChangedShapeRef = useRef(false)
  const codeTransitionTimerRef = useRef<number | null>(null)
  const shapeRef = useRef<ClipShape>(initialShape)
  const shapeFitModeRef = useRef<ShapeFitMode>('contain')
  const shapeScaleUseVariableRef = useRef(false)
  const shapeScaleVariableNameRef = useRef(DEFAULT_SHAPE_SCALE_VARIABLE_NAME)
  const shapeOffsetLeftVariableNameRef = useRef(DEFAULT_SHAPE_OFFSET_LEFT_VARIABLE_NAME)
  const shapeOffsetTopVariableNameRef = useRef(DEFAULT_SHAPE_OFFSET_TOP_VARIABLE_NAME)
  const pastedShapeSvgCacheRef = useRef<PastedShapeSvgCache | null>(null)
  // The write sink: throttles shape edits into the panel's apply/clear. Seeded
  // with the opening value so merely opening the editor writes nothing.
  const onApplyRef = useRef(onApply)
  const onClearRef = useRef(onClear)
  onApplyRef.current = onApply
  onClearRef.current = onClear
  const writerRef = useRef<ClipPathWriter | null>(null)
  if (!writerRef.current) {
    writerRef.current = createClipPathWriter({
      apply: (next) => onApplyRef.current(next),
      clear: () => onClearRef.current(),
      onWritten: (written) => setClipPathStyleOrigin(isNoneClipPathValue(written) ? 'none' : 'current'),
      initial: formatClipPath(initialShape),
    })
  }

  const historyRef = useRef<ClipShape[]>([initialShape])
  const historyIndexRef = useRef<number>(0)

  const css = useMemo(() => formatClipPath(shape), [shape])
  const previewCss = useMemo(() => formatClipPathForPreview(shape, css, canvasSize), [canvasSize, css, shape])
  const codeTokenHighlights = useMemo(() => buildClipPathCodeHighlights(shape, codeValue, polygonPointColors), [shape, codeValue, polygonPointColors])
  const codeHandleColorClasses = useMemo(() => {
    const colorClasses = new Map<string, string>()
    codeTokenHighlights.forEach((highlight) => {
      highlight.handles.forEach((handle) => colorClasses.set(handleKey(handle), highlight.colorClass))
    })
    return colorClasses
  }, [codeTokenHighlights])
  const selectedCodeTokenHighlights = useMemo<CodeEditorTokenHighlight[]>(() => {
    const selectedHandles = selectedCodeHandles.length
      ? selectedCodeHandles
      : selectedHandle
        ? [selectedHandle]
        : []
    if (!selectedHandles.length) return codeTokenHighlights

    const selectionHighlights: CodeEditorTokenHighlight[] = []
    const seenRanges = new Set<string>()

    selectedHandles.forEach((selected) => {
      const ranges = codeTokenHighlights
        .filter((highlight) => highlight.handles.some((handle) => handlesMatch(selected, handle)))
        .sort((a, b) => a.from - b.from || a.to - b.to)

      let group: ClipPathCodeHighlight[] = []
      const flushGroup = () => {
        if (!group.length) return
        const from = group[0].from
        const to = group[group.length - 1].to
        const colorClass = group[0].colorClass
        const key = `${from}:${to}:${colorClass}`
        if (!seenRanges.has(key)) {
          seenRanges.add(key)
          selectionHighlights.push({
            from,
            to,
            className: `clip-path_code-token-selection ${colorClass}`,
          })
        }
        group = []
      }

      ranges.forEach((range) => {
        const previous = group[group.length - 1]
        if (previous && !/^\s*$/.test(codeValue.slice(previous.to, range.from))) {
          flushGroup()
        }
        group.push(range)
      })
      flushGroup()
    })

    return [...selectionHighlights, ...codeTokenHighlights]
  }, [codeTokenHighlights, codeValue, selectedCodeHandles, selectedHandle])
  const shortcutHelpGroups = useMemo(() => clipPathShortcutGroups(shape, shapeFitMode), [shape, shapeFitMode])
  shapeRef.current = shape
  shapeFitModeRef.current = shapeFitMode
  shapeScaleUseVariableRef.current = shapeScaleUseVariable
  shapeScaleVariableNameRef.current = shapeScaleVariableName
  shapeOffsetLeftVariableNameRef.current = shapeOffsetLeftVariableName
  shapeOffsetTopVariableNameRef.current = shapeOffsetTopVariableName
  isShapeTransformSelectedRef.current = isShapeTransformSelected
  handleBoundsRef.current = handleBounds
  circleRadiusAngleRef.current = circleRadiusAngle

  const syncPresetForShape = (next: ClipShape) => {
    setActivePreset(matchPreset(next) || NONE_PRESET)
  }

  const syncPolygonPointColors = (colors: string[]) => {
    polygonPointColorsRef.current = colors
    setPolygonPointColors(colors)
  }

  const syncPolygonPointColorsForShape = (next: ClipShape, colors = polygonPointColorsRef.current) => {
    syncPolygonPointColors(next.kind === 'polygon' ? normalizePolygonPointColors(next.points.length, colors) : [])
  }

  const currentShapeScaleOptions = (
    overrides: Partial<ShapeScaleOptions> = {},
  ): ShapeScaleOptions => ({
    useVariable: overrides.useVariable ?? shapeScaleUseVariableRef.current,
    variableName: overrides.variableName ?? shapeScaleVariableNameRef.current,
    offsetLeftVariableName: overrides.offsetLeftVariableName ?? shapeOffsetLeftVariableNameRef.current,
    offsetTopVariableName: overrides.offsetTopVariableName ?? shapeOffsetTopVariableNameRef.current,
  })

  const syncShapeScaleOptionsForLoadedShape = (next: ClipShape) => {
    if (next.kind !== 'shape') return
    const variableName = shapeScaleVariableNameFromValue(next.value)
    const offsetNames = shapeOffsetVariableNamesFromValue(next.value)
    const nextUseVariable = Boolean(variableName)
    shapeScaleUseVariableRef.current = nextUseVariable
    setShapeScaleUseVariable(nextUseVariable)

    if (variableName) {
      shapeScaleVariableNameRef.current = variableName
      setShapeScaleVariableName(variableName)
    }
    if (offsetNames?.offsetLeftVar) {
      shapeOffsetLeftVariableNameRef.current = offsetNames.offsetLeftVar
      setShapeOffsetLeftVariableName(offsetNames.offsetLeftVar)
    }
    if (offsetNames?.offsetTopVar) {
      shapeOffsetTopVariableNameRef.current = offsetNames.offsetTopVar
      setShapeOffsetTopVariableName(offsetNames.offsetTopVar)
    }
  }

  const syncShapeFitModeForLoadedShape = (next: ClipShape, fallbackMode?: ShapeFitMode) => {
    if (next.kind !== 'shape') return
    if (fallbackMode !== 'stretch') syncShapeScaleOptionsForLoadedShape(next)
    const nextMode: ShapeFitMode = fallbackMode || (hasContainerQueryUnit(next.value) ? 'contain' : 'stretch')
    shapeFitModeRef.current = nextMode
    setShapeFitMode(nextMode)
  }

  const clearPastedShapeSvgCache = () => {
    pastedShapeSvgCacheRef.current = null
  }

  const shapeMatchesPastedSvgCache = (next: ClipShape, cache = pastedShapeSvgCacheRef.current) => (
    next.kind === 'shape' && Boolean(cache && (
      shapesClose(next, cache.stretch) ||
      shapesClose(next, cache.contain)
    ))
  )

  const matchingPastedSvgCacheForShape = (
    next: ClipShape,
    options: ShapeScaleOptions = currentShapeScaleOptions(),
  ) => {
    const cache = normalizeShapeFitCache(pastedShapeSvgCacheRef.current, options)
    return next.kind === 'shape' && cache && shapeMatchesPastedSvgCache(next, cache) ? cache : null
  }

  const cacheFromPastedShapeSvgSource = (source: string): PastedShapeSvgCache | null => {
    const stretch = parseSvgClipPathShape(source, 'stretch')
    const contain = parseSvgClipPathShape(source, 'contain', currentShapeScaleOptions())
    return normalizeShapeFitCache(stretch && contain ? { source, stretch, contain } : null, currentShapeScaleOptions())
  }

  const insertPolygonPointColor = (insertIndex: number, pointCount: number) => {
    const colors = normalizePolygonPointColors(pointCount, polygonPointColorsRef.current)
    const nextColor = nextPolygonPointColor(colors, insertIndex)
    const nextColors = [
      ...colors.slice(0, insertIndex),
      nextColor,
      ...colors.slice(insertIndex),
    ]
    syncPolygonPointColors(nextColors)
    return nextColors
  }

  const syncInsetModifierMode = (modifiers: KeyboardModifiers) => {
    const next = insetModifierModeFromKeys(modifiers)
    setActiveInsetModifierMode((current) => (current === next ? current : next))
    return next
  }

  const stopKeyboardMoveLoop = (clearKeys = true) => {
    if (keyboardMoveDelayTimerRef.current !== null) {
      window.clearTimeout(keyboardMoveDelayTimerRef.current)
      keyboardMoveDelayTimerRef.current = null
    }
    if (keyboardMoveTimerRef.current !== null) {
      window.clearInterval(keyboardMoveTimerRef.current)
      keyboardMoveTimerRef.current = null
    }
    if (clearKeys) pressedArrowKeysRef.current.clear()
  }

  const showSnapGuides = (guides: SnapGuides) => {
    setSnapGuides(normalizeSnapGuides(guides))
  }

  const clearSnapGuides = () => {
    setSnapGuides(null)
  }

  const setShapeTransformSelection = (selected: boolean) => {
    isShapeTransformSelectedRef.current = selected
    setIsShapeTransformSelected(selected)
    if (!selected) {
      if (!selectedHandleRef.current) stopKeyboardMoveLoop()
      clearSnapGuides()
      return
    }

    selectedHandleRef.current = null
    selectedHandlesRef.current = []
    setSelectedHandle(null)
    setSelectedCodeHandles([])
    setActiveInsetModifierMode('single')
  }

  const setHandleSelection = (handle: HandleTarget | null, handles = handle ? [handle] : []) => {
    if (isShapeTransformSelectedRef.current) {
      isShapeTransformSelectedRef.current = false
      setIsShapeTransformSelected(false)
    }
    const nextHandles = handle ? uniqueHandles(handles.length ? handles : [handle]) : []
    selectedHandleRef.current = handle
    selectedHandlesRef.current = nextHandles
    setSelectedHandle(handle)
    setSelectedCodeHandles(nextHandles)
    if (!handle) {
      spaceKeyPressedRef.current = false
      stopKeyboardMoveLoop()
      clearSnapGuides()
      setActiveInsetModifierMode('single')
    }
  }

  const selectHandle = (handle: HandleTarget | null) => {
    setHandleSelection(handle)
  }

  const getPolygonSelection = (handle: HandleTarget) => {
    if (!isPolygonPointHandle(handle)) return []

    const selectedPolygonHandles = selectedHandlesRef.current.filter(isPolygonPointHandle)
    return handleListIncludes(selectedPolygonHandles, handle)
      ? selectedPolygonHandles
      : [handle]
  }

  const getPolygonSelectionIndexes = (handle: HandleTarget) => (
    getPolygonSelection(handle).map((selected) => selected.index)
  )

  const getActivePolygonSelection = () => {
    const selectedPolygonHandles = selectedHandlesRef.current.filter(isPolygonPointHandle)
    if (selectedPolygonHandles.length) return selectedPolygonHandles

    const selectedHandle = selectedHandleRef.current
    return isPolygonPointHandle(selectedHandle) ? [selectedHandle] : []
  }

  const selectHandleFromPointer = (handle: HandleTarget, additive: boolean) => {
    if (isPolygonPointHandle(handle)) {
      const selectedPolygonHandles = selectedHandlesRef.current.filter(isPolygonPointHandle)
      if (additive) {
        const nextHandles = uniqueHandles([...selectedPolygonHandles, handle])
        setHandleSelection(handle, nextHandles)
        return nextHandles
      }

      if (selectedPolygonHandles.length > 1 && handleListIncludes(selectedPolygonHandles, handle)) {
        setHandleSelection(handle, selectedPolygonHandles)
        return selectedPolygonHandles
      }
    }

    setHandleSelection(handle)
    return [handle]
  }

  const selectHandleForKeyboard = (handle: HandleTarget) => {
    if (handleListIncludes(selectedHandlesRef.current, handle)) {
      selectedHandleRef.current = handle
      setSelectedHandle(handle)
      return
    }

    selectHandle(handle)
  }

  const canvasPointFromClient = (clientX: number, clientY: number): Point | null => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    return {
      x: ((clientX - rect.left) / rect.width) * 100,
      y: ((clientY - rect.top) / rect.height) * 100,
    }
  }

  const polygonDisplayPointForSelection = (points: Point[], index: number): Point => {
    const display = polygonHandleDisplayPoint(points, index, handleBoundsRef.current, polygonDisplayProjectionsRef.current.get(index)).point
    const bounds = handleBoundsRef.current
    if (!bounds || bounds.minX > bounds.maxX || bounds.minY > bounds.maxY) return display
    return {
      x: clampValue(display.x, bounds.minX, bounds.maxX),
      y: clampValue(display.y, bounds.minY, bounds.maxY),
    }
  }

  const applyPolygonSelectionRect = (selection: PolygonSelectionDrag) => {
    const current = shapeRef.current
    if (current.kind !== 'polygon') return

    const rect = rectFromPoints(selection.start, selection.current)
    const selectedByRect = current.points
      .map((_, index) => ({ kind: 'polygon-point' as const, index }))
      .filter((handle) => pointInRect(polygonDisplayPointForSelection(current.points, handle.index), rect))
    const validBaseHandles = selection.baseHandles
      .filter((handle) => handle.index >= 0 && handle.index < current.points.length)
    const nextHandles = selection.additive
      ? uniqueHandles([...validBaseHandles, ...selectedByRect])
      : selectedByRect
    const nextPrimary = selectedByRect[selectedByRect.length - 1] || nextHandles[nextHandles.length - 1] || null

    setHandleSelection(nextPrimary, nextHandles)
  }

  const focusSelectedHandle = () => {
    window.requestAnimationFrame(() => {
      document.querySelector<HTMLButtonElement>('.clip-path_handle.is-selected')?.focus({ preventScroll: true })
    })
  }

  const releaseActivePointerCapture = () => {
    const pointerId = activePointerIdRef.current
    const captureTarget = activePointerCaptureRef.current
    if (pointerId !== null && captureTarget?.hasPointerCapture?.(pointerId)) {
      try {
        captureTarget.releasePointerCapture(pointerId)
      } catch {
        /* pointer capture can already be gone after pointerup/cancel */
      }
    }
    activePointerIdRef.current = null
    activePointerCaptureRef.current = null
  }

  const finishDrag = (focusHandle = true, modifiers: KeyboardModifiers = keyboardModifiersRef.current) => {
    const target = dragTargetRef.current
    if (target) {
      setShape((current) => {
        commit(current)
        return current
      })
    }
    dragTargetRef.current = null
    clearSnapGuides()
    releaseActivePointerCapture()
    keyboardModifiersRef.current = {
      altKey: modifiers.altKey,
      shiftKey: modifiers.shiftKey,
      radiusUnlocked: radiusUnlockKeyPressedRef.current,
    }
    if (isInsetHandle(selectedHandleRef.current)) {
      syncInsetModifierMode(keyboardModifiersRef.current)
    } else {
      setActiveInsetModifierMode('single')
    }
    if (target && focusHandle) focusSelectedHandle()
  }

  const finishPolygonSelectionDrag = (applySelection = true) => {
    const selection = polygonSelectionDragRef.current
    if (!selection) return

    if (applySelection && selection.didMove) {
      applyPolygonSelectionRect(selection)
    } else if (applySelection && !selection.additive) {
      selectHandle(null)
    }

    polygonSelectionDragRef.current = null
    setSelectionRect(null)
    clearSnapGuides()
    releaseActivePointerCapture()
  }

  const shapeFromTransformDrag = (drag: ShapeTransformDrag, point: Point, modifiers: KeyboardModifiers = keyboardModifiersRef.current) => {
    const containModel = drag.fitMode === 'contain' ? containModelFromShape(drag.before) : null

    if (drag.mode === 'move') {
      const rawDx = point.x - drag.start.x
      const rawDy = point.y - drag.start.y
      const { dx, dy, guides } = snappedShapeMoveDelta(drag.bounds, rawDx, rawDy, { sticky: true })
      showSnapGuides(guides)
      if (containModel) {
        return shapeFromContainModel(drag.before, moveContainModel(containModel, dx, dy))
      }
      return transformShapeCanvasPoints(
        drag.before,
        drag.fitMode,
        drag.scaleOptions,
        (currentPoint) => ({ x: currentPoint.x + dx, y: currentPoint.y + dy }),
      )
    }

    if (!drag.corner) return null
    const resize = shapeResizeAnchorScale(drag.bounds, drag.corner, point, modifiers.altKey)
    if (!resize) return null
    const { anchor, scale } = resize
    clearSnapGuides()
    if (containModel) {
      return shapeFromContainModel(drag.before, resizeContainModel(containModel, anchor, scale))
    }
    return transformShapeCanvasPoints(
      drag.before,
      drag.fitMode,
      drag.scaleOptions,
      (currentPoint) => ({
        x: anchor.x + (currentPoint.x - anchor.x) * scale,
        y: anchor.y + (currentPoint.y - anchor.y) * scale,
      }),
    )
  }

  const finishShapeTransformDrag = (commitChange = true) => {
    const drag = shapeTransformDragRef.current
    if (drag && commitChange) {
      setShape((current) => {
        commit(current)
        return current
      })
    }
    shapeTransformDragRef.current = null
    clearSnapGuides()
    releaseActivePointerCapture()
  }

  const commit = (next: ClipShape) => {
    const current = historyRef.current[historyIndexRef.current]
    if (current && shapesClose(current, next)) return
    const truncated = historyRef.current.slice(0, historyIndexRef.current + 1)
    truncated.push(next)
    if (truncated.length > HISTORY_LIMIT) truncated.shift()
    historyRef.current = truncated
    historyIndexRef.current = truncated.length - 1
  }

  const undo = () => {
    if (historyIndexRef.current <= 0) return
    clearPastedShapeSvgCache()
    historyIndexRef.current -= 1
    const previous = historyRef.current[historyIndexRef.current]
    setShape(previous)
    syncPolygonPointColorsForShape(previous)
    syncPresetForShape(previous)
  }

  const redo = () => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return
    clearPastedShapeSvgCache()
    historyIndexRef.current += 1
    const next = historyRef.current[historyIndexRef.current]
    setShape(next)
    syncPolygonPointColorsForShape(next)
    syncPresetForShape(next)
  }

  const deleteSelectedPolygonPoints = () => {
    const current = shapeRef.current
    if (current.kind !== 'polygon') return false

    const selectedIndexes = Array.from(new Set(
      getActivePolygonSelection()
        .map((handle) => handle.index)
        .filter((index) => index >= 0 && index < current.points.length),
    )).sort((a, b) => a - b)
    if (!selectedIndexes.length || current.points.length - selectedIndexes.length < 3) return false

    const indexesToDelete = new Set(selectedIndexes)
    const activeIndex = selectedHandleRef.current?.kind === 'polygon-point' &&
      indexesToDelete.has(selectedHandleRef.current.index)
      ? selectedHandleRef.current.index
      : selectedIndexes[0]
    const previousOldIndex = previousSurvivingPolygonIndex(current.points.length, indexesToDelete, activeIndex)
    const previousNewIndex = previousOldIndex === null
      ? null
      : remapPolygonIndexAfterDelete(previousOldIndex, indexesToDelete)
    const nextSelectedHandle: HandleTarget | null = previousNewIndex === null
      ? null
      : { kind: 'polygon-point', index: previousNewIndex }
    const next: ClipShape = {
      kind: 'polygon',
      points: current.points.filter((_, index) => !indexesToDelete.has(index)),
    }
    const nextColors = normalizePolygonPointColors(current.points.length, polygonPointColorsRef.current)
      .filter((_, index) => !indexesToDelete.has(index))

    setHandleSelection(nextSelectedHandle)
    shapeRef.current = next
    syncPolygonPointColors(nextColors)
    setShape(next)
    commit(next)
    syncPresetForShape(next)
    if (nextSelectedHandle) focusSelectedHandle()
    return true
  }

  const duplicatePolygonPoint = (index: number, options: { commitChange?: boolean; selectDuplicate?: boolean } = {}) => {
    const current = shapeRef.current
    if (current.kind !== 'polygon') return null

    const point = current.points[index]
    if (!point) return null

    const duplicateIndex = index + 1
    const next: ClipShape = {
      kind: 'polygon',
      points: [
        ...current.points.slice(0, duplicateIndex),
        offsetDuplicatePoint(point),
        ...current.points.slice(duplicateIndex),
      ],
    }
    const duplicateHandle: HandleTarget = { kind: 'polygon-point', index: duplicateIndex }

    insertPolygonPointColor(duplicateIndex, current.points.length)
    shapeRef.current = next
    setShape(next)
    if (options.commitChange ?? true) commit(next)
    syncPresetForShape(next)
    if (options.selectDuplicate ?? true) setHandleSelection(duplicateHandle)

    return { shape: next, handle: duplicateHandle }
  }

  const duplicateSelectedPolygonPoint = () => {
    const [firstSelectedPoint] = getActivePolygonSelection()
    if (!firstSelectedPoint) return false
    return Boolean(duplicatePolygonPoint(firstSelectedPoint.index))
  }

  const choosePreset = (name: string) => {
    const preset = PRESETS[name]
    let nextPreset = preset
    clearPastedShapeSvgCache()
    selectHandle(null)
    clearSnapGuides()
    if (preset.kind === 'circle') setCircleRadiusAngle(0)
    if (preset.kind === 'shape') {
      shapeScaleUseVariableRef.current = false
      shapeScaleVariableNameRef.current = DEFAULT_SHAPE_SCALE_VARIABLE_NAME
      shapeOffsetLeftVariableNameRef.current = DEFAULT_SHAPE_OFFSET_LEFT_VARIABLE_NAME
      shapeOffsetTopVariableNameRef.current = DEFAULT_SHAPE_OFFSET_TOP_VARIABLE_NAME
      setShapeScaleUseVariable(false)
      setShapeScaleVariableName(DEFAULT_SHAPE_SCALE_VARIABLE_NAME)
      setShapeOffsetLeftVariableName(DEFAULT_SHAPE_OFFSET_LEFT_VARIABLE_NAME)
      setShapeOffsetTopVariableName(DEFAULT_SHAPE_OFFSET_TOP_VARIABLE_NAME)
      const cache = cacheFromShapeFitVariants(preset, DEFAULT_SHAPE_SCALE_OPTIONS)
      if (cache) {
        pastedShapeSvgCacheRef.current = cache
        nextPreset = cache.contain
      }
      shapeFitModeRef.current = 'contain'
      setShapeFitMode('contain')
    }
    setActivePreset(name)
    shapeRef.current = nextPreset
    setCodeValue(formatCodeValue(nextPreset))
    setShape(nextPreset)
    syncPolygonPointColorsForShape(nextPreset, [])
    commit(nextPreset)
  }

  const resetEditingBreakpointClipPath = () => {
    setIsClipPathLabelMenuOpen(false)
    writerRef.current?.clearNow()
    setClipPathStyleOrigin('none')
  }

  const onClipPathLabelClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    // Current → reset menu (Option-click resets immediately). None → nothing.
    if (clipPathStyleOrigin === 'none') return

    if (e.altKey) {
      resetEditingBreakpointClipPath()
      return
    }

    setIsClipPathLabelMenuOpen((isOpen) => !isOpen)
  }

  const stopCodeTransition = () => {
    if (codeTransitionTimerRef.current !== null) {
      window.clearTimeout(codeTransitionTimerRef.current)
      codeTransitionTimerRef.current = null
    }
    setIsCodeTransitioning(false)
  }

  const startCodeTransition = () => {
    if (codeTransitionTimerRef.current !== null) {
      window.clearTimeout(codeTransitionTimerRef.current)
    }
    setIsCodeTransitioning(true)
    codeTransitionTimerRef.current = window.setTimeout(() => {
      setIsCodeTransitioning(false)
      codeTransitionTimerRef.current = null
    }, 420)
  }

  const onCodeChange = (nextValue: string) => {
    setCodeValue(nextValue)
    if (!nextValue.trim()) {
      if (shape.kind === 'none') return

      clearPastedShapeSvgCache()
      selectHandle(null)
      codeChangedShapeRef.current = true
      startCodeTransition()
      setShape(NONE_SHAPE)
      syncPolygonPointColorsForShape(NONE_SHAPE)
      commit(NONE_SHAPE)
      syncPresetForShape(NONE_SHAPE)
      return
    }

    const parsed = parseClipPathInput(nextValue)
    if (!parsed) return

    if (shapesClose(shape, parsed)) return
    clearPastedShapeSvgCache()
    selectHandle(null)
    codeChangedShapeRef.current = true
    startCodeTransition()
    if (parsed.kind === 'none') {
      setCodeValue('')
    }
    if (parsed.kind === 'circle' && shape.kind !== 'circle') {
      setCircleRadiusAngle(0)
    }
    syncShapeFitModeForLoadedShape(parsed)
    setShape(parsed)
    syncPolygonPointColorsForShape(parsed)
    commit(parsed)
    syncPresetForShape(parsed)
  }

  const onCodeSelectionChange = (position: number) => {
    if (dragTargetRef.current) return
    const activeElement = document.activeElement
    if (!(activeElement instanceof Element) || !activeElement.closest('.code-editor')) return

    const match = codeTokenHighlights.find((highlight) => position >= highlight.from && position <= highlight.to)
    if (!match) {
      selectHandle(null)
      return
    }

    const [primaryHandle] = match.handles
    setHandleSelection(primaryHandle || null, match.handles)
  }

  const applyPastedSvgClipPath = (
    next: ClipShape,
    options: { shapeSvgCache?: PastedShapeSvgCache | null; shapeFitMode?: ShapeFitMode } = {},
  ) => {
    if (options.shapeSvgCache !== undefined) {
      pastedShapeSvgCacheRef.current = normalizeShapeFitCache(options.shapeSvgCache, currentShapeScaleOptions())
    }
    syncShapeFitModeForLoadedShape(next, options.shapeFitMode)

    const current = shapeRef.current
    if (shapesClose(current, next)) return

    selectHandle(null)
    codeChangedShapeRef.current = false
    startCodeTransition()
    shapeRef.current = next
    syncPolygonPointColorsForShape(next, [])
    setCodeValue(formatCodeValue(next))
    setShape(next)
    commit(next)
    syncPresetForShape(next)
  }

  const parseClipboardSvgShape = (text: string, html: string, fitMode: ShapeFitMode) => {
    const textCache = cacheFromPastedShapeSvgSource(text)
    if (textCache) return { shape: shapeFromPastedSvgCache(textCache, fitMode), cache: textCache }

    const htmlCache = cacheFromPastedShapeSvgSource(html)
    return htmlCache ? { shape: shapeFromPastedSvgCache(htmlCache, fitMode), cache: htmlCache } : null
  }

  const setShapeFitModeFromControl = (nextMode: ShapeFitMode) => {
    if (nextMode === shapeFitModeRef.current) return
    const currentShape = shapeRef.current
    if (currentShape.kind !== 'shape') return

    const shapeScaleOptions = currentShapeScaleOptions()
    const cache = matchingPastedSvgCacheForShape(currentShape) || cacheFromShapeFitVariants(currentShape, shapeScaleOptions)
    const nextShape = cache
      ? shapeFromPastedSvgCache(cache, nextMode)
      : convertShapeFitMode(currentShape, nextMode, shapeScaleOptions)
    if (!nextShape) return

    setShapeFitMode(nextMode)
    shapeFitModeRef.current = nextMode

    if (cache) pastedShapeSvgCacheRef.current = cache
    applyPastedSvgClipPath(nextShape, { shapeSvgCache: cache, shapeFitMode: nextMode })
  }

  const setShapeScaleOptionsFromControl = (nextOptions: ShapeScaleOptions) => {
    const currentShape = shapeRef.current
    const previousOptions = currentShapeScaleOptions()
    // The contain encoding always uses variables now; sanitize for emit, but keep the raw typed
    // strings in state so the inputs stay editable. Empty fields fall back to the defaults.
    const rawSize = nextOptions.variableName
    const rawLeft = nextOptions.offsetLeftVariableName ?? shapeOffsetLeftVariableNameRef.current
    const rawTop = nextOptions.offsetTopVariableName ?? shapeOffsetTopVariableNameRef.current
    const normalizedOptions: ShapeScaleOptions = {
      useVariable: true,
      variableName: sanitizeShapeScaleVariableName(rawSize) || DEFAULT_SHAPE_SCALE_VARIABLE_NAME,
      offsetLeftVariableName: sanitizeShapeScaleVariableName(rawLeft) || DEFAULT_SHAPE_OFFSET_LEFT_VARIABLE_NAME,
      offsetTopVariableName: sanitizeShapeScaleVariableName(rawTop) || DEFAULT_SHAPE_OFFSET_TOP_VARIABLE_NAME,
    }

    shapeScaleUseVariableRef.current = true
    shapeScaleVariableNameRef.current = rawSize
    shapeOffsetLeftVariableNameRef.current = rawLeft
    shapeOffsetTopVariableNameRef.current = rawTop
    setShapeScaleUseVariable(true)
    setShapeScaleVariableName(rawSize)
    setShapeOffsetLeftVariableName(rawLeft)
    setShapeOffsetTopVariableName(rawTop)

    if (currentShape.kind !== 'shape') return

    const currentCache = matchingPastedSvgCacheForShape(currentShape, previousOptions) ||
      cacheFromShapeFitVariants(currentShape, previousOptions)
    const nextCache = currentCache ? normalizeShapeFitCache(currentCache, normalizedOptions) : null
    if (nextCache) pastedShapeSvgCacheRef.current = nextCache

    if (shapeFitModeRef.current !== 'contain') return

    const nextShape = nextCache?.contain || normalizeContainShapeCoordinates(currentShape, normalizedOptions)
    applyPastedSvgClipPath(nextShape, { shapeSvgCache: nextCache, shapeFitMode: 'contain' })
  }

  const guidePointForHandle = (targetShape: ClipShape, handle: HandleTarget, circleAngle = circleRadiusAngleRef.current): Point | null => {
    if (targetShape.kind === 'raw' && targetShape.editable && canvasRef.current) {
      return rawEditableHandlePoint(targetShape.editable, handle, canvasRef.current)
    }

    if (handle.kind === 'polygon-point' && targetShape.kind === 'polygon') {
      return targetShape.points[handle.index] || null
    }

    if (handle.kind === 'circle-center' && targetShape.kind === 'circle') {
      return { x: targetShape.cx, y: targetShape.cy }
    }

    if (handle.kind === 'circle-radius' && targetShape.kind === 'circle') {
      return {
        x: targetShape.cx + Math.cos(circleAngle) * targetShape.radius,
        y: targetShape.cy + Math.sin(circleAngle) * targetShape.radius,
      }
    }

    if (handle.kind === 'ellipse-center' && targetShape.kind === 'ellipse') {
      return { x: targetShape.cx, y: targetShape.cy }
    }

    if (handle.kind === 'ellipse-rx' && targetShape.kind === 'ellipse') {
      return { x: targetShape.cx + targetShape.rx, y: targetShape.cy }
    }

    if (handle.kind === 'ellipse-ry' && targetShape.kind === 'ellipse') {
      return { x: targetShape.cx, y: targetShape.cy + targetShape.ry }
    }

    if (targetShape.kind !== 'inset') return null

    const { x0, y0, x1, y1, width, height } = insetBox(targetShape)
    if (handle.kind === 'inset-top') return { x: x0 + width / 2, y: targetShape.top }
    if (handle.kind === 'inset-right') return { x: 100 - targetShape.right, y: y0 + height / 2 }
    if (handle.kind === 'inset-bottom') return { x: x0 + width / 2, y: 100 - targetShape.bottom }
    if (handle.kind === 'inset-left') return { x: targetShape.left, y: y0 + height / 2 }

    if (handle.kind === 'inset-radius') {
      const radius = targetShape.radii[handle.corner]
      const canvasRadius = insetRadiusToCanvas(targetShape, radius)
      if (handle.corner === 'topLeft') return { x: targetShape.left + canvasRadius.x, y: targetShape.top + canvasRadius.y }
      if (handle.corner === 'topRight') return { x: x1 - canvasRadius.x, y: targetShape.top + canvasRadius.y }
      if (handle.corner === 'bottomRight') return { x: x1 - canvasRadius.x, y: y1 - canvasRadius.y }
      return { x: targetShape.left + canvasRadius.x, y: y1 - canvasRadius.y }
    }

    return null
  }

  const targetWithDragOrigin = (target: DragTarget, pointer: Point): DragTarget => {
    const handlePoint = guidePointForHandle(target.before, handleFromDragTarget(target))
    return handlePoint
      ? { ...target, dragOrigin: { pointer, handle: handlePoint } }
      : target
  }

  const dragPointForTarget = (target: DragTarget, rawPoint: Point) => {
    const origin = target.dragOrigin
    if (!origin) return rawPoint

    return {
      x: origin.handle.x + rawPoint.x - origin.pointer.x,
      y: origin.handle.y + rawPoint.y - origin.pointer.y,
    }
  }

  const keyboardGuidesForHandles = (
    targetShape: ClipShape,
    handles: HandleTarget[],
    circleAngle = circleRadiusAngleRef.current,
  ) => {
    const guides = handles.map((handle) => {
      const point = guidePointForHandle(targetShape, handle, circleAngle)
      if (!point) return emptySnapGuides()

      if (targetShape.kind === 'inset' && handle.kind === 'inset-radius') {
        const { x0, y0, x1, y1, width, height } = insetBox(targetShape)
        return pointAlignmentGuides(
          point,
          [0, x0, x0 + width / 2, 50, x1, 100],
          [0, y0, y0 + height / 2, 50, y1, 100],
        )
      }

      return pointAlignmentGuides(point, [0, 50, 100], [0, 50, 100])
    })

    return mergeSnapGuides(...guides)
  }

  const moveHandleWithKeyboard = (handle: HandleTarget, key: string, modifiers: KeyboardModifiers) => {
    if (!isArrowKey(key)) return false

    const currentShape = shapeRef.current
    const insetModifierMode = syncInsetModifierMode(modifiers)
    const insetRadiusMode = insetModifierMode
    const insetSideMode = insetModifierMode
    const insetRadiusUnlocked = modifiers.radiusUnlocked ?? radiusUnlockKeyPressedRef.current
    const polygonPointIndexes = getPolygonSelectionIndexes(handle)
    const result = updateShapeForKeyboard(currentShape, handle, key, {
      canvas: canvasRef.current,
      circleRadiusAngle: circleRadiusAngleRef.current,
      insetRadiusMode,
      insetRadiusUnlocked,
      insetSideMode,
      ellipseScaleProportional: modifiers.shiftKey,
      polygonPointIndexes,
      step: spaceKeyPressedRef.current ? KEYBOARD_FAST_STEP : KEYBOARD_STEP,
    })
    const shapeChanged = !shapesEqual(currentShape, result.shape)
    const angleChanged = typeof result.circleRadiusAngle === 'number' &&
      Math.abs(result.circleRadiusAngle - circleRadiusAngleRef.current) > 0.0001

    if (!shapeChanged && !angleChanged) return false

    if (typeof result.circleRadiusAngle === 'number') {
      circleRadiusAngleRef.current = result.circleRadiusAngle
      setCircleRadiusAngle(result.circleRadiusAngle)
    }
    if (shapeChanged) {
      shapeRef.current = result.shape
      setShape(result.shape)
      commit(result.shape)
      syncPresetForShape(result.shape)
    }
    const nextCircleAngle = result.circleRadiusAngle ?? circleRadiusAngleRef.current
    const guideHandles = isPolygonPointHandle(handle) && polygonPointIndexes.length
      ? polygonPointIndexes.map((index) => ({ kind: 'polygon-point' as const, index }))
      : [handle]
    showSnapGuides(keyboardGuidesForHandles(result.shape, guideHandles, nextCircleAngle))
    return true
  }

  const moveShapeWithKeyboard = (key: ArrowKey) => {
    const currentShape = shapeRef.current
    if (currentShape.kind !== 'shape') return false

    const bounds = shapeCssBounds(currentShape)
    if (!bounds) return false

    const delta = arrowDelta(key, spaceKeyPressedRef.current ? KEYBOARD_FAST_STEP : KEYBOARD_STEP)
    if (!delta) return false

    const fitMode: ShapeFitMode = shapeFitModeRef.current === 'contain' || hasContainerQueryUnit(currentShape.value)
      ? 'contain'
      : 'stretch'
    const containModel = fitMode === 'contain' ? containModelFromShape(currentShape) : null
    const next = containModel
      ? shapeFromContainModel(currentShape, moveContainModel(containModel, delta.x, delta.y))
      : transformShapeCanvasPoints(
          currentShape,
          fitMode,
          currentShapeScaleOptions(),
          (point) => ({ x: point.x + delta.x, y: point.y + delta.y }),
        )
    if (!next || shapesEqual(currentShape, next)) return false

    const nextBounds = shapeCssBounds(next)
    showSnapGuides(nextBounds ? shapeSnapGuidesForBounds(nextBounds) : emptySnapGuides())
    clearPastedShapeSvgCache()
    shapeRef.current = next
    setShape(next)
    commit(next)
    setActivePreset('Shape')
    return true
  }

  const runKeyboardMoveTick = () => {
    const handle = selectedHandleRef.current
    const shapeSelected = isShapeTransformSelectedRef.current
    if ((!handle && !shapeSelected) || isInListbox(document.activeElement)) {
      stopKeyboardMoveLoop()
      return
    }

    const keys = ARROW_KEYS.filter((key) => pressedArrowKeysRef.current.has(key))
    if (!keys.length) {
      stopKeyboardMoveLoop(false)
      return
    }

    keys.forEach((key) => {
      if (handle) {
        moveHandleWithKeyboard(handle, key, keyboardModifiersRef.current)
      } else if (shapeSelected) {
        moveShapeWithKeyboard(key)
      }
    })
  }

  const startKeyboardMoveLoop = () => {
    if (keyboardMoveDelayTimerRef.current !== null || keyboardMoveTimerRef.current !== null) return
    keyboardMoveDelayTimerRef.current = window.setTimeout(() => {
      keyboardMoveDelayTimerRef.current = null
      runKeyboardMoveTick()
      keyboardMoveTimerRef.current = window.setInterval(runKeyboardMoveTick, KEYBOARD_REPEAT_MS)
    }, KEYBOARD_REPEAT_DELAY_MS)
  }

  const updateKeyboardModifierRefs = (modifiers: KeyboardModifiers) => {
    keyboardModifiersRef.current = {
      altKey: modifiers.altKey,
      shiftKey: modifiers.shiftKey,
      radiusUnlocked: modifiers.radiusUnlocked ?? radiusUnlockKeyPressedRef.current,
    }
    if (isInsetHandle(selectedHandleRef.current)) {
      syncInsetModifierMode(keyboardModifiersRef.current)
    }
  }

  const pressKeyboardMoveKey = (handle: HandleTarget, key: ArrowKey, modifiers: KeyboardModifiers) => {
    updateKeyboardModifierRefs(modifiers)
    selectHandleForKeyboard(handle)
    const wasPressed = pressedArrowKeysRef.current.has(key)
    pressedArrowKeysRef.current.add(key)
    if (!wasPressed) {
      moveHandleWithKeyboard(handle, key, keyboardModifiersRef.current)
    }
    startKeyboardMoveLoop()
  }

  const pressShapeMoveKey = (key: ArrowKey, modifiers: KeyboardModifiers) => {
    updateKeyboardModifierRefs(modifiers)
    setShapeTransformSelection(true)
    const wasPressed = pressedArrowKeysRef.current.has(key)
    pressedArrowKeysRef.current.add(key)
    if (!wasPressed) {
      moveShapeWithKeyboard(key)
    }
    startKeyboardMoveLoop()
  }

  const releaseKeyboardMoveKey = (key: ArrowKey, modifiers: KeyboardModifiers) => {
    updateKeyboardModifierRefs(modifiers)
    pressedArrowKeysRef.current.delete(key)
    if (!pressedArrowKeysRef.current.size) {
      stopKeyboardMoveLoop(false)
    }
  }

  useEffect(() => {
    const updateShapeTransformDrag = (e: PointerEvent) => {
      const drag = shapeTransformDragRef.current
      if (!drag) return false
      if (e.pointerId !== drag.pointerId) return true

      const point = canvasPointFromClient(e.clientX, e.clientY)
      if (!point) return true

      updateKeyboardModifierRefs(e)
      const next = shapeFromTransformDrag(drag, point, keyboardModifiersRef.current)
      if (!next || shapesEqual(shapeRef.current, next)) return true

      shapeRef.current = next
      setShape(next)
      setActivePreset('Shape')
      return true
    }

    const updatePolygonSelectionDrag = (e: PointerEvent) => {
      const selection = polygonSelectionDragRef.current
      if (!selection) return false
      if (e.pointerId !== selection.pointerId) return true

      const point = canvasPointFromClient(e.clientX, e.clientY)
      if (!point) return true

      selection.current = point
      const dx = e.clientX - selection.startClient.x
      const dy = e.clientY - selection.startClient.y
      if (!selection.didMove && Math.hypot(dx, dy) >= SELECTION_DRAG_THRESHOLD_PX) {
        selection.didMove = true
      }

      if (selection.didMove) {
        const rect = rectFromPoints(selection.start, selection.current)
        setSelectionRect(rect)
        applyPolygonSelectionRect(selection)
      }

      return true
    }

    const onMove = (e: PointerEvent) => {
      if (shapeTransformDragRef.current && updateShapeTransformDrag(e)) return
      if (polygonSelectionDragRef.current && updatePolygonSelectionDrag(e)) return

      let target = dragTargetRef.current
      if (!target || !canvasRef.current) return
      if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return
      if (e.pointerType === 'mouse' && e.buttons === 0) {
        finishDrag()
        return
      }
      const rect = canvasRef.current.getBoundingClientRect()
      const rawX = ((e.clientX - rect.left) / rect.width) * 100
      const rawY = ((e.clientY - rect.top) / rect.height) * 100
      const rawPoint = { x: rawX, y: rawY }

      if (target.kind === 'polygon-point' && e.altKey && !target.optionDuplicated && target.before.kind === 'polygon') {
        const beforeShape = target.before
        const originalPoint = beforeShape.points[target.index]
        if (originalPoint) {
          const currentShape = shapeRef.current
          const draggedPoint = currentShape.kind === 'polygon'
            ? currentShape.points[target.index] || originalPoint
            : originalPoint
          const duplicatePoint = pointsNearlyEqual(draggedPoint, originalPoint)
            ? offsetDuplicatePoint(originalPoint)
            : draggedPoint
          const duplicateIndex = target.index + 1
          const duplicateShape: PolygonShape = {
            kind: 'polygon',
            points: [
              ...beforeShape.points.slice(0, duplicateIndex),
              duplicatePoint,
              ...beforeShape.points.slice(duplicateIndex),
            ],
          }
          const duplicateHandle: HandleTarget = { kind: 'polygon-point', index: duplicateIndex }
          insertPolygonPointColor(duplicateIndex, beforeShape.points.length)
          setHandleSelection(duplicateHandle)
          shapeRef.current = duplicateShape
          setShape(duplicateShape)
          target = {
            ...duplicateHandle,
            before: duplicateShape,
            polygonPointIndexes: [duplicateIndex],
            optionDuplicated: true,
            dragOrigin: { pointer: rawPoint, handle: duplicatePoint },
          }
          dragTargetRef.current = target
        }
      }

      const dragPoint = dragPointForTarget(target, rawPoint)
      const snapResult = snapDragPointForTarget(shapeRef.current, target, dragPoint.x, dragPoint.y)
      const snappedPoint = snapResult.point
      const { x, y } = snappedPoint
      if (target.kind === 'circle-radius' && shapeRef.current.kind === 'circle') {
        const dx = x - shapeRef.current.cx
        const dy = y - shapeRef.current.cy
        if (Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1) {
          const nextAngle = Math.atan2(dy, dx)
          circleRadiusAngleRef.current = nextAngle
          setCircleRadiusAngle(nextAngle)
        }
      }
      const insetModifierMode = syncInsetModifierMode(e)
      const insetRadiusMode = insetModifierMode
      const insetSideMode = insetModifierMode
      const insetRadiusUnlocked = radiusUnlockKeyPressedRef.current
      setShape((current) => {
        const dragShape = target.kind === 'polygon-point' &&
          target.before.kind === 'polygon' &&
          current.kind === 'polygon' &&
          target.before.points.length > current.points.length
          ? target.before
          : current
        const activeDragPoint = dragPointForTarget(target, rawPoint)
        const activeSnapResult = dragShape === shapeRef.current
          ? snapResult
          : snapDragPointForTarget(dragShape, target, activeDragPoint.x, activeDragPoint.y)
        showSnapGuides(activeSnapResult.guides)
        const point = activeSnapResult.point
        const next = updateShapeForDrag(dragShape, target, point.x, point.y, { canvas: canvasRef.current, insetRadiusMode, insetRadiusUnlocked, insetSideMode, ellipseScaleProportional: e.shiftKey })
        if (!shapesClose(dragShape, next)) {
          setActivePreset(matchPreset(next) || NONE_PRESET)
        }
        shapeRef.current = next
        return next
      })
    }
    const onUp = (e: PointerEvent) => {
      const shapeTransform = shapeTransformDragRef.current
      if (shapeTransform) {
        if (e.pointerId !== shapeTransform.pointerId) return
        updateShapeTransformDrag(e)
        finishShapeTransformDrag(true)
        return
      }
      const selection = polygonSelectionDragRef.current
      if (selection) {
        if (e.pointerId !== selection.pointerId) return
        updatePolygonSelectionDrag(e)
        finishPolygonSelectionDrag(true)
        return
      }
      if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return
      finishDrag(true, e)
    }
    const onCancel = (e: PointerEvent) => {
      const shapeTransform = shapeTransformDragRef.current
      if (shapeTransform) {
        if (e.pointerId !== shapeTransform.pointerId) return
        finishShapeTransformDrag(false)
        return
      }
      const selection = polygonSelectionDragRef.current
      if (selection) {
        if (e.pointerId !== selection.pointerId) return
        finishPolygonSelectionDrag(false)
        return
      }
      if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return
      finishDrag(false, e)
    }
    const onBlur = () => {
      if (shapeTransformDragRef.current) {
        finishShapeTransformDrag(false)
        return
      }
      if (polygonSelectionDragRef.current) {
        finishPolygonSelectionDrag(false)
        return
      }
      finishDrag(false)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  useEffect(() => {
    setShortcutHelpPortalTarget(document.getElementById('clip-path_header-shortcuts'))
  }, [])

  useEffect(() => {
    if (!isClipPathLabelMenuOpen) return

    const onPointerDown = (event: MouseEvent) => {
      // eslint-disable-next-line local/no-unvalidated-assertion
      if (clipPathLabelRef.current?.contains(event.target as Node)) return
      setIsClipPathLabelMenuOpen(false)
    }

    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [isClipPathLabelMenuOpen])

  useEffect(() => {
    if (!isShortcutHelpOpen) return

    const onPointerDown = (event: MouseEvent) => {
      // eslint-disable-next-line local/no-unvalidated-assertion
      if (shortcutHelpRef.current?.contains(event.target as Node)) return
      setIsShortcutHelpOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsShortcutHelpOpen(false)
    }

    document.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown) // widget-local: Escape closes the shortcut help.
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [isShortcutHelpOpen])

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if ((!selectedHandleRef.current && !isShapeTransformSelectedRef.current) || dragTargetRef.current || shapeTransformDragRef.current) return
      const target = event.target
      if (target instanceof Element && target.closest('.clip-path_handle')) return
      if (target instanceof Element && target.closest('.clip-path_shape-move')) return
      if (target instanceof Element && target.closest('.clip-path_shape-resize')) return
      if (target instanceof Element && target.closest('.code-editor')) return
      if (isShapeTransformSelectedRef.current) setShapeTransformSelection(false)
      selectHandle(null)
    }

    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [])

  useLayoutEffect(() => {
    const updateBounds = () => {
      const canvas = canvasRef.current
      const wrap = canvasWrapRef.current
      if (!canvas || !wrap) return

      const canvasRect = canvas.getBoundingClientRect()
      if (canvasRect.width <= 0 || canvasRect.height <= 0) return
      const nextSize = { width: canvasRect.width, height: canvasRect.height }
      setCanvasSize((current) => (
        current &&
        Math.abs(current.width - nextSize.width) < 0.1 &&
        Math.abs(current.height - nextSize.height) < 0.1
          ? current
          : nextSize
      ))

      const wrapRect = wrap.getBoundingClientRect()
      const handleRadius = HANDLE_SIZE_PX / 2
      const nextBounds = {
        minX: ((wrapRect.left - canvasRect.left + handleRadius) / canvasRect.width) * 100,
        maxX: ((wrapRect.right - canvasRect.left - handleRadius) / canvasRect.width) * 100,
        minY: ((wrapRect.top - canvasRect.top + handleRadius) / canvasRect.height) * 100,
        maxY: ((wrapRect.bottom - canvasRect.top - handleRadius) / canvasRect.height) * 100,
      }

      setHandleBounds((current) => (boundsClose(current, nextBounds) ? current : nextBounds))
    }

    updateBounds()

    let observer: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateBounds)
      if (canvasRef.current) observer.observe(canvasRef.current)
      if (canvasWrapRef.current) observer.observe(canvasWrapRef.current)
    }

    window.addEventListener('resize', updateBounds)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', updateBounds)
    }
  }, [])

  useEffect(() => {
    if (codeChangedShapeRef.current) {
      codeChangedShapeRef.current = false
      return
    }

    setCodeValue(formatCodeValue(shape))
  }, [css, shape])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isInTextField(e.target)) return
      const mod = e.metaKey || e.ctrlKey
      const key = e.key.toLowerCase()

      if (!mod && (key === 'backspace' || key === 'delete')) {
        if (getActivePolygonSelection().length) {
          e.preventDefault()
          deleteSelectedPolygonPoints()
        }
        return
      }

      if (!mod) return

      if (key === 'd' && !e.shiftKey) {
        if (duplicateSelectedPolygonPoint()) e.preventDefault()
        return
      }

      if (key === 'z' && !e.shiftKey) {
        e.preventDefault()
        undo()
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault()
        redo()
      }
    }
    // widget-local: the clip-path editor's own point editing — undo, redo,
    // duplicate and delete of polygon points. It shadows the app's commands on the
    // same keys while the editor is open, which makes it a widget binding on a
    // command's accelerator rather than a command of its own.
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const text = event.clipboardData?.getData('text/plain') || ''
      const html = event.clipboardData?.getData('text/html') || ''
      const next = parseSvgClipPathPolygon(text) || parseSvgClipPathPolygon(html)
      if (!next) {
        const fitMode = shapeFitModeRef.current
        const nextShape = parseClipboardSvgShape(text, html, fitMode)
        if (!nextShape) return

        event.preventDefault()
        event.stopPropagation()
        applyPastedSvgClipPath(nextShape.shape, { shapeSvgCache: nextShape.cache, shapeFitMode: fitMode })
        return
      }

      event.preventDefault()
      event.stopPropagation()
      clearPastedShapeSvgCache()
      applyPastedSvgClipPath(next)
    }

    window.addEventListener('paste', onPaste, true)
    return () => window.removeEventListener('paste', onPaste, true)
  }, [])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (handledKeyboardEventsRef.current.has(e)) return
      if (e.metaKey || e.ctrlKey || isInListbox(e.target)) return

      const target = e.target
      const handle = selectedHandleRef.current
      const shapeSelected = isShapeTransformSelectedRef.current
      const shouldIgnore = isInTextField(target) && !dragTargetRef.current
      const isHandleTarget = target instanceof Element && Boolean(target.closest('.clip-path_handle'))

      if (isRadiusUnlockKey(e.key, e.code)) {
        if (!shouldIgnore) {
          radiusUnlockKeyPressedRef.current = true
          updateKeyboardModifierRefs({ altKey: e.altKey, shiftKey: e.shiftKey, radiusUnlocked: true })
        }
        return
      }

      if ((!handle && !shapeSelected) || shouldIgnore) return

      if (isHandleTarget && (isSpaceKey(e.key, e.code) || isArrowKey(e.key))) return

      updateKeyboardModifierRefs(e)

      if (isSpaceKey(e.key, e.code)) {
        e.preventDefault()
        spaceKeyPressedRef.current = true
        return
      }

      if (!isArrowKey(e.key)) return

      e.preventDefault()
      if (handle) {
        pressKeyboardMoveKey(handle, e.key, e)
      } else {
        pressShapeMoveKey(e.key, e)
      }
    }

    const onKeyUp = (e: KeyboardEvent) => {
      if (handledKeyboardEventsRef.current.has(e)) return
      // eslint-disable-next-line local/no-unvalidated-assertion
      const target = e.target as HTMLElement | null
      const isHandleTarget = target instanceof Element && Boolean(target.closest('.clip-path_handle'))

      if (isRadiusUnlockKey(e.key, e.code)) {
        radiusUnlockKeyPressedRef.current = false
        updateKeyboardModifierRefs({ altKey: e.altKey, shiftKey: e.shiftKey, radiusUnlocked: false })
        return
      }

      if (isHandleTarget && (isSpaceKey(e.key, e.code) || isArrowKey(e.key))) return

      if (isSpaceKey(e.key, e.code)) {
        spaceKeyPressedRef.current = false
        if (selectedHandleRef.current || isShapeTransformSelectedRef.current) e.preventDefault()
        return
      }

      updateKeyboardModifierRefs(e)
      if (!isArrowKey(e.key)) return

      releaseKeyboardMoveKey(e.key, e)
    }

    const onBlur = () => {
      spaceKeyPressedRef.current = false
      radiusUnlockKeyPressedRef.current = false
      keyboardModifiersRef.current = { altKey: false, shiftKey: false, radiusUnlocked: false }
      stopKeyboardMoveLoop()
      setActiveInsetModifierMode('single')
    }

    // widget-local: keyboard nudging of the selected clip-path handle — arrows to
    // move, Space to drag, Option and Shift to modify. The keyup below is the
    // other half of the same binding.
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  // A shape opened from the panel needs its point colours and shape() fit mode.
  useEffect(() => {
    syncPolygonPointColorsForShape(initialShape, [])
    syncShapeFitModeForLoadedShape(initialShape)
  }, [])

  useEffect(() => {
    writerRef.current?.request(css)
  }, [css])

  useEffect(() => {
    return () => {
      writerRef.current?.dispose()
      if (codeTransitionTimerRef.current !== null) {
        window.clearTimeout(codeTransitionTimerRef.current)
        codeTransitionTimerRef.current = null
      }
      stopKeyboardMoveLoop()
    }
  }, [])

  const selectedPresetShape = PRESETS[activePreset] || shape
  const handleDisplayColorClass = (handle: HandleTarget) => {
    const codeColorClass = codeHandleColorClasses.get(handleKey(handle))
    if (codeColorClass) return codeColorClass
    if (handle.kind === 'polygon-point') return polygonPointColorClass(handle.index, polygonPointColors)
    if (handle.kind === 'inset-radius' && shape.kind === 'inset' && !hasRoundedCorners(shape.radii)) {
      return HANDLE_COLOR_CLASSES[4]
    }
    return handleColorClass(handle)
  }
  const handleClassName = (handle: HandleTarget, extra?: string) => [
    'clip-path_handle',
    handleDisplayColorClass(handle),
    extra,
    handlesMatch(selectedHandle, handle) || selectedCodeHandles.some((selected) => handlesMatch(selected, handle)) ? 'is-selected' : '',
    isInsetHandleAffected(selectedHandle, handle, activeInsetModifierMode) ? 'is-affected' : '',
  ].filter(Boolean).join(' ')
  const isHandleSelected = (handle: HandleTarget) => (
    handlesMatch(selectedHandle, handle) ||
    selectedCodeHandles.some((selected) => handlesMatch(selected, handle))
  )

  const onAddPoint = (e: React.MouseEvent) => {
    if (!canvasRef.current || shape.kind !== 'polygon') return
    const rect = canvasRef.current.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * 100
    const y = ((e.clientY - rect.top) / rect.height) * 100
    insertPolygonPointColor(shape.points.length, shape.points.length)
    setShape((current) => {
      if (current.kind !== 'polygon') return current
      const next: ClipShape = { kind: 'polygon', points: [...current.points, { x, y }] }
      shapeRef.current = next
      commit(next)
      return next
    })
    setActivePreset('Polygon')
  }

  const onRemovePoint = (index: number) => {
    if (shape.kind !== 'polygon' || shape.points.length <= 3) return
    const indexesToDelete = new Set([index])
    const previousOldIndex = previousSurvivingPolygonIndex(shape.points.length, indexesToDelete, index)
    const previousNewIndex = previousOldIndex === null
      ? null
      : remapPolygonIndexAfterDelete(previousOldIndex, indexesToDelete)
    const nextSelectedHandle: HandleTarget | null = previousNewIndex === null
      ? null
      : { kind: 'polygon-point', index: previousNewIndex }
    const next: ClipShape = {
      kind: 'polygon',
      points: shape.points.filter((_, i) => i !== index),
    }
    const nextColors = normalizePolygonPointColors(shape.points.length, polygonPointColorsRef.current)
      .filter((_, i) => i !== index)

    setHandleSelection(nextSelectedHandle)
    syncPolygonPointColors(nextColors)
    shapeRef.current = next
    setShape(next)
    commit(next)
    setActivePreset('Polygon')
    if (nextSelectedHandle) focusSelectedHandle()
  }

  const beginPolygonSelectionDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (dragTargetRef.current || polygonSelectionDragRef.current) return
    if (shapeRef.current.kind !== 'polygon') return
    if (e.target instanceof Element && e.target.closest('.clip-path_handle')) return

    const start = canvasPointFromClient(e.clientX, e.clientY)
    if (!start) return

    stopCodeTransition()
    stopKeyboardMoveLoop()
    const baseHandles = e.shiftKey
      ? selectedHandlesRef.current.filter(isPolygonPointHandle)
      : []

    polygonSelectionDragRef.current = {
      pointerId: e.pointerId,
      start,
      current: start,
      startClient: { x: e.clientX, y: e.clientY },
      didMove: false,
      additive: e.shiftKey,
      baseHandles,
    }
    setSelectionRect(null)
    activePointerIdRef.current = e.pointerId
    activePointerCaptureRef.current = e.currentTarget

    try {
      e.currentTarget.setPointerCapture(e.pointerId)
      e.currentTarget.addEventListener('lostpointercapture', () => finishPolygonSelectionDrag(false), { once: true })
    } catch {
      /* setPointerCapture can fail if the host has already cancelled the pointer */
    }
  }

  const beginShapeTransformDrag = (
    mode: ShapeTransformDrag['mode'],
    corner?: CornerName,
  ) => (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (dragTargetRef.current || polygonSelectionDragRef.current || shapeTransformDragRef.current) return

    const currentShape = shapeRef.current
    if (currentShape.kind !== 'shape') return
    if (shapeFitModeRef.current === 'stretch' && !hasContainerQueryUnit(currentShape.value)) return

    const start = canvasPointFromClient(e.clientX, e.clientY)
    const bounds = shapeCssBounds(currentShape)
    if (!start || !bounds) return

    e.preventDefault()
    e.stopPropagation()
    clearPastedShapeSvgCache()
    selectHandle(null)
    stopCodeTransition()
    stopKeyboardMoveLoop()
    setShapeTransformSelection(true)

    const fitMode: ShapeFitMode = shapeFitModeRef.current === 'contain' || hasContainerQueryUnit(currentShape.value)
      ? 'contain'
      : 'stretch'
    shapeTransformDragRef.current = {
      pointerId: e.pointerId,
      mode,
      corner,
      start,
      before: currentShape,
      bounds,
      fitMode,
      scaleOptions: currentShapeScaleOptions(),
    }
    activePointerIdRef.current = e.pointerId
    activePointerCaptureRef.current = e.currentTarget

    try {
      e.currentTarget.setPointerCapture(e.pointerId)
      e.currentTarget.addEventListener('lostpointercapture', () => finishShapeTransformDrag(false), { once: true })
    } catch {
      /* setPointerCapture can fail if the host has already cancelled the pointer */
    }
  }

  const beginDrag = (target: DragTarget) => (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const pointerStart = canvasPointFromClient(e.clientX, e.clientY)
    if (!pointerStart) return

    e.preventDefault()
    e.currentTarget.focus({ preventScroll: true })
    let handle = handleFromDragTarget(target)
    let dragStartTarget = target
    let nextSelection: HandleTarget[]

    if (target.kind === 'polygon-point' && e.altKey) {
      const duplicate = duplicatePolygonPoint(target.index, { commitChange: false, selectDuplicate: false })
      if (duplicate) {
        handle = duplicate.handle
        dragStartTarget = { ...duplicate.handle, before: duplicate.shape, optionDuplicated: true }
        setHandleSelection(duplicate.handle)
        nextSelection = [duplicate.handle]
      } else {
        nextSelection = selectHandleFromPointer(handle, e.shiftKey)
      }
    } else {
      nextSelection = selectHandleFromPointer(handle, e.shiftKey)
    }

    const selectedPolygonIndexes = isPolygonPointHandle(handle)
      ? nextSelection.filter(isPolygonPointHandle).map((selected) => selected.index)
      : undefined
    const nextTarget = selectedPolygonIndexes?.length
      ? { ...dragStartTarget, polygonPointIndexes: selectedPolygonIndexes }
      : dragStartTarget

    if (nextTarget.kind === 'polygon-point') {
      const projectionIndexes = nextTarget.polygonPointIndexes || [nextTarget.index]
      projectionIndexes.forEach((index) => {
        polygonDisplayProjectionsRef.current.delete(index)
      })
    }
    syncInsetModifierMode(e)
    stopCodeTransition()
    dragTargetRef.current = targetWithDragOrigin(nextTarget, pointerStart)
    activePointerIdRef.current = e.pointerId
    activePointerCaptureRef.current = e.currentTarget
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
      e.currentTarget.addEventListener('lostpointercapture', () => finishDrag(false), { once: true })
    } catch {
      /* setPointerCapture can fail if the host has already cancelled the pointer */
    }
  }

  const onHandleKeyDown = (handle: HandleTarget) => (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (isSpaceKey(e.key, e.code)) {
      handledKeyboardEventsRef.current.add(e.nativeEvent)
      stopKeyboardEvent(e)
      selectHandleForKeyboard(handle)
      spaceKeyPressedRef.current = true
      return
    }

    if (!isArrowKey(e.key) || e.metaKey || e.ctrlKey) return
    handledKeyboardEventsRef.current.add(e.nativeEvent)
    stopKeyboardEvent(e)
    pressKeyboardMoveKey(handle, e.key, e)
  }

  const onHandleKeyUp = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (isSpaceKey(e.key, e.code)) {
      handledKeyboardEventsRef.current.add(e.nativeEvent)
      stopKeyboardEvent(e)
      spaceKeyPressedRef.current = false
      return
    }

    updateKeyboardModifierRefs(e)
    if (!isArrowKey(e.key)) return

    handledKeyboardEventsRef.current.add(e.nativeEvent)
    stopKeyboardEvent(e)
    releaseKeyboardMoveKey(e.key, e)
  }

  const insetWidth = shape.kind === 'inset' ? 100 - shape.left - shape.right : 0
  const insetHeight = shape.kind === 'inset' ? 100 - shape.top - shape.bottom : 0
  const insetCenterX = shape.kind === 'inset' ? shape.left + insetWidth / 2 : 0
  const insetCenterY = shape.kind === 'inset' ? shape.top + insetHeight / 2 : 0
  const insetRadii = shape.kind === 'inset' ? shape.radii : makeInsetRadii(0)
  const insetRadiusHandlePosition = (corner: CornerName) => {
    const radius = insetRadii[corner]
    if (shape.kind !== 'inset') return { x: 0, y: 0 }
    const canvasRadius = insetRadiusToCanvas(shape, radius)
    if (corner === 'topLeft') return { x: shape.left + canvasRadius.x, y: shape.top + canvasRadius.y }
    if (corner === 'topRight') return { x: 100 - shape.right - canvasRadius.x, y: shape.top + canvasRadius.y }
    if (corner === 'bottomRight') return { x: 100 - shape.right - canvasRadius.x, y: 100 - shape.bottom - canvasRadius.y }
    return { x: shape.left + canvasRadius.x, y: 100 - shape.bottom - canvasRadius.y }
  }
  const circleRadiusHandleX = shape.kind === 'circle'
    ? shape.cx + Math.cos(circleRadiusAngle) * shape.radius
    : 0
  const circleRadiusHandleY = shape.kind === 'circle'
    ? shape.cy + Math.sin(circleRadiusAngle) * shape.radius
    : 0
  const handlePositionStyle = (x: number, y: number) => {
    const nextX = handleBounds && handleBounds.minX <= handleBounds.maxX
      ? clampValue(x, handleBounds.minX, handleBounds.maxX)
      : x
    const nextY = handleBounds && handleBounds.minY <= handleBounds.maxY
      ? clampValue(y, handleBounds.minY, handleBounds.maxY)
      : y
    return { left: `${nextX}%`, top: `${nextY}%` }
  }
  const handleCssPositionStyle = (x: string, y: string) => {
    const previewX = canvasSize ? previewCssCoordinateToken(x, 'x', canvasSize) : addPreviewVariableFallbacks(x)
    const previewY = canvasSize ? previewCssCoordinateToken(y, 'y', canvasSize) : addPreviewVariableFallbacks(y)
    const left = handleBounds && handleBounds.minX <= handleBounds.maxX
      ? `clamp(${handleBounds.minX}%, ${previewX}, ${handleBounds.maxX}%)`
      : previewX
    const top = handleBounds && handleBounds.minY <= handleBounds.maxY
      ? `clamp(${handleBounds.minY}%, ${previewY}, ${handleBounds.maxY}%)`
      : previewY
    return { left, top }
  }
  const activeShapeBounds = shape.kind === 'shape' ? shapeCssBounds(shape) : null
  const shapeBoundsStyle = activeShapeBounds ? {
    left: `${activeShapeBounds.left}%`,
    top: `${activeShapeBounds.top}%`,
    width: `${activeShapeBounds.width}%`,
    height: `${activeShapeBounds.height}%`,
  } : undefined

  const clipPathLabelClassName = [
    'clip-path_control-label',
    clipPathStyleOrigin === 'current' ? 'is-current' : '',
  ].filter(Boolean).join(' ')
  const presetControl = (
    <div
      className={[
        'clip-path_control-row',
        isClipPathLabelMenuOpen && clipPathStyleOrigin !== 'none' ? 'is-label-menu-open' : '',
        isShortcutHelpOpen ? 'is-shortcuts-open' : '',
      ].filter(Boolean).join(' ')}
    >
      <div className="clip-path_control-label-wrap" ref={clipPathLabelRef}>
        {clipPathStyleOrigin !== 'none' ? (
          <button
            id="clip-path_preset-label"
            type="button"
            className={`${clipPathLabelClassName} clip-path_control-label-button`}
            aria-haspopup="menu"
            aria-expanded={isClipPathLabelMenuOpen}
            onClick={onClipPathLabelClick}
          >
            Clip Path
          </button>
        ) : (
          <span className={clipPathLabelClassName} id="clip-path_preset-label">Clip Path</span>
        )}
        {isClipPathLabelMenuOpen && clipPathStyleOrigin === 'current' ? (
          <div className="clip-path_label-menu" role="menu">
            <button
              type="button"
              className="clip-path_label-menu-item"
              role="menuitem"
              onClick={() => resetEditingBreakpointClipPath()}
            >
              <RefreshIcon className="clip-path_label-menu-icon" />
              <span>Reset</span>
              <span className="clip-path_label-menu-shortcut">Option + click</span>
            </button>
          </div>
        ) : null}
      </div>
      <div className="clip-path_control-field">
        <Select
          value={activePreset}
          onChange={choosePreset}
          options={PRESET_OPTIONS}
          labelId="clip-path_preset-label"
          className="clip-path_preset-select"
        />
      </div>
    </div>
  )
  const shapeFitControl = activePreset === 'Shape' ? (
    <div className="clip-path_control-row clip-path_control-row--with-help">
      <label className="clip-path_control-label" id="clip-path_shape-fit-label">Fit</label>
      <div className="clip-path_control-field">
        <SegmentedControl<ShapeFitMode>
          ariaLabel="Fit"
          value={shapeFitMode}
          onChange={setShapeFitModeFromControl}
          options={[
            { value: 'contain', label: 'Scale' },
            { value: 'stretch', label: 'Stretch' },
          ]}
        />
      </div>
      {shapeFitMode === 'contain' ? (
        <p className="clip-path_control-help">
          <HelpCircleIcon className="clip-path_control-help-icon" />
          <span>Apply container-type: size; to the parent</span>
        </p>
      ) : null}
    </div>
  ) : null
  const renderShapeVariableLabel = (id: string, text: string, tip: string) => (
    <div className="clip-path_label-with-help">
      <label className="clip-path_control-label" id={id}>{text}</label>
      <PropDocHint text={tip} />
    </div>
  )
  const renderShapeVariableInput = (
    id: string,
    labelId: string,
    value: string,
    placeholder: string,
    apply: (name: string) => void,
  ) => (
    <div className="clip-path_control-field clip-path_variable-field">
      <input
        id={id}
        className="u-input clip-path_variable-input"
        value={value}
        onChange={(event) => apply(event.target.value)}
        onBlur={(event) => {
          const formatted = formatShapeVariableName(event.target.value)
          if (event.target.value !== formatted) apply(formatted)
        }}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        aria-labelledby={labelId}
      />
    </div>
  )
  const shapeScaleVariableControl = activePreset === 'Shape' && shapeFitMode === 'contain' ? (
    <>
      <div className="clip-path_control-row">
        {renderShapeVariableLabel(
          'clip-path_shape-variable-label',
          'Size',
          'This optional variable allows us to animate shape size or change size based on screen size',
        )}
        {renderShapeVariableInput(
          'clip-path_shape-variable-input',
          'clip-path_shape-variable-label',
          shapeScaleVariableName,
          SHAPE_SCALE_VARIABLE_PLACEHOLDER,
          (name) => setShapeScaleOptionsFromControl(currentShapeScaleOptions({ variableName: name })),
        )}
      </div>
      <div className="clip-path_control-row">
        {renderShapeVariableLabel(
          'clip-path_shape-offset-left-label',
          'Offset X',
          'Optional variable to animate or shift the shape horizontally (0 = left, 1 = right).',
        )}
        {renderShapeVariableInput(
          'clip-path_shape-offset-left-input',
          'clip-path_shape-offset-left-label',
          shapeOffsetLeftVariableName,
          SHAPE_OFFSET_LEFT_VARIABLE_PLACEHOLDER,
          (name) => setShapeScaleOptionsFromControl(currentShapeScaleOptions({ offsetLeftVariableName: name })),
        )}
      </div>
      <div className="clip-path_control-row">
        {renderShapeVariableLabel(
          'clip-path_shape-offset-top-label',
          'Offset Y',
          'Optional variable to animate or shift the shape vertically (0 = top, 1 = bottom).',
        )}
        {renderShapeVariableInput(
          'clip-path_shape-offset-top-input',
          'clip-path_shape-offset-top-label',
          shapeOffsetTopVariableName,
          SHAPE_OFFSET_TOP_VARIABLE_PLACEHOLDER,
          (name) => setShapeScaleOptionsFromControl(currentShapeScaleOptions({ offsetTopVariableName: name })),
        )}
      </div>
    </>
  ) : null

  const shortcutHelpControl = (
    <div className="clip-path_shortcuts" ref={shortcutHelpRef}>
      <button
        type="button"
        className="clip-path_shortcuts-button"
        aria-label="Show Clip Path shortcuts"
        aria-haspopup="dialog"
        aria-expanded={isShortcutHelpOpen}
        aria-controls="clip-path_shortcuts-popover"
        onClick={() => setIsShortcutHelpOpen((isOpen) => !isOpen)}
      >
        <QuestionIcon className="clip-path_shortcuts-icon" />
      </button>
      {isShortcutHelpOpen ? (
        <div
          id="clip-path_shortcuts-popover"
          className="clip-path_shortcuts-popover"
          role="dialog"
          aria-label="Clip Path shortcuts"
        >
          <div className="clip-path_shortcuts-header">
            <span className="clip-path_shortcuts-title">Shortcuts</span>
            <span className="clip-path_shortcuts-preset">
              <PresetIcon shape={selectedPresetShape} />
              <span className="clip-path_shortcuts-preset-name">{activePreset}</span>
            </span>
          </div>
          <div className="clip-path_shortcuts-body">
            {shortcutHelpGroups.map((group) => (
              <section className="clip-path_shortcuts-group" key={group.title}>
                <h3>{group.title}</h3>
                <dl>
                  {group.items.map((item) => (
                    <div key={`${group.title}-${item.keys}`}>
                      <dt>
                        {item.keys.split(' + ').map((key, index) => (
                          <kbd className="clip-path_shortcuts-key" key={index}>{key}</kbd>
                        ))}
                      </dt>
                      <dd>{item.description}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )


  return {
    activeShapeBounds,
    beginDrag,
    beginPolygonSelectionDrag,
    beginShapeTransformDrag,
    canvasRef,
    canvasWrapRef,
    circleRadiusHandleX,
    circleRadiusHandleY,
    codeValue,
    css,
    handleBounds,
    handleClassName,
    handleCssPositionStyle,
    handlePositionStyle,
    insetCenterX,
    insetCenterY,
    insetRadiusHandlePosition,
    isCodeTransitioning,
    isHandleSelected,
    isShapeTransformSelected,
    onAddPoint,
    onCodeChange,
    onCodeSelectionChange,
    onHandleKeyDown,
    onHandleKeyUp,
    onRemovePoint,
    polygonDisplayProjectionsRef,
    presetControl,
    previewCss,
    selectedCodeTokenHighlights,
    selectionRect,
    shape,
    shapeBoundsStyle,
    shapeFitControl,
    shapeFitMode,
    shapeScaleVariableControl,
    shortcutHelpControl,
    shortcutHelpPortalTarget,
    snapGuides,
  }
}
