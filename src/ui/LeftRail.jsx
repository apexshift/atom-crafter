import React, { useContext, useEffect, useRef, useState } from 'react';
import {
  PagePanelIcon,
  NavigatorIcon,
  ComponentFillIcon,
  AssetManagerIcon,
  CmsIcon,
  VariableIcon,
  HistoryIcon,
} from './Icons.jsx';
import { matchEvent } from '../shortcuts/matcher';
import { AppModeContext } from '../shortcuts/appModeContext';

const TABS = [
  { id: 'pages', title: 'Pages', shortcut: 'P', Icon: PagePanelIcon },
  { id: 'navigator', title: 'Navigator', shortcut: 'Z', Icon: NavigatorIcon },
  { id: 'components', title: 'Components', shortcut: '⇧A', Icon: ComponentFillIcon },
  { id: 'assets', title: 'Assets', shortcut: 'J', Icon: AssetManagerIcon },
  { id: 'cms', title: 'CMS', shortcut: '⌥C', Icon: CmsIcon },
  { id: 'variables', title: 'Variables', shortcut: '⌥V', Icon: VariableIcon },
  { id: 'history', title: 'History', shortcut: '⌥H', Icon: HistoryIcon },
];

const TOOLTIP_DELAY = 500;

// Webflow-style icon rail. Clicking the active tab collapses the panel.
// Hovering a button for a moment shows a tooltip with its keyboard shortcut.
export default function LeftRail({ active, onSelect }) {
  const [tip, setTip] = useState(null); // {id, left, top}
  const timerRef = useRef(null);

  const showSoon = (id) => (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(
      () => setTip({ id, left: rect.right + 10, top: rect.top + rect.height / 2 }),
      TOOLTIP_DELAY
    );
  };

  const hide = () => {
    clearTimeout(timerRef.current);
    setTip(null);
  };

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const appMode = useContext(AppModeContext);
  const appModeRef = useRef(appMode);
  appModeRef.current = appMode;

  // Panel toggles dispatch through the matcher (#154). appModeRef is always
  // current, so the effect registers once and never re-registers on mode changes.
  useEffect(() => {
    const onKey = (e) => {
      switch (matchEvent(e, appModeRef.current)) {
        case 'togglePagesPanel':      e.preventDefault(); onSelect('pages');     return;
        case 'toggleNavigatorPanel':  e.preventDefault(); onSelect('navigator'); return;
        case 'toggleComponentsPanel': e.preventDefault(); onSelect('components');return;
        case 'toggleAssetsPanel':     e.preventDefault(); onSelect('assets');    return;
        case 'toggleCmsPanel':        e.preventDefault(); onSelect('cms');       return;
        case 'toggleVariablesPanel':  e.preventDefault(); onSelect('variables'); return;
        case 'toggleHistoryPanel':    e.preventDefault(); onSelect('history');   return;
      }
    };
    // global-shortcut: the rail's seven panel toggles — togglePagesPanel,
    // toggleNavigatorPanel, toggleComponentsPanel, toggleAssetsPanel,
    // toggleCmsPanel, toggleVariablesPanel, toggleHistoryPanel.
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSelect]);

  const tipTab = tip && TABS.find((t) => t.id === tip.id);

  return (
    <div className="rail">
      {TABS.map(({ id, Icon }) => (
        <button
          key={id}
          className={`rail-btn ${active === id ? 'on' : ''}`}
          onMouseEnter={showSoon(id)}
          onMouseLeave={hide}
          onClick={() => {
            hide();
            onSelect(id);
          }}
        >
          <Icon size={20} />
        </button>
      ))}
      {tipTab && (
        <div className="rail-tooltip" style={{ left: tip.left, top: tip.top }}>
          {tipTab.title} ({tipTab.shortcut})
        </div>
      )}
    </div>
  );
}
