// consumer: the right inspector rail; mirrors PanelRail on the left with Style/Settings/Props tabs.
import React, { useContext, useEffect, useMemo, useRef } from 'react';
import { SparkleIcon, GearIcon, ComponentFillIcon } from '../icons/index.ts';
import { matchEvent } from '../shortcuts/matcher';
import { AppModeContext } from '../shortcuts/appModeContext';
import Rail, { type RailTab } from './Rail.tsx';

export type InspectorTab = 'style' | 'settings' | 'props';

const STYLE_TAB: RailTab = { id: 'style', commandId: 'showStylePanel', Icon: SparkleIcon };
const SETTINGS_TAB: RailTab = { id: 'settings', commandId: 'showSettingsPanel', Icon: GearIcon };
const PROPS_TAB: RailTab = { id: 'props', commandId: 'showPropsPanel', Icon: ComponentFillIcon };

export interface InspectorRailProps {
  active: InspectorTab | null;
  onSelect: (id: InspectorTab) => void;
  /** Shows the Props tab and enables its keyboard shortcut — true when a component or layout is selected. */
  propsEnabled?: boolean;
}

export default function InspectorRail({
  active,
  onSelect,
  propsEnabled = false,
}: InspectorRailProps): React.JSX.Element {
  const appMode = useContext(AppModeContext);
  const appModeRef = useRef(appMode);
  appModeRef.current = appMode;
  const propsEnabledRef = useRef(propsEnabled);
  propsEnabledRef.current = propsEnabled;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      switch (matchEvent(e, appModeRef.current)) {
        case 'showStylePanel':
          e.preventDefault();
          onSelect('style');
          return;
        case 'showSettingsPanel':
          e.preventDefault();
          onSelect('settings');
          return;
        case 'showPropsPanel':
          if (!propsEnabledRef.current) return;
          e.preventDefault();
          onSelect('props');
          return;
      }
    };
    // global-shortcut: showPropsPanel (A), showStylePanel (S), showSettingsPanel (D).
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSelect]);

  const groups = useMemo(
    () => [
      ...(propsEnabled ? [[PROPS_TAB]] : []),
      [STYLE_TAB],
      [SETTINGS_TAB],
    ],
    [propsEnabled],
  );

  return (
    <Rail
      groups={groups}
      active={active}
      onSelect={onSelect}
      side="right"
      className="inspectors"
    />
  );
}
