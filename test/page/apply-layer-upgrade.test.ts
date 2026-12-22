// @vitest-environment node
import { describe, expect, test } from 'vitest';
import {
  runLayerDecline,
  runLayerUpgrade,
  type LayerUpgradeIo,
  type LayerUpgradeSync,
} from '../../electron-renderer/features/layer-upgrade/applyLayerUpgrade.ts';
import { layerUpgradeItemLabel } from '../../electron-renderer/features/layer-upgrade/itemLabel.ts';
import { reloadOpenLayerUpgradeFiles } from '../../electron-renderer/features/layer-upgrade/reloadOpenFiles.ts';
import {
  planLayerUpgrade,
  stylesheetItemId,
  styleBlockItemId,
  type LayerUpgradeItem,
} from '../../engine/css/planLayerUpgrade.ts';
import { CSS_LAYERS_DECLINED, CSS_LAYERS_VERSION, type CssLayersMarker } from '../../shared/cascadeLayers.ts';
import type { UndoCommand } from '../../engine/page/history.ts';
import type { EditorPageState } from '../../engine/page/pageModel.ts';

function memoryIo(files: Map<string, string>, marker: { value: CssLayersMarker | null }): LayerUpgradeIo {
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

function trackingSync(store: { cssLayers: CssLayersMarker | null; cancelled: number }): LayerUpgradeSync {
  return {
    beforeWrite: () => {
      store.cancelled += 1;
    },
    afterWrite: async () => {},
    setCssLayers: (cssLayers) => {
      store.cssLayers = cssLayers;
    },
  };
}

describe('runLayerUpgrade', () => {
  test('writes chosen files and cssLayers as one undo step', async () => {
    const rel = 'src/styles/site.css';
    const before = '.hero { color: red; }\n';
    const files = new Map([[rel, before]]);
    const marker: { value: CssLayersMarker | null } = { value: null };
    const store: { cssLayers: CssLayersMarker | null; cancelled: number } = { cssLayers: null, cancelled: 0 };
    const items: LayerUpgradeItem[] = [
      { id: stylesheetItemId(rel), kind: 'stylesheet', rel, css: before, layer: 'shared' },
    ];
    const inventory = { cssLayers: null, files: [{ rel, text: before }], items };
    const commands: UndoCommand[] = [];
    const plan = await runLayerUpgrade(
      memoryIo(files, marker),
      inventory,
      new Set([items[0]!.id]),
      (cmd) => {
        commands.push(cmd);
      },
      trackingSync(store),
    );
    expect(plan.rewrites).toHaveLength(1);
    expect(files.get(rel)).toContain('@layer ac.shared');
    expect(marker.value).toBe(1);
    expect(store.cssLayers).toBe(1);
    expect(store.cancelled).toBe(1);
    expect(commands).toHaveLength(1);
    expect(commands[0]!.label).toBe('Upgrade to cascade layers');
    await commands[0]!.undo();
    expect(files.get(rel)).toBe(before);
    expect(marker.value).toBeNull();
    expect(store.cssLayers).toBeNull();
    await commands[0]!.redo();
    expect(files.get(rel)).toContain('@layer ac.shared');
    expect(marker.value).toBe(1);
    expect(store.cssLayers).toBe(1);
  });

  test('apply then undo restores unset cssLayers for banner and settings', async () => {
    const rel = 'src/styles/site.css';
    const before = '.hero { color: red; }\n';
    const files = new Map([[rel, before]]);
    const marker: { value: CssLayersMarker | null } = { value: null };
    const store: { cssLayers: CssLayersMarker | null; cancelled: number } = { cssLayers: null, cancelled: 0 };
    const items: LayerUpgradeItem[] = [
      { id: stylesheetItemId(rel), kind: 'stylesheet', rel, css: before, layer: 'shared' },
    ];
    const commands: UndoCommand[] = [];
    await runLayerUpgrade(
      memoryIo(files, marker),
      { cssLayers: null, files: [{ rel, text: before }], items },
      new Set([items[0]!.id]),
      (cmd) => commands.push(cmd),
      trackingSync(store),
    );
    expect(store.cssLayers).toBe(CSS_LAYERS_VERSION);
    await commands[0]!.undo();
    expect(store.cssLayers).toBeNull();
    expect(marker.value).toBeNull();
  });

  test('an already-layered project writes nothing', async () => {
    const rel = 'src/styles/site.css';
    const before = '.hero { color: red; }\n';
    const files = new Map([[rel, before]]);
    const marker: { value: CssLayersMarker | null } = { value: CSS_LAYERS_VERSION };
    const store: { cssLayers: CssLayersMarker | null; cancelled: number } = {
      cssLayers: CSS_LAYERS_VERSION,
      cancelled: 0,
    };
    const items: LayerUpgradeItem[] = [
      { id: stylesheetItemId(rel), kind: 'stylesheet', rel, css: before, layer: 'shared' },
    ];
    const commands: UndoCommand[] = [];
    const plan = await runLayerUpgrade(
      memoryIo(files, marker),
      { cssLayers: CSS_LAYERS_VERSION, files: [{ rel, text: before }], items },
      new Set([items[0]!.id]),
      (cmd) => commands.push(cmd),
      trackingSync(store),
    );
    expect(plan.rewrites).toEqual([]);
    expect(files.get(rel)).toBe(before);
    expect(marker.value).toBe(1);
    expect(store.cancelled).toBe(0);
    expect(commands).toEqual([]);
  });

  test('apply then undo reloads an open page that holds a style block', async () => {
    const rel = 'src/pages/index.astro';
    const path = `/proj/${rel}`;
    const before = ['---', '---', '<style>.card { color: blue; }</style>', '<h1>Hi</h1>', ''].join('\n');
    const files = new Map([[rel, before]]);
    const marker: { value: CssLayersMarker | null } = { value: null };
    let pageState: NonNullable<EditorPageState> = { editable: true, path, source: before, dirty: true };
    const patched: string[] = [];
    const store: { cssLayers: CssLayersMarker | null; cancelled: number } = { cssLayers: null, cancelled: 0 };
    const items: LayerUpgradeItem[] = [
      { id: styleBlockItemId(rel, 0), kind: 'style-block', rel, index: 0, scoped: true, css: '.card { color: blue; }' },
    ];
    const commands: UndoCommand[] = [];
    const sync: LayerUpgradeSync = {
      beforeWrite: () => {
        store.cancelled += 1;
      },
      afterWrite: async (rels) => {
        await reloadOpenLayerUpgradeFiles(
          {
            getPagePath: () => pageState.path ?? null,
            readPage: async () => ({
              editable: true,
              path,
              source: files.get(rel) ?? '',
              dirty: false,
            }),
            setPageState: (state) => {
              pageState = state;
            },
            patchCanvas: () => {
              patched.push('patch');
            },
            getCodeWinRel: () => null,
            readSrcText: async () => null,
            setFileText: () => {},
          },
          rels,
        );
      },
      setCssLayers: (cssLayers) => {
        store.cssLayers = cssLayers;
      },
    };
    await runLayerUpgrade(
      memoryIo(files, marker),
      { cssLayers: null, files: [{ rel, text: before }], items },
      new Set([items[0]!.id]),
      (cmd) => commands.push(cmd),
      sync,
    );
    expect(store.cancelled).toBeGreaterThan(0);
    expect(pageState.source).toContain('@layer ac.shared');
    expect(pageState.dirty).toBe(false);
    expect(patched).toEqual(['patch']);
    expect(store.cssLayers).toBe(1);
    await commands[0]!.undo();
    expect(pageState.source).toBe(before);
    expect(store.cssLayers).toBeNull();
    await commands[0]!.redo();
    expect(pageState.source).toContain('@layer ac.shared');
    expect(store.cssLayers).toBe(1);
  });
});

describe('runLayerDecline', () => {
  test('stores declined as an undo step', async () => {
    const files = new Map<string, string>();
    const marker: { value: CssLayersMarker | null } = { value: null };
    const store: { cssLayers: CssLayersMarker | null; cancelled: number } = { cssLayers: null, cancelled: 0 };
    const commands: UndoCommand[] = [];
    const next = await runLayerDecline(memoryIo(files, marker), null, (cmd) => commands.push(cmd), trackingSync(store));
    expect(next).toBe(CSS_LAYERS_DECLINED);
    expect(marker.value).toBe(CSS_LAYERS_DECLINED);
    expect(store.cssLayers).toBe(CSS_LAYERS_DECLINED);
    expect(commands).toHaveLength(1);
    await commands[0]!.undo();
    expect(marker.value).toBeNull();
    expect(store.cssLayers).toBeNull();
    await commands[0]!.redo();
    expect(store.cssLayers).toBe(CSS_LAYERS_DECLINED);
  });
});

describe('reloadOpenLayerUpgradeFiles', () => {
  test('reloads the open code window when its file was rewritten', async () => {
    const rel = 'src/styles/site.css';
    let fileText = '.hero { color: red; }\n';
    await reloadOpenLayerUpgradeFiles(
      {
        getPagePath: () => null,
        readPage: async () => null,
        setPageState: () => {
          throw new Error('page should stay closed');
        },
        patchCanvas: () => {
          throw new Error('page should stay closed');
        },
        getCodeWinRel: () => rel,
        readSrcText: async () => '@layer ac.shared { .hero { color: red; } }\n',
        setFileText: (text) => {
          fileText = text;
        },
      },
      [rel],
    );
    expect(fileText).toContain('@layer ac.shared');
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
