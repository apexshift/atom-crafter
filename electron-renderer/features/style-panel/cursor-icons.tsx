import { createElement } from 'react'
import type { ReactNode } from 'react'
import {
  CursorAutoIcon, CursorDefaultIcon, CursorNoneIcon, CursorPointerIcon,
  CursorNotAllowedIcon, CursorWaitIcon, CursorProgressIcon, CursorHelpIcon,
  CursorContextMenuIcon, CursorCellIcon, CursorCrosshairIcon, CursorTextIcon,
  CursorVerticalTextIcon, CursorGrabIcon, CursorGrabbingIcon, CursorAliasIcon,
  CursorCopyIcon, CursorMoveIcon, CursorZoomInIcon, CursorZoomOutIcon,
  CursorColResizeIcon, CursorRowResizeIcon, CursorNeswResizeIcon, CursorNwseResizeIcon,
  CursorEwResizeIcon, CursorNsResizeIcon, CursorNResizeIcon, CursorWResizeIcon,
  CursorSResizeIcon, CursorEResizeIcon, CursorNwResizeIcon, CursorNeResizeIcon,
  CursorSwResizeIcon, CursorSeResizeIcon,
} from '../../primitives/icons/index.ts'

// the editor's cursor glyphs, keyed by the CSS `cursor` keyword — shown next to each
// option in the Cursor dropdown (EffectsSection). Rendered at 16px.

export const CURSOR_ICONS: Record<string, ReactNode> = {
  auto: createElement(CursorAutoIcon),
  default: createElement(CursorDefaultIcon),
  none: createElement(CursorNoneIcon),
  pointer: createElement(CursorPointerIcon),
  'not-allowed': createElement(CursorNotAllowedIcon),
  wait: createElement(CursorWaitIcon),
  progress: createElement(CursorProgressIcon),
  help: createElement(CursorHelpIcon),
  'context-menu': createElement(CursorContextMenuIcon),
  cell: createElement(CursorCellIcon),
  crosshair: createElement(CursorCrosshairIcon),
  text: createElement(CursorTextIcon),
  'vertical-text': createElement(CursorVerticalTextIcon),
  grab: createElement(CursorGrabIcon),
  grabbing: createElement(CursorGrabbingIcon),
  alias: createElement(CursorAliasIcon),
  copy: createElement(CursorCopyIcon),
  move: createElement(CursorMoveIcon),
  'zoom-in': createElement(CursorZoomInIcon),
  'zoom-out': createElement(CursorZoomOutIcon),
  'col-resize': createElement(CursorColResizeIcon),
  'row-resize': createElement(CursorRowResizeIcon),
  'nesw-resize': createElement(CursorNeswResizeIcon),
  'nwse-resize': createElement(CursorNwseResizeIcon),
  'ew-resize': createElement(CursorEwResizeIcon),
  'ns-resize': createElement(CursorNsResizeIcon),
  'n-resize': createElement(CursorNResizeIcon),
  'w-resize': createElement(CursorWResizeIcon),
  's-resize': createElement(CursorSResizeIcon),
  'e-resize': createElement(CursorEResizeIcon),
  'nw-resize': createElement(CursorNwResizeIcon),
  'ne-resize': createElement(CursorNeResizeIcon),
  'sw-resize': createElement(CursorSwResizeIcon),
  'se-resize': createElement(CursorSeResizeIcon),
}
