// consumer: project lifecycle use-cases (#705)
// loadProject and leaveProject with explicit collaborators replacing wire().
// Called by the compositor with toast, preview, and busy as explicit args.

import { ipc } from '../../../platform/ipc.ts';
import { usePageStore } from '../../../client/page/usePageStore.ts';
import { useWorkspaceStore } from '../../../client/workspace/useWorkspaceStore.ts';
import { viewWithoutDesignSystem } from '../designSystemGate.ts';
import { STRUCTURE_TAB } from '../../../primitives/ui/managerViewIds.ts';
import type { ScanPage } from '../PagesPanel.tsx';

export type LoadProjectDeps = {
  showToast: (msg: string, kind?: string) => void;
  setBusy: (msg: string | null) => void;
  startPreview: (path: string) => Promise<void>;
  /** Show the base breakpoint; the canvas store corrects it again once the
   *  project's own breakpoints load from disk. */
  showBaseBreakpoint: () => void;
  setManagerView: (panel: string, view: string) => void;
  onTrailingSlash: (s: string) => void;
};

/**
 * Open a project: scan it, start the dev server, and select the first page.
 * Returns the first page from the scan (the compositor then calls selectPage
 * with page-model deps), or null when no page is found.
 */
export async function loadProject(
  projectPath: string,
  deps: LoadProjectDeps,
): Promise<ScanPage | null> {
  const name =
    projectPath.split(/[\\/]/).filter(Boolean).pop() || projectPath;
  await ipc.recents.add(projectPath);
  await ipc.project.watch(projectPath);
  usePageStore.getState().setProject({ path: projectPath, name });
  deps.setManagerView('manager', STRUCTURE_TAB);
  deps.showBaseBreakpoint();
  useWorkspaceStore.getState().setDesignSystemEntitled(false);
  const entitledResult = await ipc.designSystem.entitled(projectPath);
  const entitled = entitledResult.ok && entitledResult.value === true;
  useWorkspaceStore.getState().setDesignSystemEntitled(entitled);
  const managerView = useWorkspaceStore.getState().manager.view;
  const nextView = viewWithoutDesignSystem(managerView, entitled);
  if (nextView !== managerView) useWorkspaceStore.getState().setView('manager', nextView);

  const result = await usePageStore.getState().rescan(projectPath, deps.onTrailingSlash);
  if (!result) {
    deps.setBusy(null);
    deps.showToast("Couldn't scan that project.", 'error');
    return null;
  }

  const hasDepsResult = await ipc.project.hasNodeModules(projectPath);
  const hasDeps = hasDepsResult.ok ? hasDepsResult.value : false;
  if (!hasDeps) {
    const installResult = await ipc.project.installDeps(projectPath);
    if (!installResult.ok) {
      deps.showToast(installResult.error.message, 'error');
    }
    deps.setBusy(null);
  }
  void deps.startPreview(projectPath);

  return (
    result.pages.find((p) => p.name === 'index.astro') ||
    result.pages[0] ||
    null
  );
}

export type LeaveProjectDeps = {
  flushSave: () => Promise<void>;
};

/**
 * Leave the current project. Flushes unsaved changes then hands off to
 * the main process (which will close this window or reload into `next`).
 */
export async function leaveProject(
  next: string | null = null,
  deps: LeaveProjectDeps,
): Promise<void> {
  await deps.flushSave();
  useWorkspaceStore.getState().setDesignSystemEntitled(false);
  useWorkspaceStore.getState().setInteraction(false);
  useWorkspaceStore.getState().resetLayerUpgrade();
  await ipc.project.close(next);
}
