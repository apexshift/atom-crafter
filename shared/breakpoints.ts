// The project-owned breakpoint list (#210): the one place a project's
// responsive width bands are defined, read by both the canvas (its buttons,
// which pin the preview to a breakpoint's width) and the style panel (its
// breakpoint context list, which reads/writes native styles at that width).
// Both processes read this file directly — `require(esm)` from the CommonJS
// main process, a plain import from the Vite renderer — so there is no IPC
// round trip for the *shape* of a breakpoint and no second copy to drift.
// See `electron/breakpoints.js` for the on-disk file (`atomcrafter.breakpoints.json`)
// this seeds and CONTEXT.md's **Breakpoint** entry for the vocabulary.

declare const projectBreakpointIdBrand: unique symbol;

/** A project breakpoint's id (`Breakpoint.id`). Branded so a view-mode or any
 *  other string can't stand in for one: ids enter the type only where a list
 *  is decoded (`isValidBreakpointList`), seeded (`DEFAULT_BREAKPOINTS`) or a new
 *  entry is minted (`uniqueBreakpointId`) — plus the tests' `bp()` helper. Anything else holding a raw string
 *  resolves it against the list (`findBreakpointId`). */
export type ProjectBreakpointId = string & { readonly [projectBreakpointIdBrand]: true };

/** The canvas "All" view-mode: every project breakpoint at once. */
export const ALL_VIEW_MODE = 'canvas' as const;
/** The canvas custom-width view-mode: a width matching no breakpoint button. */
export const CUSTOM_VIEW_MODE = 'custom' as const;

/** View-mode spellings, which can never be project breakpoint ids — an id
 *  spelled like one would be read as that view-mode by the canvas. See
 *  CONTEXT.md's **Breakpoint**. */
export const RESERVED_BREAKPOINT_IDS = [ALL_VIEW_MODE, CUSTOM_VIEW_MODE] as const;

export function isReservedBreakpointId(id: string): id is (typeof RESERVED_BREAKPOINT_IDS)[number] {
  return id === ALL_VIEW_MODE || id === CUSTOM_VIEW_MODE;
}

export interface Breakpoint {
  /** Stable identity, independent of label or position. Never a reserved
   *  view-mode spelling (`RESERVED_BREAKPOINT_IDS`). */
  id: ProjectBreakpointId;
  /** Display name (canvas button tooltip, panel list). */
  label: string;
  /** `(max-width: <n>px)` the breakpoint's media query resolves to, and the
   *  width clicking its canvas button pins the preview to. `null` means the
   *  breakpoint fills the canvas (desktop). */
  maxWidth: number | null;
  /** The one entry cascade tiers are measured from. Desktop by default, but
   *  any entry can carry it. */
  base?: boolean;
  /** Id into the icon catalog (#186) the canvas button and breakpoint
   *  manager row draw — see `src/icons/breakpointIconCatalog.ts`. Missing/
   *  unknown falls back to a default glyph rather than failing to render. */
  icon?: string;
  /** Compile-time toggle (#214): the paused tier's `@media` is skipped on
   *  regenerate; its values stay in the model. */
  paused?: boolean;
}

// eslint-disable-next-line local/no-unvalidated-assertion -- seed list: one of the id's constructor sites
const seedId = (id: string): ProjectBreakpointId => id as ProjectBreakpointId;

/** Bricks-matched defaults, widest → narrowest, seeded into every project. */
export const DEFAULT_BREAKPOINTS: Breakpoint[] = [
  { id: seedId('desktop'), label: 'Desktop', maxWidth: null, base: true, icon: 'desktop' },
  { id: seedId('tablet'), label: 'Tablet portrait', maxWidth: 991, icon: 'tablet' },
  { id: seedId('mobile-landscape'), label: 'Mobile landscape', maxWidth: 767, icon: 'mobile-landscape' },
  { id: seedId('mobile-portrait'), label: 'Mobile portrait', maxWidth: 479, icon: 'phone' },
];

/** The entry flagged `base` — the cascade's root tier. Any list shape works
 *  as long as exactly one entry carries it. */
export function baseBreakpoint(list: Breakpoint[] = DEFAULT_BREAKPOINTS): Breakpoint {
  const found = list.find((bp) => bp.base);
  if (!found) throw new Error('breakpoint list has no entry flagged base');
  return found;
}

/** `raw` as a project breakpoint id when `list` has an entry with that id,
 *  else null — how a string from outside the list (a host reader value, a
 *  parsed media query, a map key) becomes a `ProjectBreakpointId`. */
export function findBreakpointId(
  list: ReadonlyArray<{ id: ProjectBreakpointId }>,
  raw: unknown,
): ProjectBreakpointId | null {
  return list.find((bp) => bp.id === raw)?.id ?? null;
}

/**
 * Whether `value` is a well-formed breakpoint list — non-empty, every entry
 * has a string id (never a reserved view-mode spelling)/label and a number-or-null maxWidth, and exactly one
 * entry is flagged base. Malformed JSON already fails to parse; this catches
 * the case that DOES parse but isn't a breakpoint list (a hand edit that
 * drops `base` from every entry, an empty array, …) before it reaches
 * baseBreakpoint(), which throws on anything else.
 */
export function isValidBreakpointList(value: unknown): value is Breakpoint[] {
  if (!Array.isArray(value) || value.length === 0) return false;
  let baseCount = 0;
  const seenWidths = new Set<string>();
  for (const entry of value) {
    if (typeof entry !== 'object') return false;
    if (entry === null) return false;
    const bp = entry as Record<string, unknown>;
    if (typeof bp['id'] !== 'string' || typeof bp['label'] !== 'string') return false;
    if (isReservedBreakpointId(bp['id'])) return false;
    if (bp['maxWidth'] !== null && typeof bp['maxWidth'] !== 'number') return false;
    if (bp['icon'] !== undefined && typeof bp['icon'] !== 'string') return false;
    if (bp['paused'] !== undefined && typeof bp['paused'] !== 'boolean') return false;
    // Refuse duplicate maxWidth (including two "fills" / null) so two breakpoints
    // cannot silently share one media attribution (#792 / Spec #790).
    const widthKey = bp['maxWidth'] === null ? 'null' : String(bp['maxWidth']);
    if (seenWidths.has(widthKey)) return false;
    seenWidths.add(widthKey);
    if (bp['base']) baseCount += 1;
  }
  return baseCount === 1;
}
