// consumer: Wave 1 store-backed command registrations — panel toggles and project actions
// Wave 1 handler registration (#518) — store-backed commands only.
// Waves 2/3 will add docks/preview/editing commands once their state is lifted.

import { register } from './commandRegistry.ts';
import { useWorkspaceStore } from '../../client/workspace/useWorkspaceStore.ts';
import { useGitStore } from '../../client/git/useGitStore.ts';
import { anchorId, useSelectionStore } from '../../client/selection/useSelectionStore.ts';
import { TOURS_TAB, STRUCTURE_TAB } from '../../primitives/ui/managerViewIds.ts';

const tv = (panel: 'manager' | 'inspector', view: string) => () =>
  useWorkspaceStore.getState().toggleView(panel, view);

export function registerWaveOneHandlers(): void {
  // Left rail — manager panel toggles
  register('togglePagesPanel',        tv('manager', 'pages'));
  register('toggleStructurePanel',    tv('manager', STRUCTURE_TAB));
  register('togglePropSchemaPanel',   tv('manager', 'prop-schema'));
  register('toggleLayoutsPanel',      tv('manager', 'layouts'));
  register('toggleComponentsPanel',   tv('manager', 'components'));
  register('toggleAssetsPanel',       tv('manager', 'assets'));
  register('toggleCmsPanel',          tv('manager', 'cms'));
  register('toggleVariablesPanel',    tv('manager', 'variables'));
  register('toggleDesignSystemPanel', () => {
    if (!useWorkspaceStore.getState().designSystemEntitled) return;
    tv('manager', 'design-system')();
  });
  register('toggleDataSourcesPanel', tv('manager', 'data-sources'));
  register('toggleHistoryPanel',      tv('manager', 'history'));

  // Right panel — inspector toggles
  register('showStylePanel',    tv('inspector', 'style'));
  register('showSettingsPanel', tv('inspector', 'settings'));
  register('showPropsPanel',    tv('inspector', 'props'));
  // Switch to Style and focus the selector add input. Applicability (a node
  // must be selected) mirrors the keyboard handler in useUndoShortcuts.ts —
  // the handler is a no-op when nothing is selected, same as pressing ⌘Enter.
  register('focusSelectorField', () => {
    const sel = useSelectionStore.getState();
    if (!anchorId(sel.selectedIds)) return;
    useWorkspaceStore.getState().setView('inspector', 'style');
    sel.setSelectorFocus((n: number) => n + 1);
  });

  // Project
  register('showTours', () => useWorkspaceStore.getState().toggleView('manager', TOURS_TAB));
  register('gitCommit',  () => useGitStore.getState().bumpCommitRequest());
}
