// consumer: Manager panel views self-register here; the rail queries it via managerGroups
import type { ComponentType } from 'react'
import type { RailTab } from './Rail.tsx'

/** Stable rail group keys. Order in GROUP_ORDER controls divider placement. */
export type ManagerViewGroup =
  | 'definition'
  | 'nav'
  | 'library'
  | 'design'
  | 'media'
  | 'history'
  | 'footer'

/** Fixed left-to-right / top-to-bottom group order for the Manager rail. */
export const MANAGER_VIEW_GROUP_ORDER: readonly ManagerViewGroup[] = [
  'definition',
  'nav',
  'library',
  'design',
  'media',
  'history',
] as const

export type PanelViewQuery = {
  definitionOpen: boolean
  /** Design System rail, command, and shortcut. Absent means not entitled. */
  designSystem?: boolean
}

export interface PanelViewEntry {
  id: string
  group: ManagerViewGroup
  /** Lower values render earlier within and across groups. */
  priority: number
  commandId: string
  Icon: ComponentType<{ size?: number }>
  /** `footer` tabs render above the rail's non-view footer. Default is the grouped rail. */
  slot?: 'rail' | 'footer'
  /** Defaults to always visible when omitted. */
  visibleFor?: (ctx: PanelViewQuery) => boolean
}

export class PanelViewRegistryClass {
  private readonly _entries = new Map<string, PanelViewEntry>()

  register(entry: PanelViewEntry): void {
    this._entries.set(entry.id, entry)
  }

  getViews(ctx: PanelViewQuery): PanelViewEntry[] {
    return this.getRegistered().filter((e) => (e.visibleFor ? e.visibleFor(ctx) : true))
  }

  /** All registered views in priority order, including those hidden by visibleFor. */
  getRegistered(): PanelViewEntry[] {
    return [...this._entries.values()].sort((a, b) => a.priority - b.priority)
  }

  /** Footer tabs, in priority order. Omitted from {@link getRailGroups}. */
  getFooterTabs(ctx: PanelViewQuery): RailTab[] {
    return this.getViews(ctx)
      .filter((view) => view.slot === 'footer')
      .map(({ id, commandId, Icon }) => ({ id, commandId, Icon }))
  }

  /** Rail tab groups derived from registered views — empty groups omitted. */
  getRailGroups(ctx: PanelViewQuery): RailTab[][] {
    const views = this.getViews(ctx).filter((view) => view.slot !== 'footer')
    const byGroup = new Map<ManagerViewGroup, RailTab[]>()
    for (const view of views) {
      let group = byGroup.get(view.group)
      if (!group) {
        group = []
        byGroup.set(view.group, group)
      }
      group.push({ id: view.id, commandId: view.commandId, Icon: view.Icon })
    }
    return MANAGER_VIEW_GROUP_ORDER.map((g) => byGroup.get(g) ?? []).filter((g) => g.length > 0)
  }
}

export const PanelViewRegistry = new PanelViewRegistryClass()
