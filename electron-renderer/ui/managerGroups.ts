// consumer: manager panel rail tab groups — derived from PanelViewRegistry.
import type { RailTab } from './Rail.tsx'
import { PanelViewRegistry } from './PanelViewRegistry.ts'
import './loadManagerViews.ts'

/** Left-rail groups. Prop Schema leads when a component/layout definition is open. */
export function railGroups(definitionOpen: boolean, designSystem = false): RailTab[][] {
  return PanelViewRegistry.getRailGroups({ definitionOpen, designSystem })
}

/** Footer tabs, above Keyboard Shortcuts. Tours lives here. */
export function railFooter(definitionOpen: boolean, designSystem = false): RailTab[] {
  return PanelViewRegistry.getFooterTabs({ definitionOpen, designSystem })
}
