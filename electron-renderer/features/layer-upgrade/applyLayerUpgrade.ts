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

export async function runLayerUpgrade(
  io: LayerUpgradeIo,
  inventory: LayerUpgradeInventory,
  ticked: ReadonlySet<string>,
  pushCommand: (cmd: UndoCommand) => void,
): Promise<LayerUpgradePlan> {
  const previous = inventory.cssLayers;
  const plan = planLayerUpgrade({
    cssLayers: inventory.cssLayers,
    files: inventory.files,
    items: inventory.items,
    ticked,
  });
  if (plan.rewrites.length === 0 && previous === CSS_LAYERS_VERSION) return plan;
  await applyRewrites(io, plan.rewrites);
  await io.writeCssLayers(plan.cssLayers);
  pushCommand({
    label: 'Upgrade to cascade layers',
    undo: async () => {
      await revertRewrites(io, plan.rewrites);
      await io.writeCssLayers(previous);
    },
    redo: async () => {
      await applyRewrites(io, plan.rewrites);
      await io.writeCssLayers(plan.cssLayers);
    },
  });
  return plan;
}

export async function runLayerDecline(
  io: LayerUpgradeIo,
  cssLayers: CssLayersMarker | null,
  pushCommand: (cmd: UndoCommand) => void,
): Promise<CssLayersMarker> {
  const next = planLayerDecline(cssLayers);
  if (next === cssLayers) return next;
  await io.writeCssLayers(next);
  pushCommand({
    label: 'Decline cascade layers',
    undo: async () => {
      await io.writeCssLayers(cssLayers);
    },
    redo: async () => {
      await io.writeCssLayers(next);
    },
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
