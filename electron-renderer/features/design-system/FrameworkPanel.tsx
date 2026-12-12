import React, { useState, type ComponentType, type ReactElement } from 'react';
import { useExternalSync, useLoad } from '../../framework';
import { usePanelViewHead } from '../../primitives/ui/Panel.tsx';
import { ipc, type Result, type IpcError, type FrameworkWriteResult } from '../../platform/ipc';
import { tellFrameworkPreview } from '../../app/frameworkCanvasPreview.ts';
import { ATOM_FRAMEWORK_PRESET, generateFrameworkCss } from '../../primitives/tokens/framework-engine.ts';
import type {
  FrameworkColorSettings,
  FrameworkPreferencesSettings,
  FrameworkSettings,
  FrameworkSpacingSettings,
  FrameworkTypographySettings,
} from '../../../shared/frameworkSettings';
import FrameworkColorsTab, { type FrameworkColorSwatch } from './FrameworkColorsTab.jsx';
import FrameworkTypographyTab, { DEFAULT_GROUP as DEFAULT_TYPE_GROUP } from './FrameworkTypographyTab.jsx';
import FrameworkSpacingTab, { DEFAULT_GROUP as DEFAULT_SPACE_GROUP } from './FrameworkSpacingTab.jsx';
import FrameworkPreferencesTab from './FrameworkPreferencesTab.jsx';
import Tooltip from '../../primitives/ui/Tooltip.tsx';
import { DropletIcon, GearIcon, ResetIcon, SaveIcon, SpaceIcon, TextIcon, TrashIcon } from '../../primitives/icons/index.ts';
import type { ShowToast } from '../../../engine/page/pageModel.ts';
import type { IconProps } from '../../primitives/icons/wrapIcon.tsx';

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
  ColorSwatch: FrameworkColorSwatch;
}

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

export default function FrameworkPanel({ project, showToast, ColorSwatch }: FrameworkPanelProps) {
  const [settings, setSettings] = useState<FrameworkSettings | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<FrameworkTabId>('preferences');
  const [manualImport, setManualImport] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useLoad(async (signal) => {
    setLoaded(false);
    setSettings(null);
    setManualImport(false);
    setLoadError(null);
    const result = await ipc.designSystem.read();
    if (signal.aborted) return;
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
  }, [project.path]);

  if (settings && tab === 'typography' && !settings.typography?.length) {
    setSettings({ ...settings, typography: [DEFAULT_TYPE_GROUP] });
  }
  if (settings && tab === 'spacing' && !settings.spacing?.length) {
    setSettings({ ...settings, spacing: [DEFAULT_SPACE_GROUP] });
  }

  useExternalSync(() => {
    if (!settings) return;
    tellFrameworkPreview(generateFrameworkCss(settings));
  }, [settings]);

  const persist = async (
    next: FrameworkSettings,
    success?: string
  ): Promise<Result<FrameworkWriteResult, IpcError>> => {
    const css = generateFrameworkCss(next);
    const result = await ipc.designSystem.write({ settings: next, css });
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
    persist(structuredClone(ATOM_FRAMEWORK_PRESET), 'Reset to Atom Design System defaults');
  const removeFramework = async () => {
    const result = await ipc.designSystem.remove();
    if (!result.ok) {
      showToast?.(result.error.message, 'error');
      return;
    }
    setSettings(null);
    setManualImport(false);
    tellFrameworkPreview('');
    showToast?.('Removed the Design System', 'success');
  };

  usePanelViewHead(
    <h2>Design System</h2>,
    settings ? (
      <div className="framework-header-actions">
        <div className="framework-header-group">
          <IconTip label="Save">
            <button
              type="button"
              className="titlebar-btn"
              aria-label="Save"
              onClick={() => persist(settings, 'Saved the Design System')}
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
    ) : undefined,
  );

  return (
    <div className="panel__body__view">
      {loaded && loadError && (
        <p className="framework-import-notice">Could not read .atomcrafter/design-system.json. {loadError}</p>
      )}
      {loaded && !settings && !loadError && (
        <div className="framework-chooser">
          <p className="framework-chooser-lead">
            This project has no Design System yet.
          </p>
          <button type="button" className="framework-chooser-option" onClick={loadDefaults}>
            <strong>Load Atom Design System defaults</strong>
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
          <code>@import '../styles/design-system.css';</code> to a global stylesheet.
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
                  id={`framework-tab-${t.id}`}
                  aria-label={t.label}
                  aria-selected={tab === t.id}
                  aria-controls="framework-tab-panel"
                  className={tab === t.id ? 'on' : ''}
                  onClick={() => setTab(t.id)}
                >
                  <t.Icon size={14} />
                </button>
              </IconTip>
            ))}
          </div>
          <div id="framework-tab-panel" className="framework-tab-body" role="tabpanel" aria-labelledby={`framework-tab-${tab}`}>
            {tab === 'colors' && (
              <FrameworkColorsTab
                colors={settings.colors ?? []}
                onChange={(colors: FrameworkColorSettings) => setSettings({ ...settings, colors })}
                ColorSwatch={ColorSwatch}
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
  );
}
