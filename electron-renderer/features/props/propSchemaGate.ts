// consumer: Prop Schema left-rail gate helpers used by App and PanelRail (#393).
// Prop Schema rail gate: drill-in auto-selects the tab; leave restores the
// prior left-rail tab. Pure helpers so App owns the effect and tests stay off
// the App mount.

import { PROP_SCHEMA_TAB, STRUCTURE_TAB } from '../../primitives/ui/managerViewIds.ts';

export { PROP_SCHEMA_TAB, STRUCTURE_TAB };

export function onPropSchemaGateEnter(currentTab: string | null): {
  leftTab: typeof PROP_SCHEMA_TAB;
  restoreTab: string | null;
} {
  return {
    leftTab: PROP_SCHEMA_TAB,
    restoreTab: currentTab === PROP_SCHEMA_TAB ? STRUCTURE_TAB : currentTab,
  };
}

export function onPropSchemaGateLeave(restoreTab: string | null): string | null {
  if (!restoreTab || restoreTab === PROP_SCHEMA_TAB) return STRUCTURE_TAB;
  return restoreTab;
}
