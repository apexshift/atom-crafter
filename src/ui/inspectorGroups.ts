// consumer: inspector panel rail tab group definitions — wired into App.tsx only.
// inspector panel rail groups — tab definitions for the right (inspector) panel rail.
import { SparkleIcon, GearIcon, ComponentFillIcon } from '../icons/index.ts';
import type { RailTab } from './Rail.tsx';

const STYLE_TAB: RailTab = { id: 'style', commandId: 'showStylePanel', Icon: SparkleIcon };
const SETTINGS_TAB: RailTab = { id: 'settings', commandId: 'showSettingsPanel', Icon: GearIcon };
const PROPS_TAB: RailTab = { id: 'props', commandId: 'showPropsPanel', Icon: ComponentFillIcon };

/** Right-rail groups. Props tab leads when a component or layout is selected. */
export function inspectorRailGroups(propsEnabled: boolean): RailTab[][] {
  return [
    ...(propsEnabled ? [[PROPS_TAB]] : []),
    [STYLE_TAB],
    [SETTINGS_TAB],
  ];
}
