import { useState } from 'react';
import { useExternalSync, useLoad } from '../../framework/index.ts';
import { useWorkspaceStore } from '../../client/workspace/useWorkspaceStore.ts';
import { ipc } from '../../platform/ipc.ts';
import { CSS_LAYERS_VERSION, type CssLayersMarker } from '../../../shared/cascadeLayers.ts';
import type { LayerUpgradeInventory } from '../../../shared/layerUpgrade.ts';
import type { UndoCommand } from '../../../engine/page/history.ts';
import { cleanError } from '../../app/cleanError.ts';
import { ipcLayerUpgradeIo, runLayerDecline, runLayerUpgrade } from './applyLayerUpgrade.ts';
import { LayerUpgradeBanner } from './LayerUpgradeBanner.tsx';
import { LayerUpgradeDialog } from './LayerUpgradeDialog.tsx';
import { ProjectSettingsDialog } from './ProjectSettingsDialog.tsx';
import './layer-upgrade.css';

export type LayerUpgradeHostProps = {
  projectPath: string;
  pushCommand: (cmd: UndoCommand) => void;
  showToast: (msg: string, kind?: string) => void;
};

const workspace = () => useWorkspaceStore.getState();

function ticksOf(inventory: LayerUpgradeInventory): Set<string> {
  return new Set(inventory.items.map((item) => item.id));
}

export function LayerUpgradeHost({ projectPath, pushCommand, showToast }: LayerUpgradeHostProps) {
  const cssLayers = useWorkspaceStore((s) => s.cssLayers);
  const cssLayersLoaded = useWorkspaceStore((s) => s.cssLayersLoaded);
  const bannerDismissed = useWorkspaceStore((s) => s.layerBannerDismissed);
  const upgradeOpen = useWorkspaceStore((s) => s.layerUpgradeOpen);
  const settingsOpen = useWorkspaceStore((s) => s.projectSettingsOpen);
  const [inventory, setInventory] = useState<LayerUpgradeInventory | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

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

  const apply = async () => {
    if (!inventory) return;
    setBusy(true);
    try {
      await runLayerUpgrade(ipcLayerUpgradeIo(), inventory, ticked, pushCommand);
      workspace().setCssLayers(CSS_LAYERS_VERSION);
      workspace().setLayerUpgradeOpen(false);
      setInventory(null);
    } catch (err) {
      showToast(cleanError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const decline = async () => {
    setBusy(true);
    try {
      const next = await runLayerDecline(ipcLayerUpgradeIo(), cssLayers, pushCommand);
      workspace().setCssLayers(next);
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
          onToggle={(id) => {
            setTicked((current) => {
              const next = new Set(current);
              if (next.has(id)) next.delete(id);
              else next.add(id);
              return next;
            });
          }}
          onApply={() => void apply()}
          onCancel={() => {
            if (!busy) {
              workspace().setLayerUpgradeOpen(false);
              setInventory(null);
            }
          }}
        />
      ) : null}
    </>
  );
}
