import type { LayerUpgradePlan, PlannedWrite } from '../../engine/css/layerUpgrade.ts';
import type { CssLayersMarker } from '../cssLayers.ts';

export type { LayerUpgradeFile, LayerUpgradeFileKind, PlannedWrite } from '../../engine/css/layerUpgrade.ts';

export type LayerUpgradePlanRequest = { unticked: string[] };

export type LayerUpgradePreview = LayerUpgradePlan & { marker: CssLayersMarker | null };

export type LayerUpgradeApplyRequest = { writes: PlannedWrite[] };

export type LayerUpgradeReceipt = { writes: PlannedWrite[]; metaBefore: string | null };

export type LayerUpgradeChannels = {
  'layer-upgrade:plan':    { req: LayerUpgradePlanRequest;  res: LayerUpgradePreview };
  'layer-upgrade:apply':   { req: LayerUpgradeApplyRequest; res: LayerUpgradeReceipt };
  'layer-upgrade:restore': { req: LayerUpgradeReceipt;      res: { ok: true } };
  'layer-upgrade:decline': { req: undefined;                res: { ok: true } };
};
