import type { UndoCommand } from '../../../engine/page/history.ts';
import type { LayerUpgradePreview, LayerUpgradeReceipt, PlannedWrite } from '../../../shared/ipcContracts.ts';
import type { LayerPreviewMode, LayerPreviewPlan, LayerPreviewReport } from '../../../shared/layerPreview.ts';
import { ipc } from '../../platform/ipc.ts';

export const LAYER_UPGRADE_LABEL = 'Upgrade styles to cascade layers';

export type LayerUpgradeDeps = {
  showToast: (msg: string, kind?: string) => void;
  flushSave: () => Promise<void>;
  afterWrite: () => Promise<void>;
  pushCommand: (cmd: UndoCommand) => void;
};

export type LayerPreviewDeps = {
  showPreview: (plan: LayerPreviewPlan, mode: LayerPreviewMode) => void;
  clearPreview: () => void;
  onPreviewReport: (listener: (report: LayerPreviewReport) => void) => () => void;
  pages: readonly { path: string; name: string }[];
  pagePath: string | null;
  selectPage: (path: string) => void;
};

type Outcome<T> = { ok: true; value: T } | { ok: false; error: { message: string } };

function unwrap<T>(result: Outcome<T>): T {
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

export async function planUpgrade(unticked: readonly string[]): Promise<LayerUpgradePreview> {
  return unwrap(await ipc.layerUpgrade.plan({ unticked: [...unticked] }));
}

export async function declineUpgrade(): Promise<void> {
  unwrap(await ipc.layerUpgrade.decline());
}

async function apply(writes: PlannedWrite[]): Promise<LayerUpgradeReceipt> {
  return unwrap(await ipc.layerUpgrade.apply({ writes }));
}

export async function applyUpgrade(deps: LayerUpgradeDeps, writes: PlannedWrite[]): Promise<void> {
  await deps.flushSave();
  let receipt = await apply(writes);
  await deps.afterWrite();
  deps.pushCommand({
    label: LAYER_UPGRADE_LABEL,
    undo: async () => {
      unwrap(await ipc.layerUpgrade.restore(receipt));
      await deps.afterWrite();
    },
    redo: async () => {
      receipt = await apply(receipt.writes);
      await deps.afterWrite();
    },
  });
}
