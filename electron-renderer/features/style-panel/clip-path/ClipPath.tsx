import { createPortal } from 'react-dom'
import CodeEditor from '../../../primitives/ui/CodeEditor'
import './clip-path.css'
import { CORNERS } from './css'
import {
  type HandleTarget,
  polygonHandleDisplayPoint,
  shapeResizeCornerPoint,
} from './pointer'
import { cornerLabel, formatCssCoordinateValueForPreview } from './preview'
import { rawEditableHandleCssPoint } from './canvas-units'
import { useClipPathEditor } from './useClipPathEditor'

export default function ClipPath({ value, onApply, onClear }: {
  /** The clip-path currently on the target (as the style panel reads it for the
      active selector + breakpoint); the editor opens on it. */
  value?: string | null
  /** The style panel's writers for the selected selector + breakpoint; they own
      the target and undo. onApply gets a ready-to-use `clip-path` value. */
  onApply: (value: string) => void
  onClear: () => void
}) {
  const {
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
  } = useClipPathEditor({ value, onApply, onClear })

  return (
    <div className="clip-path_component">
      {shortcutHelpPortalTarget ? createPortal(shortcutHelpControl, shortcutHelpPortalTarget) : null}
      {presetControl}

      <div
        className="clip-path_canvas-wrap"
        ref={canvasWrapRef}
        onPointerDown={beginPolygonSelectionDrag}
      >
        <div
          className={['clip-path_canvas', isCodeTransitioning ? 'is-code-transitioning' : ''].filter(Boolean).join(' ')}
          ref={canvasRef}
          onDoubleClick={shape.kind === 'polygon' ? onAddPoint : undefined}
        >
          <div
            className={['clip-path_preview', isCodeTransitioning ? 'is-code-transitioning' : ''].filter(Boolean).join(' ')}
            style={{ clipPath: previewCss, WebkitClipPath: previewCss }}
          />
          {snapGuides ? (
            <>
              {snapGuides.x.map((x) => (
                <div
                  key={`x-${x}`}
                  className="clip-path_snap-guide is-x"
                  style={{ left: `${x}%` }}
                />
              ))}
              {snapGuides.y.map((y) => (
                <div
                  key={`y-${y}`}
                  className="clip-path_snap-guide is-y"
                  style={{ top: `${y}%` }}
                />
              ))}
            </>
          ) : null}
          {selectionRect ? (
            <div
              className="clip-path_selection-box"
              style={{
                left: `${selectionRect.left}%`,
                top: `${selectionRect.top}%`,
                width: `${selectionRect.width}%`,
                height: `${selectionRect.height}%`,
              }}
            />
          ) : null}
          {shape.kind === 'shape' && activeShapeBounds && shapeFitMode === 'contain' ? (
            <>
              <div
                className={[
                  'clip-path_shape-bounds',
                  isShapeTransformSelected ? 'is-selected' : '',
                ].filter(Boolean).join(' ')}
                style={shapeBoundsStyle}
                aria-hidden="true"
              />
              <div
                className="clip-path_shape-move"
                style={shapeBoundsStyle}
                onPointerDown={beginShapeTransformDrag('move')}
                aria-label="Move shape"
                role="button"
                tabIndex={-1}
              />
              {CORNERS.map((corner) => {
                const point = shapeResizeCornerPoint(activeShapeBounds, corner)
                return (
                  <button
                    key={corner}
                    type="button"
                    className={[
                      'clip-path_shape-resize',
                      `is-${corner}`,
                      isShapeTransformSelected ? 'is-selected' : '',
                    ].filter(Boolean).join(' ')}
                    style={handlePositionStyle(point.x, point.y)}
                    onPointerDown={beginShapeTransformDrag('resize', corner)}
                    aria-label={`Resize shape from ${cornerLabel(corner)} corner`}
                  />
                )
              })}
            </>
          ) : null}
          {shape.kind === 'raw' && shape.editable?.kind === 'polygon' ? (
            shape.editable.points.map((point, index) => {
              const handle: HandleTarget = { kind: 'polygon-point', index }
              return (
                <button
                  key={index}
                  className={handleClassName(handle)}
                  style={handleCssPositionStyle(formatCssCoordinateValueForPreview(point.x), formatCssCoordinateValueForPreview(point.y))}
                  onPointerDown={beginDrag({ ...handle, before: shape })}
                  onKeyDown={onHandleKeyDown(handle)}
                  onKeyUp={onHandleKeyUp}
                  aria-pressed={isHandleSelected(handle)}
                  aria-label={`Point ${index + 1}. Drag or use arrow keys to move.`}
                />
              )
            })
          ) : null}
          {shape.kind === 'raw' && shape.editable?.kind === 'circle' ? (
            <>
              {(() => {
                const center: HandleTarget = { kind: 'circle-center' }
                const radius: HandleTarget = { kind: 'circle-radius' }
                const centerPoint = rawEditableHandleCssPoint(shape.editable!, center)
                const radiusPoint = rawEditableHandleCssPoint(shape.editable!, radius)
                return (
                  <>
                    {centerPoint ? (
                      <button
                        className={handleClassName(center, 'is-center')}
                        style={handleCssPositionStyle(centerPoint.x, centerPoint.y)}
                        onPointerDown={beginDrag({ ...center, before: shape })}
                        onKeyDown={onHandleKeyDown(center)}
                        onKeyUp={onHandleKeyUp}
                        aria-pressed={isHandleSelected(center)}
                        aria-label="Circle center. Drag or use arrow keys to move."
                      />
                    ) : null}
                    {radiusPoint ? (
                      <button
                        className={handleClassName(radius)}
                        style={handleCssPositionStyle(radiusPoint.x, radiusPoint.y)}
                        onPointerDown={beginDrag({ ...radius, before: shape })}
                        onKeyDown={onHandleKeyDown(radius)}
                        onKeyUp={onHandleKeyUp}
                        aria-pressed={isHandleSelected(radius)}
                        aria-label="Circle radius. Drag or use arrow keys to resize."
                      />
                    ) : null}
                  </>
                )
              })()}
            </>
          ) : null}
          {shape.kind === 'raw' && shape.editable?.kind === 'ellipse' ? (
            <>
              {(() => {
                const handles: HandleTarget[] = [
                  { kind: 'ellipse-center' },
                  { kind: 'ellipse-rx' },
                  { kind: 'ellipse-ry' },
                ]
                return handles.map((handle) => {
                  const point = rawEditableHandleCssPoint(shape.editable!, handle)
                  if (!point) return null
                  return (
                    <button
                      key={handle.kind}
                      className={handleClassName(handle, handle.kind === 'ellipse-center' ? 'is-center' : undefined)}
                      style={handleCssPositionStyle(point.x, point.y)}
                      onPointerDown={beginDrag({ ...handle, before: shape })}
                      onKeyDown={onHandleKeyDown(handle)}
                      onKeyUp={onHandleKeyUp}
                      aria-pressed={isHandleSelected(handle)}
                      aria-label={`${handle.kind === 'ellipse-center' ? 'Ellipse center' : handle.kind === 'ellipse-rx' ? 'Ellipse horizontal radius' : 'Ellipse vertical radius'}. Drag or use arrow keys to adjust.`}
                    />
                  )
                })
              })()}
            </>
          ) : null}
          {shape.kind === 'raw' && shape.editable?.kind === 'inset' ? (
            <>
              {/* eslint-disable-next-line local/no-unvalidated-assertion */}
              {([
                { kind: 'inset-top' },
                { kind: 'inset-right' },
                { kind: 'inset-bottom' },
                { kind: 'inset-left' },
              ] as HandleTarget[]).map((handle) => {
                const point = rawEditableHandleCssPoint(shape.editable!, handle)
                if (!point) return null
                return (
                  <button
                    key={handle.kind}
                    className={handleClassName(handle, 'is-inset-side')}
                    style={handleCssPositionStyle(point.x, point.y)}
                    onPointerDown={beginDrag({ ...handle, before: shape })}
                    onKeyDown={onHandleKeyDown(handle)}
                    onKeyUp={onHandleKeyUp}
                    aria-pressed={isHandleSelected(handle)}
                    aria-label="Inset edge. Drag or use arrow keys to resize."
                  />
                )
              })}
              {shape.editable.radii ? CORNERS.map((corner) => {
                const handle: HandleTarget = { kind: 'inset-radius', corner }
                const point = rawEditableHandleCssPoint(shape.editable!, handle)
                if (!point) return null
                return (
                  <button
                    key={corner}
                    className={handleClassName(handle, 'is-radius')}
                    style={handleCssPositionStyle(point.x, point.y)}
                    onPointerDown={beginDrag({ ...handle, before: shape })}
                    onKeyDown={onHandleKeyDown(handle)}
                    onKeyUp={onHandleKeyUp}
                    aria-pressed={isHandleSelected(handle)}
                    aria-label={`Inset ${cornerLabel(corner)} corner radius. Drag or use arrow keys to adjust.`}
                  />
                )
              }) : null}
            </>
          ) : null}
          {shape.kind === 'polygon' ? (
            shape.points.map((p, i) => {
              const handle: HandleTarget = { kind: 'polygon-point', index: i }
              const display = polygonHandleDisplayPoint(shape.points, i, handleBounds, polygonDisplayProjectionsRef.current.get(i))
              if (display.projection) {
                polygonDisplayProjectionsRef.current.set(i, display.projection)
              } else {
                polygonDisplayProjectionsRef.current.delete(i)
              }
              return (
              <button
                key={i}
                className={handleClassName(handle)}
                style={handlePositionStyle(display.point.x, display.point.y)}
                onPointerDown={beginDrag({ ...handle, before: shape })}
                onKeyDown={onHandleKeyDown(handle)}
                onKeyUp={onHandleKeyUp}
                onDoubleClick={(e) => {
                  e.stopPropagation()
                  onRemovePoint(i)
                }}
                aria-pressed={isHandleSelected(handle)}
                aria-label={`Point ${i + 1}. Drag to move, double-click to remove. Use arrow keys to move when selected.`}
              />
              )
            })
          ) : null}
          {shape.kind === 'circle' ? (
            <>
              <button
                className={handleClassName({ kind: 'circle-center' }, 'is-center')}
                style={handlePositionStyle(shape.cx, shape.cy)}
                onPointerDown={beginDrag({ kind: 'circle-center', before: shape })}
                onKeyDown={onHandleKeyDown({ kind: 'circle-center' })}
                onKeyUp={onHandleKeyUp}
                aria-pressed={isHandleSelected({ kind: 'circle-center' })}
                aria-label="Circle center. Drag or use arrow keys to move."
              />
              <button
                className={handleClassName({ kind: 'circle-radius' })}
                style={handlePositionStyle(circleRadiusHandleX, circleRadiusHandleY)}
                onPointerDown={beginDrag({ kind: 'circle-radius', before: shape })}
                onKeyDown={onHandleKeyDown({ kind: 'circle-radius' })}
                onKeyUp={onHandleKeyUp}
                aria-pressed={isHandleSelected({ kind: 'circle-radius' })}
                aria-label="Circle radius. Drag or use arrow keys to resize."
              />
            </>
          ) : null}
          {shape.kind === 'ellipse' ? (
            <>
              <button
                className={handleClassName({ kind: 'ellipse-center' }, 'is-center')}
                style={handlePositionStyle(shape.cx, shape.cy)}
                onPointerDown={beginDrag({ kind: 'ellipse-center', before: shape })}
                onKeyDown={onHandleKeyDown({ kind: 'ellipse-center' })}
                onKeyUp={onHandleKeyUp}
                aria-pressed={isHandleSelected({ kind: 'ellipse-center' })}
                aria-label="Ellipse center. Drag or use arrow keys to move."
              />
              <button
                className={handleClassName({ kind: 'ellipse-rx' })}
                style={handlePositionStyle(shape.cx + shape.rx, shape.cy)}
                onPointerDown={beginDrag({ kind: 'ellipse-rx', before: shape })}
                onKeyDown={onHandleKeyDown({ kind: 'ellipse-rx' })}
                onKeyUp={onHandleKeyUp}
                aria-pressed={isHandleSelected({ kind: 'ellipse-rx' })}
                aria-label="Ellipse horizontal radius. Drag or use any arrow key to resize."
              />
              <button
                className={handleClassName({ kind: 'ellipse-ry' })}
                style={handlePositionStyle(shape.cx, shape.cy + shape.ry)}
                onPointerDown={beginDrag({ kind: 'ellipse-ry', before: shape })}
                onKeyDown={onHandleKeyDown({ kind: 'ellipse-ry' })}
                onKeyUp={onHandleKeyUp}
                aria-pressed={isHandleSelected({ kind: 'ellipse-ry' })}
                aria-label="Ellipse vertical radius. Drag or use any arrow key to resize."
              />
            </>
          ) : null}
          {shape.kind === 'inset' ? (
            <>
              <button
                className={handleClassName({ kind: 'inset-top' }, 'is-inset-side')}
                style={handlePositionStyle(insetCenterX, shape.top)}
                onPointerDown={beginDrag({ kind: 'inset-top', before: shape })}
                onKeyDown={onHandleKeyDown({ kind: 'inset-top' })}
                onKeyUp={onHandleKeyUp}
                aria-pressed={isHandleSelected({ kind: 'inset-top' })}
                aria-label="Inset top edge. Drag or use arrow keys to resize. Hold Shift for all sides or Option for this side and the opposite side."
              />
              <button
                className={handleClassName({ kind: 'inset-right' }, 'is-inset-side')}
                style={handlePositionStyle(100 - shape.right, insetCenterY)}
                onPointerDown={beginDrag({ kind: 'inset-right', before: shape })}
                onKeyDown={onHandleKeyDown({ kind: 'inset-right' })}
                onKeyUp={onHandleKeyUp}
                aria-pressed={isHandleSelected({ kind: 'inset-right' })}
                aria-label="Inset right edge. Drag or use arrow keys to resize. Hold Shift for all sides or Option for this side and the opposite side."
              />
              <button
                className={handleClassName({ kind: 'inset-bottom' }, 'is-inset-side')}
                style={handlePositionStyle(insetCenterX, 100 - shape.bottom)}
                onPointerDown={beginDrag({ kind: 'inset-bottom', before: shape })}
                onKeyDown={onHandleKeyDown({ kind: 'inset-bottom' })}
                onKeyUp={onHandleKeyUp}
                aria-pressed={isHandleSelected({ kind: 'inset-bottom' })}
                aria-label="Inset bottom edge. Drag or use arrow keys to resize. Hold Shift for all sides or Option for this side and the opposite side."
              />
              <button
                className={handleClassName({ kind: 'inset-left' }, 'is-inset-side')}
                style={handlePositionStyle(shape.left, insetCenterY)}
                onPointerDown={beginDrag({ kind: 'inset-left', before: shape })}
                onKeyDown={onHandleKeyDown({ kind: 'inset-left' })}
                onKeyUp={onHandleKeyUp}
                aria-pressed={isHandleSelected({ kind: 'inset-left' })}
                aria-label="Inset left edge. Drag or use arrow keys to resize. Hold Shift for all sides or Option for this side and the opposite side."
              />
              {CORNERS.map((corner) => {
                const position = insetRadiusHandlePosition(corner)
                const handle: HandleTarget = { kind: 'inset-radius', corner }
                return (
                <button
                  key={corner}
                  className={handleClassName(handle, 'is-radius')}
                  style={handlePositionStyle(position.x, position.y)}
                  onPointerDown={beginDrag({ ...handle, before: shape })}
                  onKeyDown={onHandleKeyDown(handle)}
                  onKeyUp={onHandleKeyUp}
                  aria-pressed={isHandleSelected(handle)}
                  aria-label={`Inset ${cornerLabel(corner)} corner radius. Drag or use arrow keys to adjust. Hold U to unlock separate horizontal and vertical radii. Hold Shift for all corners or Option for this corner and the opposite corner.`}
                />
                )
              })}
            </>
          ) : null}
        </div>
      </div>

      {shapeFitControl}
      {shapeScaleVariableControl}

      <CodeEditor
        id="clip-path_css-output"
        className="clip-path_code"
        value={codeValue}
        language="css"
        ariaLabel="Editable clip-path CSS"
        tokenHighlights={selectedCodeTokenHighlights}
        onChange={onCodeChange}
        onSelectionChange={onCodeSelectionChange}
      />
    </div>
  )
}
