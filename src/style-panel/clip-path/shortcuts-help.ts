// consumer: ClipPath view — shortcut help copy for the open editor.
import type { ClipShape, ShapeFitMode } from './css'
import type { ShortcutHelpGroup } from './view-types'
import { shortcutShapeKind } from './shape-fit'

export function clipPathShortcutGroups(shape: ClipShape, shapeFitMode: ShapeFitMode): ShortcutHelpGroup[] {
  const kind = shortcutShapeKind(shape)
  const general: ShortcutHelpGroup = {
    title: 'General',
    items: [
      { keys: 'Arrow keys', description: 'Move the selected handle by 1%.' },
      { keys: 'Space + Arrow keys', description: 'Move by 10% instead of 1%.' },
      { keys: 'Cmd/Ctrl + Z', description: 'Undo the last change.' },
      { keys: 'Cmd/Ctrl + Shift + Z', description: 'Redo the last change.' },
      { keys: 'Paste SVG', description: 'Paste an SVG to build a shape.' },
    ],
  }
  const groups: ShortcutHelpGroup[] = []

  if (kind === 'polygon') {
    groups.push({
      title: 'Polygon',
      items: [
        { keys: 'Drag to select', description: 'Drag to select over multiple points.' },
        { keys: 'Shift + click point', description: 'Select multiple points.' },
        { keys: 'Option/Alt + drag point', description: 'Duplicate a point by dragging it while holding option/alt.' },
        { keys: 'Delete / Backspace', description: 'Delete selected points (3 must remain).' },
        { keys: 'Cmd/Ctrl + D', description: 'Duplicate the selected point.' },
      ],
    })
  } else if (kind === 'circle') {
    groups.push({
      title: 'Center',
      items: [
        { keys: 'drag/arrow keys', description: 'Move the center.' },
      ],
    })
    groups.push({
      title: 'Radius',
      items: [
        { keys: 'drag/arrow keys', description: 'Resize the radius.' },
      ],
    })
  } else if (kind === 'ellipse') {
    groups.push({
      title: 'Center',
      items: [
        { keys: 'drag/arrow keys', description: 'Move the center.' },
      ],
    })
    groups.push({
      title: 'Radius',
      items: [
        { keys: 'drag/arrow keys', description: 'Resize the selected radius.' },
        { keys: 'Shift + drag/arrow keys', description: 'Scale both radii, keeping the aspect ratio.' },
      ],
    })
  } else if (kind === 'inset') {
    groups.push({
      title: 'Sides',
      items: [
        { keys: 'drag/arrow keys', description: 'Adjust the selected side.' },
        { keys: 'Option/Alt + drag/arrow keys', description: 'Adjust this side and its opposite side together.' },
        { keys: 'Shift + drag/arrow keys', description: 'Adjust all sides together.' },
      ],
    })
    groups.push({
      title: 'Corners',
      items: [
        { keys: 'drag/arrow keys', description: 'Round the selected corner.' },
        { keys: 'Option/Alt + drag/arrow keys', description: 'Round this corner and its opposite together.' },
        { keys: 'Shift + drag/arrow keys', description: 'Match all corners to this one.' },
        { keys: 'U + drag/arrow keys', description: 'Set horizontal and vertical radius separately.' },
      ],
    })
  } else if (kind === 'shape') {
    groups.push({
      title: 'Shape',
      items: shapeFitMode === 'contain'
        ? [
          { keys: 'Drag/arrow keys', description: 'Move the shape.' },
          { keys: 'Drag corner', description: 'Resize toward the opposite corner.' },
          { keys: 'Option/Alt + drag corner', description: 'Resize from the center.' },
        ]
        : [
          { keys: 'Stretch mode', description: 'Switch to Scale to move or resize.' },
        ],
    })
  } else if (kind === 'none') {
    groups.push({
      title: 'None',
      items: [
        { keys: 'Paste SVG', description: 'Paste an SVG to build a shape.' },
        { keys: 'Dropdown', description: 'Pick a preset to start editing.' },
      ],
    })
  } else {
    groups.push({
      title: 'Custom',
      items: [
        { keys: 'Code editor', description: 'Edit the raw clip-path value.' },
        { keys: 'Paste SVG', description: 'Paste an SVG to make it editable.' },
      ],
    })
  }

  groups.push(general)

  return groups
}


