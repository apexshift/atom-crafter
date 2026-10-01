import React, { useEffect, useState, type ComponentType, type ReactElement } from 'react';
import { PanelViewHeader } from '../ui/Panel.tsx';
import { ipc, type Result, type IpcError, type FrameworkWriteResult } from '../ipc';
import { tellFrameworkPreview } from '../canvasQuery.js';
import { ATOM_FRAMEWORK_PRESET, generateFrameworkCss } from '../framework-engine.ts';
import type {
  FrameworkColorSettings,
  FrameworkPreferencesSettings,
  FrameworkSettings,
  FrameworkSpacingSettings,
  FrameworkTypographySettings,
} from '../../shared/frameworkSettings';
import FrameworkColorsTab from './FrameworkColorsTab.jsx';
import FrameworkTypographyTab from './FrameworkTypographyTab.jsx';
import FrameworkSpacingTab from './FrameworkSpacingTab.jsx';
import FrameworkPreferencesTab from './FrameworkPreferencesTab.jsx';
import Tooltip from '../ui/Tooltip.tsx';
import { DropletIcon, GearIcon, ResetIcon, SaveIcon, SpaceIcon, TextIcon, TrashIcon } from '../icons/index.ts';
import type { ShowToast } from '../page/usePageModel.ts';
import type { IconProps } from '../icons/wrapIcon.tsx';

interface IconTipProps {
  label: string;
  children: ReactElement;
}

function IconTip({ label, children }: IconTipProps) {
  return (
    <Tooltip
      side="bottom"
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

type FrameworkTabId = 'preferences' | 'colors' | 'typography' | 'spacing';

const TABS: ReadonlyArray<{ id: FrameworkTabId; label: string; Icon: ComponentType<IconProps> }> = [
  { id: 'preferences', label: 'Preferences', Icon: GearIcon },
  { id: 'colors', label: 'Colors', Icon: DropletIcon },
  { id: 'typography', label: 'Typography', Icon: TextIcon },
  { id: 'spacing', label: 'Spacing', Icon: SpaceIcon },
];

const EMPTY_FRAMEWORK_SETTINGS: FrameworkSettings = {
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

interface FrameworkPanelProps {
  project: { path: string };
  showToast?: ShowToast;
}

/** Parse error object returned by framework:read when JSON is corrupt. */
function frameworkReadError(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  if (!('error' in value) || 'colors' in value) return null;
  const err = Reflect.get(value, 'error');
  return typeof err === 'string' ? err : null;
}

function asFrameworkSettings(value: unknown): FrameworkSettings | null {
  if (value == null) return null;
  if (typeof value !== 'object') return null;
  if (Array.isArray(value)) return null;
  if (!('colors' in value)) return null;
  if (!Array.isArray(Reflect.get(value, 'colors'))) return null;
  return value as FrameworkSettings;
}

export default function FrameworkPanel({ project, showToast }: FrameworkPanelProps) {
  const [settings, setSettings] = useState<FrameworkSettings | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<FrameworkTabId>('preferences');
  const [manualImport, setManualImport] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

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
      const value: unknown = result.value;
      if (value == null) {
        setSettings(null);
      } else {
        const err = frameworkReadError(value);
        if (err != null) {
          setLoadError(err);
        } else {
          setSettings(asFrameworkSettings(value));
        }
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

  const persist = async (
    next: FrameworkSettings,
    success?: string
  ): Promise<Result<FrameworkWriteResult, IpcError>> => {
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
    <>
      <PanelViewHeader
        title={<h2>Framework</h2>}
        actions={settings && (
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
      />
      <div className="panel__body__view">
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
                  onChange={(colors: FrameworkColorSettings) => setSettings({ ...settings, colors })}
                />
              )}
              {tab === 'typography' && (
                <FrameworkTypographyTab
                  typography={settings.typography ?? []}
                  onChange={(typography: FrameworkTypographySettings) =>
                    setSettings({ ...settings, typography })
                  }
                />
              )}
              {tab === 'spacing' && (
                <FrameworkSpacingTab
                  spacing={settings.spacing ?? []}
                  onChange={(spacing: FrameworkSpacingSettings) =>
                    setSettings({ ...settings, spacing })
                  }
                />
              )}
              {tab === 'preferences' && (
                <FrameworkPreferencesTab
                  preferences={settings.preferences}
                  onChange={(preferences: FrameworkPreferencesSettings) =>
                    setSettings({ ...settings, preferences })
                  }
                />
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
}
