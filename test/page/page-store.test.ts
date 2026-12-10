// @vitest-environment node
// Unit tests for src/page/usePageStore.ts — state, rescan, persistence,
// insertables, setters, reload-selection. Lifecycle: page-store-lifecycle.test.ts.
// No React/jsdom needed — uses Zustand's getState/setState API directly.

import { vi, describe, test, expect, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { Node } from '../../electron-renderer/page/pageModel';

vi.mock('../../electron-renderer/platform/ipc', async () =>
  (await import('../helpers/pageStoreIpcMock.ts')).pageStoreIpcMock());

import { usePageStore } from '../../electron-renderer/client/page/usePageStore';
import {
  mockScan,
  mockListClasses,
  mockPageWrite,
  mockPageWriteRaw,
  EMPTY_SCAN,
  resetPageStore,
} from '../helpers/pageStore.ts';
import { ipcOk, ipcErr } from '../helpers/ipcResult.ts';
import { page } from '../helpers/pageModel.ts';
import { parseDigest } from '../../shared/domain/paths.ts';

beforeEach(resetPageStore);

// ---------------------------------------------------------------------------
// Initial state
// ---------------------------------------------------------------------------

describe('usePageStore — initial state', () => {
  test('project is null', () => {
    expect(usePageStore.getState().project).toBeNull();
  });

  test('scan is empty', () => {
    const { scan } = usePageStore.getState();
    expect(scan.pages).toHaveLength(0);
    expect(scan.layouts).toHaveLength(0);
    expect(scan.components).toHaveLength(0);
  });

  test('dynamicIndex starts at 0', () => {
    expect(usePageStore.getState().dynamicIndex).toBe(0);
  });

  test('dynamicError starts null', () => {
    expect(usePageStore.getState().dynamicError).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// rescan
// ---------------------------------------------------------------------------

describe('usePageStore — rescan', () => {
  test('updates scan state on success', async () => {
    const mockScanResult = {
      pages: [{ name: 'index.astro', path: '/p/index.astro', route: '/' }],
      layouts: [],
      components: [],
    };
    mockScan.mockResolvedValue(ipcOk(mockScanResult));

    await usePageStore.getState().rescan('/some/project');

    expect(usePageStore.getState().scan.pages).toHaveLength(1);
    expect(usePageStore.getState().scan.pages[0].name).toBe('index.astro');
  });

  test('returns null when scan fails', async () => {
    mockScan.mockResolvedValue(ipcErr('Failed'));

    const result = await usePageStore.getState().rescan('/bad/project');

    expect(result).toBeNull();
    expect(usePageStore.getState().scan.pages).toHaveLength(0);
  });

  test('returns null when scan result is not valid', async () => {
    mockScan.mockResolvedValue({ ok: true, value: { pages: 'not-an-array' } });

    const result = await usePageStore.getState().rescan('/bad/project');

    expect(result).toBeNull();
  });

  test('calls onTrailingSlash when scan has trailingSlash', async () => {
    const onTrailingSlash = vi.fn();
    mockScan.mockResolvedValue(ipcOk({ pages: [], layouts: [], components: [], trailingSlash: 'always' }));

    await usePageStore.getState().rescan('/some/project', onTrailingSlash);

    expect(onTrailingSlash).toHaveBeenCalledWith('always');
  });

  test('updates projectClasses from listClasses', async () => {
    mockScan.mockResolvedValue(ipcOk(EMPTY_SCAN));
    mockListClasses.mockResolvedValue(ipcOk(['bg-red', 'text-sm']));

    await usePageStore.getState().rescan('/some/project');
    // listClasses is async fire-and-forget; wait for microtasks
    await Promise.resolve();
    await Promise.resolve();

    expect(usePageStore.getState().projectClasses).toEqual(['bg-red', 'text-sm']);
  });

  test('ignores non-string class values from listClasses', async () => {
    mockScan.mockResolvedValue(ipcOk(EMPTY_SCAN));
    mockListClasses.mockResolvedValue({ ok: true, value: ['bg-red', 42, null, 'text-sm'] });

    await usePageStore.getState().rescan('/some/project');
    await Promise.resolve();
    await Promise.resolve();

    expect(usePageStore.getState().projectClasses).toEqual(['bg-red', 'text-sm']);
  });
});

// ---------------------------------------------------------------------------
// persistPage / persistSource
// ---------------------------------------------------------------------------

describe('usePageStore — persistPage / persistSource', () => {
  const heldParsed = parseDigest('a'.repeat(64));
  const diskParsed = parseDigest('b'.repeat(64));
  if (!heldParsed.ok || !diskParsed.ok) throw new Error('digest');
  const held = heldParsed.value;
  const disk = diskParsed.value;

  test('persistPage calls ipc.page.write and resolves to the write result', async () => {
    mockPageWrite.mockResolvedValue(ipcOk({ ok: true, source: '<h1></h1>\n', digest: held }));
    const model = page();
    const written = await usePageStore.getState().persistPage('/p/index.astro', model, null);
    expect(mockPageWrite).toHaveBeenCalledWith({ pagePath: '/p/index.astro', intents: [{ kind: 'set-page', model }], baseDigest: null });
    expect(written).toEqual({ ok: true, source: '<h1></h1>\n', digest: held });
  });

  test('persistPage returns a conflict instead of throwing', async () => {
    mockPageWrite.mockResolvedValue(ipcOk({
      ok: false,
      code: 'conflict',
      message: 'The file changed since it was read.',
      diskDigest: disk,
      diskText: '<h1>disk</h1>\n',
      localText: '<h1></h1>\n',
    }));
    const written = await usePageStore.getState().persistPage('/p/index.astro', page(), held);
    expect(written).toEqual({
      ok: false,
      code: 'conflict',
      message: 'The file changed since it was read.',
      diskDigest: disk,
      diskText: '<h1>disk</h1>\n',
      localText: '<h1></h1>\n',
    });
  });

  test('persistPage returns a transport failure instead of throwing', async () => {
    mockPageWrite.mockResolvedValue(ipcErr('disk full'));
    const written = await usePageStore.getState().persistPage('/p/index.astro', page(), null);
    expect(written).toEqual({ ok: false, code: 'error', message: 'disk full' });
  });

  test('persistSource calls ipc.page.writeRaw', async () => {
    mockPageWriteRaw.mockResolvedValue(ipcOk({ ok: true, digest: held }));
    const written = await usePageStore.getState().persistSource('/p/index.astro', 'hello', null);
    expect(mockPageWriteRaw).toHaveBeenCalledWith({ pagePath: '/p/index.astro', source: 'hello', baseDigest: null });
    expect(written).toEqual({ ok: true, digest: held });
  });

  test('persistSource returns a transport failure instead of throwing', async () => {
    mockPageWriteRaw.mockResolvedValue(ipcErr('no space'));
    const written = await usePageStore.getState().persistSource('/p/index.astro', 'hello', null);
    expect(written).toEqual({ ok: false, code: 'error', message: 'no space' });
  });
});

// ---------------------------------------------------------------------------
// getInsertables
// ---------------------------------------------------------------------------

describe('usePageStore — getInsertables', () => {
  test('returns empty when scan is empty', () => {
    expect(usePageStore.getState().getInsertables()).toHaveLength(0);
  });

  test('merges components and layouts', () => {
    usePageStore.setState({
      scan: {
        pages: [],
        layouts: [{ name: 'BaseLayout', path: '/l/base.astro' }],
        components: [{ name: 'Card', path: '/c/card.astro' }],
      },
    });
    const insertables = usePageStore.getState().getInsertables();
    expect(insertables).toHaveLength(2);
    const names = insertables.map((i) => i.name);
    expect(names).toContain('Card');
    expect(names).toContain('BaseLayout');
  });
});

// ---------------------------------------------------------------------------
// plain setters
// ---------------------------------------------------------------------------

describe('usePageStore — plain setters', () => {
  test('setDynamicIndex with number', () => {
    usePageStore.getState().setDynamicIndex(3);
    expect(usePageStore.getState().dynamicIndex).toBe(3);
  });

  test('setDynamicIndex with updater fn', () => {
    usePageStore.setState({ dynamicIndex: 2 });
    usePageStore.getState().setDynamicIndex((i) => i + 1);
    expect(usePageStore.getState().dynamicIndex).toBe(3);
  });

  test('setCollectionSamples replaces samples', () => {
    usePageStore.getState().setCollectionSamples({ blog: { title: 'Hello' } });
    expect(usePageStore.getState().collectionSamples).toEqual({ blog: { title: 'Hello' } });
  });

  test('setInjectedRoutes updates routes', () => {
    usePageStore.getState().setInjectedRoutes([{ route: '/docs' }]);
    expect(usePageStore.getState().injectedRoutes).toHaveLength(1);
  });

  test('setDynamicError updates error', () => {
    usePageStore.getState().setDynamicError('getStaticPaths failed');
    expect(usePageStore.getState().dynamicError).toBe('getStaticPaths failed');
  });
});

// ---------------------------------------------------------------------------
// ADR-0009 — disk reload restore (#695)
// Page store consumes nextSelectedIdAfterReload and must not import selection.
// ---------------------------------------------------------------------------

const PAGE_STORE_SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../electron-renderer/client/page/usePageStore.ts');

function el(id: string, name: string, children: Node[] = []): Node {
  return { id, kind: 'element', name, children };
}

describe('usePageStore — ADR-0009', () => {
  test('does not import the selection store', () => {
    const source = fs.readFileSync(PAGE_STORE_SRC, 'utf8');
    expect(source).not.toMatch(/useSelectionStore/);
  });
});

describe('usePageStore — publishReloadSelection', () => {
  test('maps the same trail to the regenerated id', () => {
    const previous = [el('old-div', 'div', [el('old-h1', 'h1'), el('old-p', 'p')])];
    const next = [el('new-div', 'div', [el('new-h1', 'h1'), el('new-p', 'p')])];
    usePageStore.getState().publishReloadSelection(previous, next, 'old-p');
    expect(usePageStore.getState().reloadSelectedId).toBe('new-p');
    expect(usePageStore.getState().reloadSelectedSeq).toBeGreaterThan(0);
  });

  test('passes layout and frontmatter sentinels through', () => {
    usePageStore.getState().publishReloadSelection([], [], 'layout');
    expect(usePageStore.getState().reloadSelectedId).toBe('layout');
    usePageStore.getState().publishReloadSelection([], [], 'frontmatter');
    expect(usePageStore.getState().reloadSelectedId).toBe('frontmatter');
  });

  test('publishes null when the previous id has no trail', () => {
    const previous = [el('a', 'div')];
    const next = [el('b', 'div')];
    usePageStore.getState().publishReloadSelection(previous, next, 'ghost');
    expect(usePageStore.getState().reloadSelectedId).toBeNull();
  });
});

