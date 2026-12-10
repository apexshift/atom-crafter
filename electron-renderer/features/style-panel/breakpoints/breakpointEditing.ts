// Pure list-editing helpers behind the breakpoint manager popover (#211).
// The popover component wires these to state + ipc.breakpoints.write; kept
// separate so add/rename/reorder can be tested without mounting React.

import {
  isReservedBreakpointId,
  type Breakpoint,
  type ProjectBreakpointId,
} from '../../../../shared/breakpoints.ts';

export type { Breakpoint };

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
 *  collides with a sibling. A reserved view-mode spelling (`canvas`,
 *  `custom`) counts as taken, so "Canvas" mints `canvas-2`. One of the
 *  `ProjectBreakpointId` constructor sites. */
export function uniqueBreakpointId(label: string, existingIds: readonly string[]): ProjectBreakpointId {
  const base = slugify(label);
  const taken = (id: string): boolean => existingIds.includes(id) || isReservedBreakpointId(id);
  let id = base;
  for (let n = 2; taken(id); n += 1) id = `${base}-${n}`;
  // eslint-disable-next-line local/no-unvalidated-assertion -- minted unique and unreserved above
  return id as ProjectBreakpointId;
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
  id: ProjectBreakpointId,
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

/** Flags `id` as the sole base entry. Cascade direction for engine-owned
 *  declarations recompiles from the new root; hand-authored CSS is untouched.
 *  Clearing `paused` on the new base — pause only applies to `@media` tiers. */
export function setBaseBreakpoint(list: readonly Breakpoint[], id: ProjectBreakpointId): Breakpoint[] {
  const target = list.find((bp) => bp.id === id);
  // eslint-disable-next-line local/no-unvalidated-assertion
  if (!target) return list as Breakpoint[];
  // eslint-disable-next-line local/no-unvalidated-assertion
  if (target.base && !target.paused) return list as Breakpoint[];
  return list.map((bp) => {
    if (bp.id === id) {
      const { paused: _drop, ...rest } = bp;
      return { ...rest, base: true };
    }
    if (!bp.base) return bp;
    const { base: _base, ...rest } = bp;
    return rest;
  });
}



/** Removes one entry by id. Refuses the current base (set another first) and
 *  the last remaining entry — the list must always have exactly one base.
 *  Plain destructive delete: no drop/merge/reassign of that tier's values. */
export function deleteBreakpoint(list: readonly Breakpoint[], id: ProjectBreakpointId): Breakpoint[] {
  // eslint-disable-next-line local/no-unvalidated-assertion
  if (list.length <= 1) return list as Breakpoint[];
  const target = list.find((bp) => bp.id === id);
  // eslint-disable-next-line local/no-unvalidated-assertion
  if (!target || target.base) return list as Breakpoint[];
  return list.filter((bp) => bp.id !== id);
}



/** Compile-time pause toggle. Base cannot be paused (it has no `@media` to
 *  skip). `paused: false` clears the flag rather than storing `false`. */
export function pauseBreakpoint(
  list: readonly Breakpoint[],
  id: ProjectBreakpointId,
  paused: boolean,
): Breakpoint[] {
  const target = list.find((bp) => bp.id === id);
  // eslint-disable-next-line local/no-unvalidated-assertion
  if (!target || target.base) return list as Breakpoint[];
  // eslint-disable-next-line local/no-unvalidated-assertion
  if (Boolean(target.paused) === paused) return list as Breakpoint[];
  return list.map((bp) => {
    if (bp.id !== id) return bp;
    if (paused) return { ...bp, paused: true };
    const { paused: _drop, ...rest } = bp;
    return rest;
  });
}

/** The undo history row for a breakpoint-list edit (#762), e.g. "Add breakpoint Tablet". */
export function describeBreakpointChange(before: readonly Breakpoint[], next: readonly Breakpoint[]): string {
  const was = new Map(before.map((bp) => [bp.id, bp]));
  const now = new Map(next.map((bp) => [bp.id, bp]));
  const added = next.filter((bp) => !was.has(bp.id));
  const removed = before.filter((bp) => !now.has(bp.id));
  if (added.length === 1 && !removed.length) return `Add breakpoint ${added[0].label}`;
  if (removed.length === 1 && !added.length) return `Delete breakpoint ${removed[0].label}`;
  if (added.length || removed.length) return 'Edit breakpoints';
  const newBase = next.find((bp) => bp.base && !was.get(bp.id)?.base);
  if (newBase) return `Set base breakpoint ${newBase.label}`;
  const changed = next.filter((bp) => {
    const old = was.get(bp.id);
    return old && (old.label !== bp.label || old.maxWidth !== bp.maxWidth || old.icon !== bp.icon || !!old.paused !== !!bp.paused);
  });
  if (changed.length !== 1) return 'Edit breakpoints';
  const bp = changed[0];
  const old = was.get(bp.id)!;
  if (old.label !== bp.label) return `Rename breakpoint ${old.label} to ${bp.label}`;
  if (!!old.paused !== !!bp.paused) return `${bp.paused ? 'Pause' : 'Resume'} breakpoint ${bp.label}`;
  return `Edit breakpoint ${bp.label}`;
}
