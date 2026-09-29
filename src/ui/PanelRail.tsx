// consumer: the icon rail; specific chrome with one caller, a relocation candidate.
import React, { useContext, useEffect, useRef } from 'react';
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

type RailIcon = ComponentType<{ size?: number }>;

type RailTab = {
  id: string;
  commandId: string;
  Icon: RailIcon;
};

const GROUPS: RailTab[][] = [
  [
    { id: 'pages',      commandId: 'togglePagesPanel',      Icon: PagePanelIcon      },
    { id: 'navigator',  commandId: 'toggleNavigatorPanel',  Icon: NavigatorIcon      },
  ],
  [
    { id: 'layouts',    commandId: 'toggleLayoutsPanel',    Icon: LayoutIcon         },
    { id: 'components', commandId: 'toggleComponentsPanel', Icon: ComponentFillIcon  },
    { id: 'templates',  commandId: 'toggleTemplatesPanel',  Icon: TemplateIcon       },
  ],
  [
    { id: 'framework',  commandId: 'toggleFrameworkPanel',  Icon: FrameworkIcon      },
    { id: 'variables',  commandId: 'toggleVariablesPanel',  Icon: VariableIcon       },
  ],
  [
    { id: 'assets',     commandId: 'toggleAssetsPanel',     Icon: AssetManagerIcon   },
    { id: 'cms',        commandId: 'toggleCmsPanel',        Icon: CmsIcon            },
  ],
  [
    { id: 'history',    commandId: 'toggleHistoryPanel',    Icon: HistoryIcon        },
  ],
];
const TABS = GROUPS.flat();


export interface PanelRailProps {
  active?: string | null;
  onSelect: (id: string) => void;
  shortcutsOpen?: boolean;
  onToggleShortcuts?: () => void;
}

// Webflow-style icon rail. Clicking the active tab collapses the panel.
// Hovering a button for a moment shows a two-stage shortcut tooltip.
export default function PanelRail({ active, onSelect, shortcutsOpen, onToggleShortcuts }: PanelRailProps): React.JSX.Element {
  const appMode = useContext(AppModeContext);
  const appModeRef = useRef(appMode);
  appModeRef.current = appMode;

  // Panel toggles dispatch through the matcher (#154). appModeRef is always
  // current, so the effect registers once and never re-registers on mode changes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      switch (matchEvent(e, appModeRef.current)) {
        case 'togglePagesPanel':      e.preventDefault(); onSelect('pages');     return;
        case 'toggleNavigatorPanel':  e.preventDefault(); onSelect('navigator'); return;
        case 'toggleLayoutsPanel':    e.preventDefault(); onSelect('layouts');   return;
        case 'toggleComponentsPanel': e.preventDefault(); onSelect('components');return;
        case 'toggleTemplatesPanel':  e.preventDefault(); onSelect('templates'); return;
        case 'toggleAssetsPanel':     e.preventDefault(); onSelect('assets');    return;
        case 'toggleCmsPanel':        e.preventDefault(); onSelect('cms');       return;
        case 'toggleVariablesPanel':  e.preventDefault(); onSelect('variables'); return;
        case 'toggleFrameworkPanel':  e.preventDefault(); onSelect('framework'); return;
        case 'toggleHistoryPanel':    e.preventDefault(); onSelect('history');   return;
      }
    };
    // global-shortcut: the rail's ten panel toggles — togglePagesPanel,
    // toggleNavigatorPanel, toggleLayoutsPanel, toggleComponentsPanel,
    // toggleTemplatesPanel,
    // toggleAssetsPanel, toggleCmsPanel, toggleVariablesPanel,
    // toggleFrameworkPanel, toggleHistoryPanel.
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSelect]);

  return (
    <div className="rail">
      <FloatingDelayGroup
        delay={{ open: TOOLTIP_OPEN_DELAY, close: TOOLTIP_CLOSE_DELAY }}
        timeoutMs={TOOLTIP_WARMUP_MS}
      >
        {GROUPS.map((group, gi) => (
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
