// @vitest-environment node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { LayerUpgradePreview, LayerUpgradeReceipt } from '../../shared/ipcContracts.ts';

type IpcHandler = (event: unknown, raw: unknown) => Promise<unknown>;
const ipcHandlers = vi.hoisted(() => new Map<string, IpcHandler>());

vi.mock('electron', () => ({
  ipcMain: {
    handle(channel: string, fn: IpcHandler) {
      ipcHandlers.set(channel, fn);
    },
  },
}));

const { registerLayerUpgrade } = await import('../../electron-main/project/layerUpgrade.ts');

const META = '.atomcrafter/project.json';
const temps: string[] = [];

function makeProject(files: Record<string, string>): string {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ac-layer-upgrade-')));
  temps.push(root);
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  }
  return root;
}

function snapshot(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else out[path.relative(root, full).split(path.sep).join('/')] = fs.readFileSync(full, 'utf8');
    }
  };
  walk(root);
  return out;
}

function call(root: string, channel: string, payload?: unknown): Promise<unknown> {
  ipcHandlers.clear();
  registerLayerUpgrade({ projectRoot: () => root });
  const fn = ipcHandlers.get(channel);
  if (!fn) throw new Error(`${channel} was not registered`);
  return fn(null, payload);
}

function isPreview(value: unknown): value is LayerUpgradePreview {
  return typeof value === 'object' && value !== null && 'files' in value && 'writes' in value && 'marker' in value;
}

function isReceipt(value: unknown): value is LayerUpgradeReceipt {
  return typeof value === 'object' && value !== null && 'writes' in value && 'metaBefore' in value;
}

async function plan(root: string, unticked: string[] = []): Promise<LayerUpgradePreview> {
  const value = await call(root, 'layer-upgrade:plan', { unticked });
  if (!isPreview(value)) throw new Error('layer-upgrade:plan did not answer a preview');
  return value;
}

async function apply(root: string, writes: LayerUpgradePreview['writes']): Promise<LayerUpgradeReceipt> {
  const value = await call(root, 'layer-upgrade:apply', { writes });
  if (!isReceipt(value)) throw new Error('layer-upgrade:apply did not answer a receipt');
  return value;
}

const readMeta = (root: string): unknown => JSON.parse(fs.readFileSync(path.join(root, META), 'utf8'));

const FILES = {
  'package.json': '{ "name": "old-site" }\n',
  'src/styles/global.css': "@import 'normalize.css/normalize.css';\nbody {\n  margin: 0;\n}\n",
  'src/layouts/Base.astro': '---\n---\n<html><body><slot /></body></html>\n<style>\n  body { color: #111; }\n</style>\n',
  'src/components/Card.astro': '<div class="card" />\n<style is:global>\n  .card { padding: 1rem; }\n</style>\n',
};

const EXISTING_META = '{\n  "version": 1,\n  "starter": "empty-astro",\n  "designSystem": true\n}\n';

afterEach(() => {
  for (const dir of temps.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('declining the upgrade', () => {
  test('writes the declined marker into project meta, keeping its other keys', async () => {
    const root = makeProject({ ...FILES, [META]: EXISTING_META });
    await call(root, 'layer-upgrade:decline');
    expect(readMeta(root)).toEqual({ version: 1, starter: 'empty-astro', designSystem: true, cssLayers: 'declined' });
  });

  test('creates project meta with the declined marker when the project has none', async () => {
    const root = makeProject(FILES);
    await call(root, 'layer-upgrade:decline');
    expect(readMeta(root)).toMatchObject({ designSystem: false, cssLayers: 'declined' });
  });

  test('the plan reports the declined marker and still offers the upgrade', async () => {
    const root = makeProject({ ...FILES, [META]: EXISTING_META });
    await call(root, 'layer-upgrade:decline');
    const preview = await plan(root);
    expect(preview.marker).toBe('declined');
    expect(preview.writes.length).toBeGreaterThan(0);
  });
});

describe('applying the upgrade', () => {
  test.each([
    ['without project meta', FILES],
    ['with project meta', { ...FILES, [META]: EXISTING_META }],
  ])('%s, apply then restore returns every file and the marker to its previous bytes', async (_name, files) => {
    const root = makeProject(files);
    const before = snapshot(root);
    const preview = await plan(root);
    expect(preview.marker).toBeNull();

    const receipt = await apply(root, preview.writes);
    const applied = snapshot(root);
    expect(applied['src/styles/global.css']).toContain('@layer ac.shared {');
    expect(applied['src/styles/third-party.css']).toContain("@import 'normalize.css/normalize.css' layer(ac.framework);");
    expect(readMeta(root)).toMatchObject({ cssLayers: 1 });

    await call(root, 'layer-upgrade:restore', receipt);
    expect(snapshot(root)).toEqual(before);

    await apply(root, receipt.writes);
    expect(snapshot(root)).toEqual(applied);
  });

  test('an unticked file is left untouched', async () => {
    const root = makeProject(FILES);
    const preview = await plan(root, ['src/components/Card.astro']);
    expect(preview.files).toContainEqual({ path: 'src/components/Card.astro', kind: 'astro', ticked: false });
    await apply(root, preview.writes);
    expect(fs.readFileSync(path.join(root, 'src/components/Card.astro'), 'utf8')).toBe(FILES['src/components/Card.astro']);
  });

  test('after applying, the plan offers nothing', async () => {
    const root = makeProject(FILES);
    const preview = await plan(root);
    await apply(root, preview.writes);
    const again = await plan(root);
    expect(again).toEqual({ files: [], writes: [], marker: 1 });
  });

  test('a file edited after the plan refuses the apply and writes nothing', async () => {
    const root = makeProject(FILES);
    const preview = await plan(root);
    fs.writeFileSync(path.join(root, 'src/layouts/Base.astro'), '<p>edited</p>\n');
    const before = snapshot(root);
    await expect(call(root, 'layer-upgrade:apply', { writes: preview.writes })).rejects.toThrow(/src\/layouts\/Base\.astro/);
    expect(snapshot(root)).toEqual(before);
  });

  test('a write outside src stylesheets and Astro files is refused', async () => {
    const root = makeProject(FILES);
    await expect(
      call(root, 'layer-upgrade:apply', { writes: [{ path: 'package.json', before: FILES['package.json'], after: '{}' }] }),
    ).rejects.toThrow();
    expect(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).toBe(FILES['package.json']);
  });
});
