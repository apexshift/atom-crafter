// consumer: the icon rail; specific chrome with one caller, a relocation candidate.
import React, { useContext, useEffect, useMemo, useRef } from 'react';
import type { ComponentType } from 'react';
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
  KeyboardIcon,
  ComponentPropertiesIcon,
} from '../icons/index.ts';
import { matchEvent } from '../shortcuts/matcher';
import { AppModeContext } from '../shortcuts/appModeContext';
import ShortcutTooltip from '../shortcuts/ShortcutTooltip.tsx';
import { FloatingDelayGroup } from './Tooltip.tsx';
import {
  TOOLTIP_OPEN_DELAY,
  TOOLTIP_CLOSE_DELAY,
  TOOLTIP_WARMUP_MS,
} from '../shortcuts/tooltipTimings.ts';
import { PROP_SCHEMA_TAB } from '../panels/propSchemaGate.ts';

type RailIcon = ComponentType<{ size?: number }>;

type RailTab = {
  id: string;
  commandId: string;
  Icon: RailIcon;
};

const NAV_GROUP: RailTab[] = [
  { id: 'pages', commandId: 'togglePagesPanel', Icon: PagePanelIcon },
  { id: 'navigator', commandId: 'toggleNavigatorPanel', Icon: NavigatorIcon },
];

const PROP_SCHEMA_GROUP: RailTab[] = [
  {
    id: PROP_SCHEMA_TAB,
    commandId: 'togglePropSchemaPanel',
    Icon: ComponentPropertiesIcon,
  },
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

/** Left-rail groups. Prop Schema is its own group between Navigator and Layouts. */
export function railGroups(definitionOpen: boolean): RailTab[][] {
  return [
    NAV_GROUP,
    ...(definitionOpen ? [PROP_SCHEMA_GROUP] : []),
    LIBRARY_GROUP,
    DESIGN_GROUP,
    MEDIA_GROUP,
    HISTORY_GROUP,
  ];
}

export interface PanelRailProps {
  active?: string | null;
  /** Component/layout definition open — unlocks the Prop Schema tab (#393). */
  definitionOpen?: boolean;
  onSelect: (id: string) => void;
  shortcutsOpen?: boolean;
  onToggleShortcuts?: () => void;
}

// Webflow-style icon rail. Clicking the active tab collapses the panel.
// Hovering a button for a moment shows a two-stage shortcut tooltip.
export default function PanelRail({
  active,
  definitionOpen = false,
  onSelect,
  shortcutsOpen,
  onToggleShortcuts,
}: PanelRailProps): React.JSX.Element {
  const appMode = useContext(AppModeContext);
  const appModeRef = useRef(appMode);
  appModeRef.current = appMode;
  const definitionOpenRef = useRef(definitionOpen);
  definitionOpenRef.current = definitionOpen;
  const groups = useMemo(() => railGroups(definitionOpen), [definitionOpen]);

  // Panel toggles dispatch through the matcher (#154). appModeRef is always
  // current, so the effect registers once and never re-registers on mode changes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      switch (matchEvent(e, appModeRef.current)) {
        case 'togglePagesPanel':
          e.preventDefault();
          onSelect('pages');
          return;
        case 'toggleNavigatorPanel':
          e.preventDefault();
          onSelect('navigator');
          return;
        case 'togglePropSchemaPanel':
          if (!definitionOpenRef.current) return;
          e.preventDefault();
          onSelect(PROP_SCHEMA_TAB);
          return;
        case 'toggleLayoutsPanel':
          e.preventDefault();
          onSelect('layouts');
          return;
        case 'toggleComponentsPanel':
          e.preventDefault();
          onSelect('components');
          return;
        case 'toggleTemplatesPanel':
          e.preventDefault();
          onSelect('templates');
          return;
        case 'toggleAssetsPanel':
          e.preventDefault();
          onSelect('assets');
          return;
        case 'toggleCmsPanel':
          e.preventDefault();
          onSelect('cms');
          return;
        case 'toggleVariablesPanel':
          e.preventDefault();
          onSelect('variables');
          return;
        case 'toggleFrameworkPanel':
          e.preventDefault();
          onSelect('framework');
          return;
        case 'toggleHistoryPanel':
          e.preventDefault();
          onSelect('history');
          return;
      }
    };
    // global-shortcut: the rail's panel toggles — togglePagesPanel,
    // toggleNavigatorPanel, togglePropSchemaPanel, toggleLayoutsPanel,
    // toggleComponentsPanel, toggleTemplatesPanel, toggleAssetsPanel,
    // toggleCmsPanel, toggleVariablesPanel, toggleFrameworkPanel,
    // toggleHistoryPanel.
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSelect]);

  return (
    <div className="rail">
      <FloatingDelayGroup
        delay={{ open: TOOLTIP_OPEN_DELAY, close: TOOLTIP_CLOSE_DELAY }}
        timeoutMs={TOOLTIP_WARMUP_MS}
      >
        {groups.map((group, gi) => (
          <React.Fragment key={group[0].id}>
            {gi > 0 ? <div className="rail-divider" role="separator" /> : null}
            {group.map(({ id, commandId, Icon }) => (
              <ShortcutTooltip key={id} commandId={commandId} side="left" align="center">
                <button
                  className={`rail-btn ${active === id ? 'on' : ''}`}
                  data-tab={id}
                  onClick={() => onSelect(id)}
                >
                  <Icon size={20} />
                </button>
              </ShortcutTooltip>
            ))}
          </React.Fragment>
        ))}
        <span className="rail-spacer" />
        <div className="rail-divider" role="separator" />
        <ShortcutTooltip commandId="showShortcuts" side="left" align="center">
          <button
            className={`rail-btn rail-btn-foot ${shortcutsOpen ? 'on' : ''}`}
            aria-label="Keyboard Shortcuts"
            onClick={onToggleShortcuts}
          >
            <KeyboardIcon size={20} />
          </button>
        </ShortcutTooltip>
      </FloatingDelayGroup>
    </div>
  );
}
