import { useState } from 'react';
import { useExternalSync, useLoad } from '../../framework/index.ts';
import { usePageStore } from '../../client/page/usePageStore.ts';
import { useWorkspaceStore } from '../../client/workspace/useWorkspaceStore.ts';
import { ipc } from '../../platform/ipc.ts';
import { pageRepo } from '../../platform/pageRepo.ts';
import type { CssLayersMarker } from '../../../shared/cascadeLayers.ts';
import { previewWrapsOf } from '../../../shared/layerPreview.ts';
import type { LayerUpgradeInventory } from '../../../shared/layerUpgrade.ts';
import type { UndoCommand } from '../../../engine/page/history.ts';
import type { EditorPageState } from '../../../engine/page/pageModel.ts';
import { cleanError } from '../../app/cleanError.ts';
import { ipcLayerUpgradeIo, runLayerDecline, runLayerUpgrade, type LayerUpgradeSync } from './applyLayerUpgrade.ts';
import { reloadOpenLayerUpgradeFiles } from './reloadOpenFiles.ts';
import { LayerUpgradeBanner } from './LayerUpgradeBanner.tsx';
import { LayerUpgradeDialog, type LayerUpgradePage } from './LayerUpgradeDialog.tsx';
import { ProjectSettingsDialog } from './ProjectSettingsDialog.tsx';
import { useLayerPreview } from './useLayerPreview.ts';
import './layer-upgrade.css';

export type LayerUpgradeHostProps = {
  projectPath: string;
  pushCommand: (cmd: UndoCommand) => void;
  showToast: (msg: string, kind?: string) => void;
  cancelPendingSave: () => void;
  getPageState: () => EditorPageState;
  setPageState: (state: EditorPageState) => void;
  patchCanvas: () => void;
  selectPage: (page: LayerUpgradePage) => void;
};

const workspace = () => useWorkspaceStore.getState();

function ticksOf(inventory: LayerUpgradeInventory): Set<string> {
  return new Set(inventory.items.map((item) => item.id));
}

function srcTextOf(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || !('text' in value)) return null;
  return typeof value.text === 'string' ? value.text : null;
}

export function LayerUpgradeHost({
  projectPath,
  pushCommand,
  showToast,
  cancelPendingSave,
  getPageState,
  setPageState,
  patchCanvas,
  selectPage,
}: LayerUpgradeHostProps) {
  const cssLayers = useWorkspaceStore((s) => s.cssLayers);
  const cssLayersLoaded = useWorkspaceStore((s) => s.cssLayersLoaded);
  const bannerDismissed = useWorkspaceStore((s) => s.layerBannerDismissed);
  const upgradeOpen = useWorkspaceStore((s) => s.layerUpgradeOpen);
  const settingsOpen = useWorkspaceStore((s) => s.projectSettingsOpen);
  const [inventory, setInventory] = useState<LayerUpgradeInventory | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const pages = usePageStore((s) => s.scan.pages);
  const currentPage = usePageStore((s) => s.currentPage);
  const currentPagePath = currentPage?.kind === 'page' ? currentPage.path : null;
  const preview = useLayerPreview(
    upgradeOpen && inventory !== null,
    inventory ? previewWrapsOf(inventory.items, ticked) : [],
    currentPagePath,
  );

  const loaded = useLoad(async () => {
    const result = await ipc.project.cssLayers();
    if (!result.ok) throw new Error(result.error.message);
    return result.value;
  }, [projectPath]);

  useExternalSync(() => {
    workspace().resetLayerUpgrade();
  }, [projectPath]);

  useExternalSync(() => {
    if (loaded.status !== 'ready') return;
    workspace().setCssLayers(loaded.value);
  }, [loaded]);

  const sync: LayerUpgradeSync = {
    beforeWrite: cancelPendingSave,
    afterWrite: (rels) =>
      reloadOpenLayerUpgradeFiles(
        {
          getPagePath: () => getPageState()?.path ?? null,
          readPage: async (path) => {
            const result = await pageRepo.read(path);
            if (!result.ok) return null;
            const value = result.value;
            return {
              editable: value.editable,
              ...(value.model !== undefined ? { model: value.model } : {}),
              ...(typeof value.source === 'string' ? { source: value.source } : {}),
              ...(value.reason !== undefined ? { reason: value.reason } : {}),
              ...(typeof value.digest === 'string' ? { digest: value.digest } : {}),
              dirty: false,
              path,
            };
          },
          setPageState: (state) => setPageState(state),
          patchCanvas,
          getCodeWinRel: () => {
            const win = workspace().codeWin;
            return win?.kind === 'file' ? win.rel : null;
          },
          readSrcText: async (rel) => {
            const result = await ipc.src.readText({ rel });
            if (!result.ok) return null;
            return srcTextOf(result.value);
          },
          setFileText: (text) => workspace().setFileText(text),
        },
        rels,
      ),
    setCssLayers: (marker) => workspace().setCssLayers(marker),
  };

  const openChecklist = async () => {
    const result = await ipc.project.layerUpgradeInventory();
    if (!result.ok) {
      showToast(result.error.message, 'error');
      return;
    }
    setInventory(result.value);
    setTicked(ticksOf(result.value));
    workspace().setProjectSettingsOpen(false);
    workspace().setLayerUpgradeOpen(true);
  };

  const closeDialog = () => {
    preview.stop();
    workspace().setLayerUpgradeOpen(false);
    setInventory(null);
  };

  const apply = async () => {
    if (!inventory) return;
    setBusy(true);
    preview.releaseCanvas();
    try {
      await runLayerUpgrade(ipcLayerUpgradeIo(), inventory, ticked, pushCommand, sync);
      closeDialog();
    } catch (err) {
      showToast(cleanError(err), 'error');
      preview.restart();
    } finally {
      setBusy(false);
    }
  };

  const decline = async () => {
    setBusy(true);
    try {
      await runLayerDecline(ipcLayerUpgradeIo(), cssLayers, pushCommand, sync);
      workspace().setLayerUpgradeOpen(false);
      setInventory(null);
    } catch (err) {
      showToast(cleanError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const showBanner = cssLayersLoaded && cssLayers === null && !bannerDismissed;
  const marker: CssLayersMarker | null = cssLayers;

  return (
    <>
      {showBanner ? (
        <LayerUpgradeBanner
          onUpgrade={() => void openChecklist()}
          onDecline={() => void decline()}
          onDismiss={() => workspace().dismissLayerBanner()}
        />
      ) : null}
      {settingsOpen ? (
        <ProjectSettingsDialog
          cssLayers={marker}
          onUpgrade={() => void openChecklist()}
          onClose={() => workspace().setProjectSettingsOpen(false)}
        />
      ) : null}
      {upgradeOpen && inventory ? (
        <LayerUpgradeDialog
          items={inventory.items}
          ticked={ticked}
          busy={busy}
          pages={pages}
          currentPagePath={currentPagePath}
          preview={preview.view}
          onToggle={(id) => {
            setTicked((current) => {
              const next = new Set(current);
              if (next.has(id)) next.delete(id);
              else next.add(id);
              return next;
            });
          }}
          onFace={preview.setFace}
          onSelectPage={(page) => void selectPage(page)}
          onApply={() => void apply()}
          onCancel={() => {
            if (!busy) closeDialog();
          }}
        />
      ) : null}
    </>
  );
}
