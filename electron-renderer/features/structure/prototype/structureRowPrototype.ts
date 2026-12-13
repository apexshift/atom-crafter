import { useSyncExternalStore } from 'react';
import { isElementClass } from '../../../../shared/elementClass.ts';
import { hasProps, nameOf, type Node } from '../../../../engine/page/node.js';

export type RowVariant = 'A' | 'B' | 'C' | 'D' | 'E';
export const VARIANTS: readonly RowVariant[] = ['A', 'B', 'C', 'D', 'E'];
export const VARIANT_NAMES: Record<RowVariant, string> = {
  A: 'Bricks: inline hover actions, row-zone drop',
  B: 'Two-line: overflow menu, opening gap drop',
  C: 'Minimal: visibility column only, menu for the rest, parent-highlight drop',
  D: 'Bricks + expand/collapse this branch',
  E: 'D with Bricks card styling: tag chips, tree guides, gold selection',
};

export type RowZone = 'before' | 'inside' | 'after';
export type ZoneHit = { nodeId: string; zone: RowZone; valid: boolean } | null;

const KEY = 'PROTOTYPE.structureRowVariant';

type State = {
  variant: RowVariant;
  zone: ZoneHit;
  dropParentId: string | null | undefined;
  renamingId: string | null;
  labels: Record<string, string>;
  toast: string | null;
  search: string;
  filter: StructureFilter;
  tagPickerId: string | null;
};

export type StructureFilter = 'all' | 'elements' | 'components' | 'text' | 'hidden' | 'labelled';

function readVariant(): RowVariant {
  const v = globalThis.localStorage?.getItem(KEY);
  return v === 'B' || v === 'C' || v === 'D' || v === 'E' ? v : 'A';
}

let state: State = { variant: readVariant(), zone: null, dropParentId: undefined, renamingId: null, labels: {}, toast: null, search: '', filter: 'all', tagPickerId: null };
const listeners = new Set<() => void>();

function set(patch: Partial<State>): void {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function useRowPrototype(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

export function setVariant(v: RowVariant): void {
  globalThis.localStorage?.setItem(KEY, v);
  set({ variant: v });
}

export function cycleVariant(step: 1 | -1): void {
  const i = VARIANTS.indexOf(state.variant);
  setVariant(VARIANTS[(i + step + VARIANTS.length) % VARIANTS.length] ?? 'A');
}

export function setZone(zone: ZoneHit): void {
  if (state.zone?.nodeId === zone?.nodeId && state.zone?.zone === zone?.zone && state.zone?.valid === zone?.valid) return;
  set({ zone });
}

export function setDropParent(id: string | null | undefined): void {
  if (state.dropParentId === id) return;
  set({ dropParentId: id });
}

export function clearDropFeedback(): void {
  set({ zone: null, dropParentId: undefined });
}

export function startRename(id: string): void {
  set({ renamingId: id });
}

export function commitRename(id: string, text: string): void {
  const labels = { ...state.labels };
  const t = text.trim();
  if (t) labels[id] = t;
  else delete labels[id];
  set({ labels, renamingId: null });
}

export function cancelRename(): void {
  set({ renamingId: null });
}

export function toast(message: string): void {
  set({ toast: message });
  globalThis.setTimeout?.(() => {
    if (state.toast === message) set({ toast: null });
  }, 2200);
}

export function zoneFromPointer(e: React.DragEvent<HTMLElement>, canHost: boolean): RowZone {
  const rect = e.currentTarget.getBoundingClientRect();
  const y = (e.clientY - rect.top) / Math.max(rect.height, 1);
  if (!canHost) return y < 0.5 ? 'before' : 'after';
  if (y < 0.25) return 'before';
  if (y > 0.75) return 'after';
  return 'inside';
}

export function defaultName(node: Node): { tag: string; cls: string | null } {
  const tag = nameOf(node) || node.kind;
  const raw = hasProps(node) ? node.props?.['class'] : undefined;
  const classes = raw?.type === 'string' ? raw.value.trim().split(/\s+/).filter(Boolean) : [];
  const shared = classes.find((c) => !isElementClass(c)) ?? null;
  return { tag, cls: shared };
}

export function setSearch(search: string): void {
  set({ search });
}

export function setFilter(filter: StructureFilter): void {
  set({ filter });
}

export function openTagPicker(id: string | null): void {
  set({ tagPickerId: id });
}
