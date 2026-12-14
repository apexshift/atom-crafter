import type {
  LayerUpgradeApplyRequest,
  LayerUpgradePlanRequest,
  LayerUpgradeReceipt,
  PlannedWrite,
} from '../../shared/ipcContracts.ts';
import { fields, list, nullable, text } from '../ipcParse.ts';

const WRITABLE = /^src\/(?:[^/]+\/)*[^/]+\.(?:css|astro)$/;

function writablePath(raw: unknown, what: string): string {
  const value = text(raw, what);
  if (!WRITABLE.test(value) || value.split('/').some((segment) => segment === '..' || segment === '.')) {
    throw new Error(`${what} must be a .css or .astro file under src`);
  }
  return value;
}

function plannedWrite(raw: unknown, what: string): PlannedWrite {
  const f = fields(raw, what);
  return {
    path: writablePath(f['path'], `${what}.path`),
    before: nullable(text)(f['before'], `${what}.before`),
    after: text(f['after'], `${what}.after`),
  };
}

const writes = list(plannedWrite);

export function parseLayerUpgradePlan(raw: unknown): LayerUpgradePlanRequest {
  return { unticked: list(text)(fields(raw)['unticked'], 'unticked') };
}

export function parseLayerUpgradeApply(raw: unknown): LayerUpgradeApplyRequest {
  return { writes: writes(fields(raw)['writes'], 'writes') };
}

export function parseLayerUpgradeRestore(raw: unknown): LayerUpgradeReceipt {
  const f = fields(raw);
  return { writes: writes(f['writes'], 'writes'), metaBefore: nullable(text)(f['metaBefore'], 'metaBefore') };
}

export function parseNoPayload(): undefined {
  return undefined;
}
