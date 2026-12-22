// @vitest-environment node
import { describe, expect, test } from 'vitest';
import {
  runLayerDecline,
  runLayerUpgrade,
  type LayerUpgradeIo,
} from '../../electron-renderer/features/layer-upgrade/applyLayerUpgrade.ts';
import { layerUpgradeItemLabel } from '../../electron-renderer/features/layer-upgrade/itemLabel.ts';
import {
  planLayerUpgrade,
  stylesheetItemId,
  type LayerUpgradeItem,
} from '../../engine/css/planLayerUpgrade.ts';
import { CSS_LAYERS_DECLINED, CSS_LAYERS_VERSION } from '../../shared/cascadeLayers.ts';
import type { UndoCommand } from '../../engine/page/history.ts';

function memoryIo(files: Map<string, string>, marker: { value: typeof CSS_LAYERS_VERSION | typeof CSS_LAYERS_DECLINED | null }): LayerUpgradeIo {
  return {
    writeText: async (rel, text) => {
      files.set(rel, text);
    },
    remove: async (rel) => {
      files.delete(rel);
    },
    writeCssLayers: async (cssLayers) => {
      marker.value = cssLayers;
    },
  };
}

describe('runLayerUpgrade', () => {
  test('writes chosen files and cssLayers as one undo step', async () => {
    const rel = 'src/styles/site.css';
    const before = '.hero { color: red; }\n';
    const files = new Map([[rel, before]]);
    const marker: { value: typeof CSS_LAYERS_VERSION | typeof CSS_LAYERS_DECLINED | null } = { value: null };
    const items: LayerUpgradeItem[] = [
      { id: stylesheetItemId(rel), kind: 'stylesheet', rel, css: before, layer: 'shared' },
    ];
    const inventory = { cssLayers: null, files: [{ rel, text: before }], items };
    const commands: UndoCommand[] = [];
    const plan = await runLayerUpgrade(memoryIo(files, marker), inventory, new Set([items[0]!.id]), (cmd) => {
      commands.push(cmd);
    });
    expect(plan.rewrites).toHaveLength(1);
    expect(files.get(rel)).toContain('@layer ac.shared');
    expect(marker.value).toBe(1);
    expect(commands).toHaveLength(1);
    expect(commands[0]!.label).toBe('Upgrade to cascade layers');
    await commands[0]!.undo();
    expect(files.get(rel)).toBe(before);
    expect(marker.value).toBeNull();
    await commands[0]!.redo();
    expect(files.get(rel)).toContain('@layer ac.shared');
    expect(marker.value).toBe(1);
  });

  test('an already-layered project writes nothing', async () => {
    const rel = 'src/styles/site.css';
    const before = '.hero { color: red; }\n';
    const files = new Map([[rel, before]]);
    const marker: { value: typeof CSS_LAYERS_VERSION | typeof CSS_LAYERS_DECLINED | null } = { value: CSS_LAYERS_VERSION };
    const items: LayerUpgradeItem[] = [
      { id: stylesheetItemId(rel), kind: 'stylesheet', rel, css: before, layer: 'shared' },
    ];
    const commands: UndoCommand[] = [];
    const plan = await runLayerUpgrade(
      memoryIo(files, marker),
      { cssLayers: CSS_LAYERS_VERSION, files: [{ rel, text: before }], items },
      new Set([items[0]!.id]),
      (cmd) => commands.push(cmd),
    );
    expect(plan.rewrites).toEqual([]);
    expect(files.get(rel)).toBe(before);
    expect(marker.value).toBe(1);
    expect(commands).toEqual([]);
  });
});

describe('runLayerDecline', () => {
  test('stores declined as an undo step', async () => {
    const files = new Map<string, string>();
    const marker: { value: typeof CSS_LAYERS_VERSION | typeof CSS_LAYERS_DECLINED | null } = { value: null };
    const commands: UndoCommand[] = [];
    const next = await runLayerDecline(memoryIo(files, marker), null, (cmd) => commands.push(cmd));
    expect(next).toBe(CSS_LAYERS_DECLINED);
    expect(marker.value).toBe(CSS_LAYERS_DECLINED);
    expect(commands).toHaveLength(1);
    await commands[0]!.undo();
    expect(marker.value).toBeNull();
  });
});

describe('layerUpgradeItemLabel', () => {
  test('names each kind', () => {
    expect(
      layerUpgradeItemLabel({
        id: 'css:src/styles/site.css',
        kind: 'stylesheet',
        rel: 'src/styles/site.css',
        css: '',
        layer: 'shared',
      }),
    ).toBe('src/styles/site.css');
    expect(
      layerUpgradeItemLabel({
        id: 'style:src/pages/index.astro#0',
        kind: 'style-block',
        rel: 'src/pages/index.astro',
        index: 0,
        scoped: true,
        css: '',
      }),
    ).toBe('src/pages/index.astro scoped style 1');
    expect(
      layerUpgradeItemLabel({
        id: 'pkg:src/pages/index.astro:@fontsource/inter/index.css',
        kind: 'third-party',
        spec: '@fontsource/inter/index.css',
        rel: 'src/pages/index.astro',
        form: 'js-import',
      }),
    ).toBe('@fontsource/inter/index.css in src/pages/index.astro');
  });
});

describe('planLayerUpgrade ticks', () => {
  test('the planned rewrite set is the command output', () => {
    const rel = 'src/styles/site.css';
    const text = '.hero { color: red; }\n';
    const items: LayerUpgradeItem[] = [
      { id: stylesheetItemId(rel), kind: 'stylesheet', rel, css: text, layer: 'shared' },
    ];
    const plan = planLayerUpgrade({
      cssLayers: null,
      files: [{ rel, text }],
      items,
      ticked: new Set([items[0]!.id]),
    });
    expect(plan.cssLayers).toBe(1);
    expect(plan.rewrites.map((row) => row.rel)).toEqual([rel]);
  });
});
