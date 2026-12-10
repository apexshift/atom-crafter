// consumer: Manager/inspector body registration — keyed by the same view ids as the rail (#700)
import type { ReactNode } from 'react';
import type { PanelViewQuery } from '../primitives/ui/PanelViewRegistry.ts';

export type PanelBodyEntry = {
  id: string;
  render: () => ReactNode;
  title?: ReactNode;
  dataTour?: string;
};

export type RailViewSource = {
  getViews: (ctx: PanelViewQuery) => ReadonlyArray<{ id: string }>;
  getRegistered?: () => ReadonlyArray<{ id: string }>;
};

export class PanelBodyRegistryClass {
  private readonly _entries = new Map<string, PanelBodyEntry>();

  register(entry: PanelBodyEntry): void {
    this._entries.set(entry.id, entry);
  }

  get(id: string): PanelBodyEntry | undefined {
    return this._entries.get(id);
  }
}

/** Visible rail views, in rail order, skipping ids with no body. Never throws. */
export function listPanelBodies(
  rail: RailViewSource,
  bodies: Pick<PanelBodyRegistryClass, 'get'>,
  query: PanelViewQuery,
): PanelBodyEntry[] {
  return pickBodies(rail.getViews(query), bodies);
}

/** Every registered rail view, in rail order, skipping ids with no body. */
export function listRegisteredPanelBodies(
  rail: RailViewSource,
  bodies: Pick<PanelBodyRegistryClass, 'get'>,
): PanelBodyEntry[] {
  const views = rail.getRegistered ? rail.getRegistered() : [];
  return pickBodies(views, bodies);
}

function pickBodies(
  views: ReadonlyArray<{ id: string }>,
  bodies: Pick<PanelBodyRegistryClass, 'get'>,
): PanelBodyEntry[] {
  const out: PanelBodyEntry[] = [];
  for (const view of views) {
    const body = bodies.get(view.id);
    if (body) out.push(body);
  }
  return out;
}

export const ManagerBodyRegistry = new PanelBodyRegistryClass();
export const InspectorBodyRegistry = new PanelBodyRegistryClass();

/** Inspector rail is still hardcoded in ui/inspectorGroups; bodies use this order. */
export const INSPECTOR_BODY_IDS = ['style', 'settings', 'props'] as const;

export const InspectorBodyRail: RailViewSource = {
  getViews: () => INSPECTOR_BODY_IDS.map((id) => ({ id })),
  getRegistered: () => INSPECTOR_BODY_IDS.map((id) => ({ id })),
};
