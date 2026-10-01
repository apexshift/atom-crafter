// consumer: manager panel rail tab group definitions — wired into App.tsx only.
// manager panel rail groups — tab definitions for the left (manager) panel rail.
import {
  PagePanelIcon,
  NavigatorIcon,
  LayoutIcon,
  ComponentFillIcon,
  TemplateIcon,
  AssetManagerIcon,
  CmsIcon,
  VariableIcon,
  FrameworkIcon,
  HistoryIcon,
  ComponentPropertiesIcon,
} from '../icons/index.ts';
import type { RailTab } from './Rail.tsx';
import { PROP_SCHEMA_TAB } from '../panels/propSchemaGate.ts';

const NAV_GROUP: RailTab[] = [
  { id: 'pages', commandId: 'togglePagesPanel', Icon: PagePanelIcon },
  { id: 'navigator', commandId: 'toggleNavigatorPanel', Icon: NavigatorIcon },
];

const PROP_SCHEMA_GROUP: RailTab[] = [
  { id: PROP_SCHEMA_TAB, commandId: 'togglePropSchemaPanel', Icon: ComponentPropertiesIcon },
];

const LIBRARY_GROUP: RailTab[] = [
  { id: 'layouts', commandId: 'toggleLayoutsPanel', Icon: LayoutIcon },
  { id: 'components', commandId: 'toggleComponentsPanel', Icon: ComponentFillIcon },
  { id: 'templates', commandId: 'toggleTemplatesPanel', Icon: TemplateIcon },
];

const DESIGN_GROUP: RailTab[] = [
  { id: 'framework', commandId: 'toggleFrameworkPanel', Icon: FrameworkIcon },
  { id: 'variables', commandId: 'toggleVariablesPanel', Icon: VariableIcon },
];

const MEDIA_GROUP: RailTab[] = [
  { id: 'assets', commandId: 'toggleAssetsPanel', Icon: AssetManagerIcon },
  { id: 'cms', commandId: 'toggleCmsPanel', Icon: CmsIcon },
];

const HISTORY_GROUP: RailTab[] = [
  { id: 'history', commandId: 'toggleHistoryPanel', Icon: HistoryIcon },
];

/** Left-rail groups. Prop Schema leads when a component/layout definition is open. */
export function railGroups(definitionOpen: boolean): RailTab[][] {
  return [
    ...(definitionOpen ? [PROP_SCHEMA_GROUP] : []),
    NAV_GROUP,
    LIBRARY_GROUP,
    DESIGN_GROUP,
    MEDIA_GROUP,
    HISTORY_GROUP,
  ];
}
