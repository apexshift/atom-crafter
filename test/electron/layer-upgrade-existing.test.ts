// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { readCssLayers, writeCssLayers } from '../../electron-main/design-system/designSystemProject.ts';
import { scanLayerUpgrade } from '../../electron-main/project/layerUpgradeScan.ts';
import { CSS_LAYERS_DECLINED, CSS_LAYERS_VERSION, cssLayersOf } from '../../shared/cascadeLayers.ts';

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function project(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atom-layer-upgrade-'));
  roots.push(dir);
  for (const [rel, text] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text);
  }
  return dir;
}

function readMeta(dir: string): unknown {
  return JSON.parse(fs.readFileSync(path.join(dir, '.atomcrafter', 'project.json'), 'utf8'));
}

describe('scanLayerUpgrade', () => {
  test('lists stylesheets, style blocks, and third-party CSS', () => {
    const dir = project({
      'src/styles/site.css': "@import 'open-props/style';\n.hero { color: red; }\n",
      'src/styles/elements.css': '.ace-8oo2erj1 { color: blue; }\n',
      'src/pages/index.astro': [
        '---',
        "import '@fontsource/inter/index.css';",
        '---',
        '<style>.card { color: green; }</style>',
        '<style is:global>.page { margin: 0; }</style>',
        '<h1>Hi</h1>',
        '',
      ].join('\n'),
    });
    const inventory = scanLayerUpgrade(dir);
    expect(inventory.cssLayers).toBeNull();
    expect(inventory.items.filter((item) => item.kind === 'stylesheet').map((item) => item.kind === 'stylesheet' && item.rel)).toEqual([
      'src/styles/site.css',
    ]);
    expect(inventory.items.filter((item) => item.kind === 'style-block')).toHaveLength(2);
    expect(inventory.items.filter((item) => item.kind === 'third-party').map((item) => item.kind === 'third-party' && item.spec).sort()).toEqual([
      '@fontsource/inter/index.css',
      'open-props/style',
    ]);
  });
});

describe('writeCssLayers', () => {
  test('writes 1, declined, and omits the key on null', () => {
    const dir = project({});
    expect(readCssLayers(dir)).toBeNull();
    expect(writeCssLayers(dir, CSS_LAYERS_VERSION)).toBeNull();
    expect(readCssLayers(dir)).toBe(1);
    expect(readMeta(dir)).toMatchObject({ cssLayers: 1, starter: 'existing' });
    expect(writeCssLayers(dir, CSS_LAYERS_DECLINED)).toBe(1);
    expect(readCssLayers(dir)).toBe(CSS_LAYERS_DECLINED);
    expect(writeCssLayers(dir, null)).toBe(CSS_LAYERS_DECLINED);
    expect(readCssLayers(dir)).toBeNull();
    expect(readMeta(dir)).toMatchObject({ starter: 'existing' });
    expect(cssLayersOf(readMeta(dir))).toBeNull();
    const meta = readMeta(dir);
    expect(typeof meta === 'object' && meta !== null && !Array.isArray(meta) && !('cssLayers' in meta)).toBe(true);
  });
});
