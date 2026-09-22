// The project-owned breakpoint list (#210): the one place a project's
// responsive width bands are defined, read by both the canvas (its buttons,
// which pin the preview to a breakpoint's width) and the style panel (its
// breakpoint context list, which reads/writes native styles at that width).
// Both processes read this file directly — `require(esm)` from the CommonJS
// main process, a plain import from the Vite renderer — so there is no IPC
// round trip for the *shape* of a breakpoint and no second copy to drift.
// See `electron/breakpoints.js` for the on-disk file (`atomcrafter.breakpoints.json`)
// this seeds and CONTEXT.md's **Breakpoint** entry for the vocabulary.

/**
 * @typedef {object} Breakpoint
 * @property {string} id        Stable identity, independent of label or position.
 * @property {string} label     Display name (canvas button tooltip, panel list).
 * @property {number|null} maxWidth  `(max-width: <n>px)` the breakpoint's media
 *   query resolves to, and the width clicking its canvas button pins the
 *   preview to. `null` means the breakpoint fills the canvas (desktop).
 * @property {boolean} [base]   The one entry cascade tiers are measured from.
 *   Desktop by default, but any entry can carry it.
 * @property {string} [icon]    Id into the icon catalog (#186) the canvas
 *   button and breakpoint manager row draw — see
 *   `src/icons/breakpointIconCatalog.ts`. Missing/unknown falls back to a
 *   default glyph rather than failing to render.
 * @property {boolean} [paused] Compile-time toggle (#214): the paused tier's
 *   `@media` is skipped on regenerate; its values stay in the model.
 */

/** Bricks-matched defaults, widest → narrowest, seeded into every project.
 *  @type {Breakpoint[]} */
export const DEFAULT_BREAKPOINTS = [
  { id: 'desktop', label: 'Desktop', maxWidth: null, base: true, icon: 'desktop' },
  { id: 'tablet', label: 'Tablet portrait', maxWidth: 991, icon: 'tablet' },
  { id: 'mobile-landscape', label: 'Mobile landscape', maxWidth: 767, icon: 'mobile-landscape' },
  { id: 'mobile-portrait', label: 'Mobile portrait', maxWidth: 479, icon: 'phone' },
];

/** The entry flagged `base` — the cascade's root tier. Any list shape works
 *  as long as exactly one entry carries it. */
export function baseBreakpoint(list = DEFAULT_BREAKPOINTS) {
  const found = list.find((bp) => bp.base);
  if (!found) throw new Error('breakpoint list has no entry flagged base');
  return found;
}

/**
 * Whether `value` is a well-formed breakpoint list — non-empty, every entry
 * has a string id/label and a number-or-null maxWidth, and exactly one
 * entry is flagged base. Malformed JSON already fails to parse; this catches
 * the case that DOES parse but isn't a breakpoint list (a hand edit that
 * drops `base` from every entry, an empty array, …) before it reaches
 * baseBreakpoint(), which throws on anything else.
 */
export function isValidBreakpointList(value) {
  if (!Array.isArray(value) || value.length === 0) return false;
  let baseCount = 0;
  for (const bp of value) {
    if (!bp || typeof bp.id !== 'string' || typeof bp.label !== 'string') return false;
    if (bp.maxWidth !== null && typeof bp.maxWidth !== 'number') return false;
    if (bp.icon !== undefined && typeof bp.icon !== 'string') return false;
    if (bp.paused !== undefined && typeof bp.paused !== 'boolean') return false;
    if (bp.base) baseCount += 1;
  }
  return baseCount === 1;
}
