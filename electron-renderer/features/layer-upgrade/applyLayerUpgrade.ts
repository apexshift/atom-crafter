import { CSS_LAYERS_VERSION, type CssLayersMarker } from '../../../shared/cascadeLayers.ts';
import type { LayerUpgradeInventory } from '../../../shared/layerUpgrade.ts';
import {
  planLayerDecline,
  planLayerUpgrade,
  type LayerUpgradePlan,
  type LayerUpgradeRewrite,
} from '../../../engine/css/planLayerUpgrade.ts';
import type { UndoCommand } from '../../../engine/page/history.ts';
import { ipc } from '../../platform/ipc.ts';

export type LayerUpgradeIo = {
  writeText: (rel: string, text: string) => Promise<void>;
  remove: (rel: string) => Promise<void>;
  writeCssLayers: (cssLayers: CssLayersMarker | null) => Promise<void>;
};

export type LayerUpgradeSync = {
  beforeWrite: () => void;
  afterWrite: (rels: readonly string[]) => Promise<void>;
  setCssLayers: (cssLayers: CssLayersMarker | null) => void;
};

async function applyRewrites(io: LayerUpgradeIo, rewrites: readonly LayerUpgradeRewrite[]): Promise<void> {
  for (const rewrite of rewrites) {
    await io.writeText(rewrite.rel, rewrite.after);
  }
}

async function revertRewrites(io: LayerUpgradeIo, rewrites: readonly LayerUpgradeRewrite[]): Promise<void> {
  for (const rewrite of [...rewrites].reverse()) {
    if (rewrite.before == null) await io.remove(rewrite.rel);
    else await io.writeText(rewrite.rel, rewrite.before);
  }
}

async function runMarkerStep(
  io: LayerUpgradeIo,
  sync: LayerUpgradeSync,
  rewrites: readonly LayerUpgradeRewrite[],
  marker: CssLayersMarker | null,
  mode: 'apply' | 'revert',
): Promise<void> {
  sync.beforeWrite();
  if (mode === 'apply') await applyRewrites(io, rewrites);
  else await revertRewrites(io, rewrites);
  await io.writeCssLayers(marker);
  sync.setCssLayers(marker);
  await sync.afterWrite(rewrites.map((row) => row.rel));
}

export async function runLayerUpgrade(
  io: LayerUpgradeIo,
  inventory: LayerUpgradeInventory,
  ticked: ReadonlySet<string>,
  pushCommand: (cmd: UndoCommand) => void,
  sync: LayerUpgradeSync,
): Promise<LayerUpgradePlan> {
  const previous = inventory.cssLayers;
  const plan = planLayerUpgrade({
    cssLayers: inventory.cssLayers,
    files: inventory.files,
    items: inventory.items,
    ticked,
  });
  if (plan.rewrites.length === 0 && previous === CSS_LAYERS_VERSION) return plan;
  await runMarkerStep(io, sync, plan.rewrites, plan.cssLayers, 'apply');
  pushCommand({
    label: 'Upgrade to cascade layers',
    undo: () => runMarkerStep(io, sync, plan.rewrites, previous, 'revert'),
    redo: () => runMarkerStep(io, sync, plan.rewrites, plan.cssLayers, 'apply'),
  });
  return plan;
}

export async function runLayerDecline(
  io: LayerUpgradeIo,
  cssLayers: CssLayersMarker | null,
  pushCommand: (cmd: UndoCommand) => void,
  sync: LayerUpgradeSync,
): Promise<CssLayersMarker> {
  const next = planLayerDecline(cssLayers);
  if (next === cssLayers) return next;
  await runMarkerStep(io, sync, [], next, 'apply');
  pushCommand({
    label: 'Decline cascade layers',
    undo: () => runMarkerStep(io, sync, [], cssLayers, 'revert'),
    redo: () => runMarkerStep(io, sync, [], next, 'apply'),
  });
  return next;
}

export function ipcLayerUpgradeIo(): LayerUpgradeIo {
  return {
    writeText: async (rel, text) => {
      const result = await ipc.src.writeText({ rel, text });
      if (!result.ok) throw new Error(result.error.message);
    },
    remove: async (rel) => {
      const result = await ipc.src.remove({ rel });
      if (!result.ok) throw new Error(result.error.message);
    },
    writeCssLayers: async (cssLayers) => {
      const result = await ipc.project.writeCssLayers({ cssLayers });
      if (!result.ok) throw new Error(result.error.message);
    },
  };
}
