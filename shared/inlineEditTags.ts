// Shared canonical sets for inline text editing.
// Imported by both src/canvas/checkEditable.ts (renderer) and
// the electron/canvas/ engine modules (canvas sub-frame preload).
// The two consumers cannot import from each other — this shared/ module is
// the single source of truth.

/** Tags whose elements can be double-clicked to enter in-place edit mode. */
import { CSS } from './canvasProtocol.js';
export const INLINE_EDIT_TAGS = new Set([
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p', 'span', 'a', 'button', 'li', 'label',
]);

/** Inline formatting tags that may appear inside editable text without
 *  making the element a layout wrapper (mirrors the tags the commit path
 *  keeps via RichContent). */
export const INLINE_FORMAT_TAGS = ['strong', 'em', 'b', 'i', 'sup', 'sub', 'code', 'a', 'span', 'br'];

/** CSS classes injected by the canvas engine itself. Filtered out of
 *  element class lists so app-internal classes never appear as node names. */
export const ATOMCRAFTER_CLASSES = new Set([
  'atomcrafter-opened',
  'atomcrafter-designer',
  'atomcrafter-preview',
  CSS.editActive,
]);
