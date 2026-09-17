// Pure list-editing helpers behind the breakpoint manager popover (#211).
// The popover component wires these to state + ipc.breakpoints.write; kept
// separate so add/rename/reorder can be tested without mounting React.

export type Breakpoint = {
  id: string;
  label: string;
  maxWidth: number | null;
  base?: boolean;
  icon?: string;
};

/** Kebab-case id from a label, e.g. "Small Desktop" → "small-desktop". Falls
 *  back to "breakpoint" so an all-punctuation label still yields a usable id. */
function slugify(label: string): string {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'breakpoint';
}

/** `slugify(label)`, deduped against `existingIds` with a numeric suffix
 *  (`tablet`, `tablet-2`, `tablet-3`, …) so a new or renamed entry never
 *  collides with a sibling. */
export function uniqueBreakpointId(label: string, existingIds: readonly string[]): string {
  const base = slugify(label);
  const taken = new Set(existingIds);
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

/** Appends a new breakpoint (narrowest tier, so it never silently moves an
 *  existing width band) built from a label/width/icon. `id` is derived from
 *  the label and guaranteed unique against the current list. Never `base` —
 *  flagging base is out of scope for this ticket. */
export function addBreakpoint(
  list: readonly Breakpoint[],
  { label, maxWidth, icon }: { label: string; maxWidth: number; icon: string },
): Breakpoint[] {
  const id = uniqueBreakpointId(label, list.map((bp) => bp.id));
  return [...list, { id, label, maxWidth, icon }];
}

/** Replaces one entry's editable fields (label/width/icon), identified by id.
 *  `base` and `id` are untouched — this ticket doesn't reassign either. */
export function updateBreakpoint(
  list: readonly Breakpoint[],
  id: string,
  patch: Partial<Pick<Breakpoint, 'label' | 'maxWidth' | 'icon'>>,
): Breakpoint[] {
  return list.map((bp) => (bp.id === id ? { ...bp, ...patch } : bp));
}

/** Moves the entry at `from` to sit at `to` (both pre-move indices into the
 *  array being read, matching the drag list's own indexing) — the shared
 *  list order native-styles.ts reads cascade tier from. Out-of-range indices
 *  are a no-op rather than throwing, since a stale drag event can outlive a
 *  concurrent edit to the list. */
export function reorderBreakpoints(list: readonly Breakpoint[], from: number, to: number): Breakpoint[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return [...list];
  const next = [...list];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}
