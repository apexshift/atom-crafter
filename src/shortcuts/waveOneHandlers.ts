// consumer: Wave 1 store-backed command registrations — panel toggles and project actions
// Wave 1 handler registration (#518) — store-backed commands only.
// Waves 2/3 will add docks/preview/editing commands once their state is lifted.

import { register } from './commandRegistry.ts';
import { useWorkspaceStore } from '../workspace/useWorkspaceStore.ts';
import { useGitStore } from '../git/useGitStore.ts';
import { useTourStore } from '../tours/useTourStore.ts';
import { useSelectionStore } from '../selection/useSelectionStore.ts';

const tv = (panel: 'manager' | 'inspector', view: string) => () =>
  useWorkspaceStore.getState().toggleView(panel, view);

export function registerWaveOneHandlers(): void {
  // Left rail — manager panel toggles
  register('togglePagesPanel',        tv('manager', 'pages'));
  register('toggleSiteMapPanel',      tv('manager', 'sitemap'));
  register('toggleNavigatorPanel',    tv('manager', 'navigator'));
  register('togglePropSchemaPanel',   tv('manager', 'prop-schema'));
  register('toggleLayoutsPanel',      tv('manager', 'layouts'));
  register('toggleComponentsPanel',   tv('manager', 'components'));
  register('toggleAssetsPanel',       tv('manager', 'assets'));
  register('toggleCmsPanel',          tv('manager', 'cms'));
  register('toggleVariablesPanel',    tv('manager', 'variables'));
  register('toggleFrameworkPanel',    tv('manager', 'framework'));
  register('toggleIntegrationsPanel', tv('manager', 'integrations'));
  register('toggleDataSourcesPanel', tv('manager', 'data-sources'));
  register('toggleHistoryPanel',      tv('manager', 'history'));

  // Right panel — inspector toggles
  register('showStylePanel',    tv('inspector', 'style'));
  register('showSettingsPanel', tv('inspector', 'settings'));
  register('showPropsPanel',    tv('inspector', 'props'));
  // Switch to Settings and focus the class field. Applicability (a node must
  // be selected) mirrors the keyboard handler in useUndoShortcuts.ts — the
  // handler is a no-op when nothing is selected, same as pressing ⌘Enter.
  register('focusClassField', () => {
    const sel = useSelectionStore.getState();
    if (!sel.selectedId) return;
    useWorkspaceStore.getState().setView('inspector', 'settings');
    sel.setClassFocus((n: number) => n + 1);
  });

  // Project
  register('showTours',  () => useTourStore.getState().openTours());
  register('gitCommit',  () => useGitStore.getState().bumpCommitRequest());
}
