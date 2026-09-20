import React, { useEffect, useState } from 'react';
import { ipc } from '../ipc';
import { tellFrameworkPreview } from '../canvasQuery.js';
import { ATOM_FRAMEWORK_PRESET, generateFrameworkCss } from '../framework-engine.ts';
import FrameworkColorsTab from './FrameworkColorsTab.jsx';
import FrameworkTypographyTab from './FrameworkTypographyTab.jsx';
import FrameworkSpacingTab from './FrameworkSpacingTab.jsx';
import FrameworkPreferencesTab from './FrameworkPreferencesTab.jsx';
import Tooltip from '../shortcuts/Tooltip.tsx';
import { DropletIcon, GearIcon, ResetIcon, SaveIcon, SpaceIcon, TextIcon, TrashIcon } from '../icons/index.ts';

function IconTip({ label, children }) {
  return (
    <Tooltip
      placement="bottom"
      content={
        <div className="s-tooltip-body">
          <div className="s-tooltip-row">
            <span className="s-tooltip-label">{label}</span>
          </div>
        </div>
      }
    >
      {children}
    </Tooltip>
  );
}

// The left-rail Framework panel: design-token settings for the open project.
// Owns load/save, the first-use chooser, and the four-tab shell.

const TABS = [
  { id: 'preferences', label: 'Preferences', Icon: GearIcon },
  { id: 'colors', label: 'Colors', Icon: DropletIcon },
  { id: 'typography', label: 'Typography', Icon: TextIcon },
  { id: 'spacing', label: 'Spacing', Icon: SpaceIcon },
];

const EMPTY_FRAMEWORK_SETTINGS = {
  colors: [],
  typography: [],
  spacing: [],
  preferences: {
    rootFontSize: 10,
    minScreenWidth: 320,
    maxScreenWidth: 1400,
    isRem: true,
  },
};

export default function FrameworkPanel({ project, showToast }) {
  const [settings, setSettings] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState('preferences');
  const [manualImport, setManualImport] = useState(false);
  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    let live = true;
    setLoaded(false);
    setSettings(null);
    setManualImport(false);
    setLoadError(null);
    (async () => {
      const result = await ipc.framework.read();
      if (!live) return;
      if (!result.ok) {
        setLoadError(result.error.message);
        setLoaded(true);
        return;
      }
      const value = result.value;
      if (value == null) {
        setSettings(null);
      } else if (value.error) {
        setLoadError(value.error);
      } else {
        setSettings(value);
      }
      setLoaded(true);
    })();
    return () => {
      live = false;
    };
  }, [project.path]);

  useEffect(() => {
    if (!settings) return;
    tellFrameworkPreview(generateFrameworkCss(settings));
  }, [settings]);

  const persist = async (next, success) => {
    const css = generateFrameworkCss(next);
    const result = await ipc.framework.write({ settings: next, css });
    if (!result.ok) {
      showToast?.(result.error.message, 'error');
      return result;
    }
    setSettings(next);
    if (result.value?.needsManualImport) setManualImport(true);
    if (success) showToast?.(success, 'success');
    return result;
  };

  const loadDefaults = () => persist(structuredClone(ATOM_FRAMEWORK_PRESET));
  const startFromScratch = () => persist(structuredClone(EMPTY_FRAMEWORK_SETTINGS));
  const resetToDefaults = () =>
    persist(structuredClone(ATOM_FRAMEWORK_PRESET), 'Reset to Atom Framework defaults');
  const removeFramework = async () => {
    const result = await ipc.framework.remove();
    if (!result.ok) {
      showToast?.(result.error.message, 'error');
      return;
    }
    setSettings(null);
    setManualImport(false);
    tellFrameworkPreview('');
    showToast?.('Removed the framework', 'success');
  };

  return (
    <div className="panel-section grow">
      <div className="panel-header">
        <h2>Framework</h2>
        {settings && (
          <div className="framework-header-actions">
            <div className="framework-header-group">
              <IconTip label="Save">
                <button
                  type="button"
                  className="titlebar-btn"
                  aria-label="Save"
                  onClick={() => persist(settings, 'Saved the framework')}
                >
                  <SaveIcon size={14} />
                </button>
              </IconTip>
              <IconTip label="Reset to defaults">
                <button
                  type="button"
                  className="titlebar-btn"
                  aria-label="Reset to defaults"
                  onClick={resetToDefaults}
                >
                  <ResetIcon size={14} />
                </button>
              </IconTip>
            </div>
            <IconTip label="Delete">
              <button
                type="button"
                className="titlebar-btn framework-header-delete"
                aria-label="Delete"
                onClick={removeFramework}
              >
                <TrashIcon size={14} />
              </button>
            </IconTip>
          </div>
        )}
      </div>
      <div className="panel-body">
        {loaded && loadError && (
          <p className="framework-import-notice">Could not read atomcrafter.framework.json. {loadError}</p>
        )}
        {loaded && !settings && !loadError && (
          <div className="framework-chooser">
            <p className="framework-chooser-lead">
              This project has no design-token framework yet.
            </p>
            <button type="button" className="framework-chooser-option" onClick={loadDefaults}>
              <strong>Load Atom Framework defaults</strong>
              <span>A production-ready palette with type and spacing scales.</span>
            </button>
            <button type="button" className="framework-chooser-option" onClick={startFromScratch}>
              <strong>Start from scratch</strong>
              <span>Empty colours, typography, and spacing.</span>
            </button>
          </div>
        )}
        {manualImport && (
          <p className="framework-import-notice">
            No base layout was found. Add{' '}
            <code>@import '../styles/framework.css';</code> to a global stylesheet.
          </p>
        )}
        {settings && (
          <>
            <div className="framework-tabs" role="tablist">
              {TABS.map((t) => (
                <IconTip key={t.id} label={t.label}>
                  <button
                    type="button"
                    role="tab"
                    aria-label={t.label}
                    aria-selected={tab === t.id}
                    className={tab === t.id ? 'on' : ''}
                    onClick={() => setTab(t.id)}
                  >
                    <t.Icon size={14} />
                  </button>
                </IconTip>
              ))}
            </div>
            <div className="framework-tab-body" role="tabpanel">
              {tab === 'colors' && (
                <FrameworkColorsTab
                  colors={settings.colors ?? []}
                  onChange={(colors) => setSettings({ ...settings, colors })}
                />
              )}
              {tab === 'typography' && (
                <FrameworkTypographyTab
                  typography={settings.typography ?? []}
                  onChange={(typography) => setSettings({ ...settings, typography })}
                />
              )}
              {tab === 'spacing' && (
                <FrameworkSpacingTab
                  spacing={settings.spacing ?? []}
                  onChange={(spacing) => setSettings({ ...settings, spacing })}
                />
              )}
              {tab === 'preferences' && (
                <FrameworkPreferencesTab
                  preferences={settings.preferences}
                  onChange={(preferences) => setSettings({ ...settings, preferences })}
                />
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
