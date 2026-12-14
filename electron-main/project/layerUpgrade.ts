import fs from 'node:fs';
import path from 'node:path';
import { planLayerUpgrade, type LayerSource, type PlannedWrite } from '../../engine/css/layerUpgrade.ts';
import { CSS_LAYERS_VERSION } from '../../shared/cssLayers.ts';
import type { LayerUpgradePreview, LayerUpgradeReceipt } from '../../shared/ipcContracts.ts';
import { DESIGN_SYSTEM_CSS } from '../design-system/designSystemMigrate.ts';
import {
  readCssLayersMarker,
  restoreProjectMetaText,
  writeCssLayersMarker,
} from '../documents/projectMeta.ts';
import { removeProjectFile, writeProjectFiles } from '../documents/projectText.ts';
import { handle } from '../ipcHandle.ts';
import {
  parseLayerUpgradeApply,
  parseLayerUpgradePlan,
  parseLayerUpgradeRestore,
  parseNoPayload,
} from './layerUpgradeRequests.ts';

type Step = { path: string; from: string | null; to: string | null };

const SKIP_DIRS = new Set(['node_modules', 'dist', '.astro', '.git']);
const WRAPPER_STEM = 'src/styles/third-party';

function toPosix(rel: string): string {
  return rel.split(path.sep).join('/');
}

function readText(file: string): string | null {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

function gatherSources(root: string): LayerSource[] {
  const out: LayerSource[] = [];
  const walk = (dir: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(full);
        continue;
      }
      const kind = /\.css$/i.test(entry.name) ? 'stylesheet' : /\.astro$/i.test(entry.name) ? 'astro' : null;
      const text = kind ? readText(full) : null;
      if (kind && text !== null) out.push({ path: toPosix(path.relative(root, full)), kind, text });
    }
  };
  walk(path.join(root, 'src'));
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

function freeWrapperPath(sources: readonly LayerSource[]): string {
  const taken = new Set(sources.map((s) => s.path));
  let candidate = `${WRAPPER_STEM}.css`;
  for (let n = 2; taken.has(candidate); n++) candidate = `${WRAPPER_STEM}-${n}.css`;
  return candidate;
}

function previewLayerUpgrade(root: string, unticked: readonly string[]): LayerUpgradePreview {
  const sources = gatherSources(root);
  const marker = readCssLayersMarker(root);
  const designSystem = toPosix(DESIGN_SYSTEM_CSS);
  const plan = planLayerUpgrade({
    sources,
    designSystemPath: sources.some((s) => s.path === designSystem) ? designSystem : null,
    wrapperPath: freeWrapperPath(sources),
    unticked: new Set(unticked),
    marker,
  });
  return { ...plan, marker };
}

function commit(root: string, steps: readonly Step[]): void {
  for (const step of steps) {
    if (readText(path.join(root, step.path)) !== step.from) {
      throw new Error(`${step.path} changed since the upgrade was planned. Nothing was written.`);
    }
  }
  const writes = new Map<string, string>();
  for (const step of steps) if (step.to !== null) writes.set(path.join(root, step.path), step.to);
  writeProjectFiles(root, writes);
  for (const step of steps) if (step.to === null) removeProjectFile(root, path.join(root, step.path));
}

function applyLayerUpgrade(root: string, writes: readonly PlannedWrite[]): LayerUpgradeReceipt {
  commit(root, writes.map((w) => ({ path: w.path, from: w.before, to: w.after })));
  return { writes: [...writes], metaBefore: writeCssLayersMarker(root, CSS_LAYERS_VERSION) };
}

function restoreLayerUpgrade(root: string, receipt: LayerUpgradeReceipt): void {
  commit(root, receipt.writes.map((w) => ({ path: w.path, from: w.after, to: w.before })));
  restoreProjectMetaText(root, receipt.metaBefore);
}

export function registerLayerUpgrade({ projectRoot }: { projectRoot: () => string | null }): void {
  const requireRoot = (): string => {
    const root = projectRoot();
    if (!root) throw new Error('No project is open.');
    return root;
  };
  handle('layer-upgrade:plan', parseLayerUpgradePlan, ({ unticked }) => previewLayerUpgrade(requireRoot(), unticked));
  handle('layer-upgrade:apply', parseLayerUpgradeApply, ({ writes }) => applyLayerUpgrade(requireRoot(), writes));
  handle('layer-upgrade:restore', parseLayerUpgradeRestore, (receipt) => {
    restoreLayerUpgrade(requireRoot(), receipt);
    return { ok: true as const };
  });
  handle('layer-upgrade:decline', parseNoPayload, () => {
    writeCssLayersMarker(requireRoot(), 'declined');
    return { ok: true as const };
  });
}
