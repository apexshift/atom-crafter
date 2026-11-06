// @vitest-environment node
// Unit tests for src/page/usePageStore.ts
// No React/jsdom needed — uses Zustand's getState/setState API directly.

import { vi, describe, test, expect, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { Node } from '../src/page/pageModel';

// ---------------------------------------------------------------------------
// Mock ipc before importing the store
// vi.mock is hoisted — all references inside factory must be vi.fn() inline.
// ---------------------------------------------------------------------------

vi.mock('../src/ipc/ipc', () => ({
  ipc: {
    project: {
      scan: vi.fn(),
      listClasses: vi.fn().mockResolvedValue({ ok: true, value: [] }),
      close: vi.fn().mockResolvedValue({ ok: true }),
      watch: vi.fn().mockResolvedValue({ ok: true }),
      hasNodeModules: vi.fn().mockResolvedValue({ ok: true, value: true }),
      installDeps: vi.fn().mockResolvedValue({ ok: true }),
    },
    page: {
      read: vi.fn(),
      write: vi.fn().mockResolvedValue({ ok: true }),
      writeRaw: vi.fn().mockResolvedValue({ ok: true }),
    },
    recents: {
      add: vi.fn(),
    },
    content: {
      collections: vi.fn().mockResolvedValue({ ok: false }),
    },
    cms: {
      onChanged: vi.fn(() => () => {}),
    },
    fs: {
      onChanged: vi.fn(() => () => {}),
    },
  },
}));

// After the mock is registered, grab refs to the underlying vi.fn instances.
import { ipc } from '../src/ipc/ipc';

// Typed aliases for convenience in tests
const mockScan = ipc.project.scan as ReturnType<typeof vi.fn>;
const mockListClasses = ipc.project.listClasses as ReturnType<typeof vi.fn>;
const mockPageRead = ipc.page.read as ReturnType<typeof vi.fn>;
const mockPageWrite = ipc.page.write as ReturnType<typeof vi.fn>;
const mockPageWriteRaw = ipc.page.writeRaw as ReturnType<typeof vi.fn>;
const mockProjectClose = ipc.project.close as ReturnType<typeof vi.fn>;
const mockHasNodeModules = ipc.project.hasNodeModules as ReturnType<typeof vi.fn>;

import { usePageStore } from '../src/page/usePageStore';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const EMPTY_SCAN = { pages: [], layouts: [], components: [] };

const makeDeps = (overrides: Partial<Record<string, unknown>> = {}) => ({
  flushSave: vi.fn().mockResolvedValue(undefined),
  setPageState: vi.fn(),
  setSelectedId: vi.fn(),
  dropPageHistory: vi.fn(),
  setDevice: vi.fn(),
  startPreview: vi.fn().mockResolvedValue(undefined),
  showToast: vi.fn(),
  setBusy: vi.fn(),
  setManagerView: vi.fn(),
  setRefreshKey: vi.fn(),
  onTrailingSlash: vi.fn(),
  ...overrides,
});

// ---------------------------------------------------------------------------
// Reset before each test
// ---------------------------------------------------------------------------

beforeEach(() => {
  usePageStore.setState({
    project: null,
    scan: EMPTY_SCAN,
    projectClasses: [],
    currentPage: null,
    editStack: [],
    dynamicPaths: [],
    injectedRoutes: [],
    collectionSamples: {},
    collections: [],
    dynamicIndex: 0,
    dynamicError: null,
    reloadSelectedId: null,
    reloadSelectedSeq: 0,
    _deps: null,
  });
  vi.clearAllMocks();
  mockListClasses.mockResolvedValue({ ok: true, value: [] });
  mockHasNodeModules.mockResolvedValue({ ok: true, value: true });
  mockProjectClose.mockResolvedValue({ ok: true });
});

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
    mockScan.mockResolvedValue({ ok: true, value: mockScanResult });

    await usePageStore.getState().rescan('/some/project');

    expect(usePageStore.getState().scan.pages).toHaveLength(1);
    expect(usePageStore.getState().scan.pages[0].name).toBe('index.astro');
  });

  test('returns null when scan fails', async () => {
    mockScan.mockResolvedValue({ ok: false, error: { message: 'Failed' } });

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
    const deps = makeDeps();
    usePageStore.getState().wire(deps);

    mockScan.mockResolvedValue({
      ok: true,
      value: { pages: [], layouts: [], components: [], trailingSlash: 'always' },
    });

    await usePageStore.getState().rescan('/some/project');

    expect(deps.onTrailingSlash).toHaveBeenCalledWith('always');
  });

  test('updates projectClasses from listClasses', async () => {
    mockScan.mockResolvedValue({ ok: true, value: EMPTY_SCAN });
    mockListClasses.mockResolvedValue({ ok: true, value: ['bg-red', 'text-sm'] });

    await usePageStore.getState().rescan('/some/project');
    // listClasses is async fire-and-forget; wait for microtasks
    await Promise.resolve();
    await Promise.resolve();

    expect(usePageStore.getState().projectClasses).toEqual(['bg-red', 'text-sm']);
  });

  test('ignores non-string class values from listClasses', async () => {
    mockScan.mockResolvedValue({ ok: true, value: EMPTY_SCAN });
    mockListClasses.mockResolvedValue({ ok: true, value: ['bg-red', 42, null, 'text-sm'] });

    await usePageStore.getState().rescan('/some/project');
    await Promise.resolve();
    await Promise.resolve();

    expect(usePageStore.getState().projectClasses).toEqual(['bg-red', 'text-sm']);
  });
});

// ---------------------------------------------------------------------------
// loadProject
// ---------------------------------------------------------------------------

describe('usePageStore — loadProject', () => {
  test('does nothing without wired deps', async () => {
    mockScan.mockResolvedValue({ ok: true, value: EMPTY_SCAN });
    await usePageStore.getState().loadProject('/some/project');
    expect(usePageStore.getState().project).toBeNull();
  });

  test('sets project from path', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);
    mockScan.mockResolvedValue({ ok: true, value: EMPTY_SCAN });

    await usePageStore.getState().loadProject('/my/project');

    expect(usePageStore.getState().project).toEqual({
      path: '/my/project',
      name: 'project',
    });
  });

  test('calls setDevice with desktop', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);
    mockScan.mockResolvedValue({ ok: true, value: EMPTY_SCAN });

    await usePageStore.getState().loadProject('/my/project');

    expect(deps.setDevice).toHaveBeenCalledWith('desktop');
  });

  test('calls setManagerView to navigator', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);
    mockScan.mockResolvedValue({ ok: true, value: EMPTY_SCAN });

    await usePageStore.getState().loadProject('/my/project');

    expect(deps.setManagerView).toHaveBeenCalledWith('manager', 'navigator');
  });

  test('shows toast and aborts when scan fails', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);
    mockScan.mockResolvedValue({ ok: false, error: { message: 'nope' } });

    await usePageStore.getState().loadProject('/bad/project');

    expect(deps.showToast).toHaveBeenCalledWith("Couldn't scan that project.", 'error');
    expect(deps.startPreview).not.toHaveBeenCalled();
  });

  test('calls startPreview on success', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);
    mockScan.mockResolvedValue({ ok: true, value: EMPTY_SCAN });

    await usePageStore.getState().loadProject('/my/project');

    expect(deps.startPreview).toHaveBeenCalledWith('/my/project');
  });

  test('extracts project name from path', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);
    mockScan.mockResolvedValue({ ok: true, value: EMPTY_SCAN });

    await usePageStore.getState().loadProject('/users/aaron/sites/my-site');

    expect(usePageStore.getState().project?.name).toBe('my-site');
  });

  test('selects index.astro page when present', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);
    mockPageRead.mockResolvedValue({ ok: false });

    const scanResult = {
      pages: [
        { name: 'about.astro', path: '/p/about.astro', route: '/about' },
        { name: 'index.astro', path: '/p/index.astro', route: '/' },
      ],
      layouts: [],
      components: [],
    };
    mockScan.mockResolvedValue({ ok: true, value: scanResult });

    await usePageStore.getState().loadProject('/my/project');

    // selectPage sets editStack in the store
    expect(usePageStore.getState().editStack).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'index.astro' })]),
    );
  });
});

// ---------------------------------------------------------------------------
// leaveProject
// ---------------------------------------------------------------------------

describe('usePageStore — leaveProject', () => {
  test('calls flushSave then project.close', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);

    await usePageStore.getState().leaveProject(null);

    expect(deps.flushSave).toHaveBeenCalled();
    expect(mockProjectClose).toHaveBeenCalledWith(null);
  });

  test('passes next project path to close', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);

    await usePageStore.getState().leaveProject('/projects/next');

    expect(mockProjectClose).toHaveBeenCalledWith('/projects/next');
  });

  test('calls project.close even without wired deps', async () => {
    await usePageStore.getState().leaveProject('/projects/next');
    expect(mockProjectClose).toHaveBeenCalledWith('/projects/next');
  });
});

// ---------------------------------------------------------------------------
// openFile
// ---------------------------------------------------------------------------

describe('usePageStore — openFile', () => {
  test('does nothing without wired deps', async () => {
    await usePageStore.getState().openFile({ kind: 'page', name: 'index', path: '/p/index.astro' });
    expect(usePageStore.getState().currentPage).toBeNull();
  });

  test('sets currentPage', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);
    mockPageRead.mockResolvedValue({ ok: false });

    await usePageStore.getState().openFile({ kind: 'page', name: 'index', path: '/p/index.astro' });

    expect(usePageStore.getState().currentPage).toEqual({
      kind: 'page',
      name: 'index',
      path: '/p/index.astro',
    });
  });

  test('calls flushSave before opening', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);
    mockPageRead.mockResolvedValue({ ok: false });

    await usePageStore.getState().openFile({ kind: 'page', name: 'idx', path: '/p/index.astro' });

    expect(deps.flushSave).toHaveBeenCalled();
  });

  test('sets page state on success', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);
    mockPageRead.mockResolvedValue({
      ok: true,
      value: { editable: true, model: { nodes: [], imports: [], frontmatter: '' } },
    });

    await usePageStore.getState().openFile({ kind: 'page', name: 'idx', path: '/p/index.astro' });

    expect(deps.setPageState).toHaveBeenCalledWith(
      expect.objectContaining({ editable: true, dirty: false, path: '/p/index.astro' }),
    );
  });

  test('sets page state null when read fails', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);
    mockPageRead.mockResolvedValue({ ok: false, error: { message: 'not found' } });

    await usePageStore.getState().openFile({ kind: 'page', name: 'idx', path: '/p/index.astro' });

    expect(deps.setPageState).toHaveBeenCalledWith(null);
  });

  test('returns early and does not read page when no path', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);

    await usePageStore.getState().openFile({ kind: 'route', name: 'r', route: '/blog' });

    expect(mockPageRead).not.toHaveBeenCalled();
    expect(deps.setSelectedId).toHaveBeenCalledWith(null);
  });
});

// ---------------------------------------------------------------------------
// selectPage
// ---------------------------------------------------------------------------

describe('usePageStore — selectPage', () => {
  test('sets editStack in store with page entry', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);
    mockPageRead.mockResolvedValue({ ok: false });

    const page = { name: 'about.astro', path: '/p/about.astro', route: '/about' };
    await usePageStore.getState().selectPage(page);

    expect(usePageStore.getState().editStack).toEqual([
      expect.objectContaining({ name: 'about.astro', kind: 'page' }),
    ]);
  });

  test('sets currentPage via openFile', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);
    mockPageRead.mockResolvedValue({ ok: false });

    const page = { name: 'about.astro', path: '/p/about.astro', route: '/about' };
    await usePageStore.getState().selectPage(page);

    expect(usePageStore.getState().currentPage).toEqual(
      expect.objectContaining({ name: 'about.astro', kind: 'page' }),
    );
  });
});

// ---------------------------------------------------------------------------
// selectRoute
// ---------------------------------------------------------------------------

describe('usePageStore — selectRoute', () => {
  test('does nothing without wired deps', async () => {
    const route = { route: '/blog', from: 'some-package' };
    await usePageStore.getState().selectRoute(route);
    // No crash, currentPage unchanged
    expect(usePageStore.getState().currentPage).toBeNull();
  });

  test('sets currentPage to route entry', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);

    const route = { route: '/blog', from: 'some-package' };
    await usePageStore.getState().selectRoute(route);

    expect(usePageStore.getState().currentPage).toEqual({
      kind: 'route',
      name: '/blog',
      route: '/blog',
      from: 'some-package',
    });
  });

  test('clears edit stack in store', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);
    usePageStore.setState({ editStack: [{ kind: 'page', name: 'index.astro' }] });

    await usePageStore.getState().selectRoute({ route: '/blog' });

    expect(usePageStore.getState().editStack).toEqual([]);
  });

  test('sets page state null and clears selection', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);

    await usePageStore.getState().selectRoute({ route: '/blog' });

    expect(deps.setPageState).toHaveBeenCalledWith(null);
    expect(deps.setSelectedId).toHaveBeenCalledWith(null);
  });
});

// ---------------------------------------------------------------------------
// reloadFromDisk
// ---------------------------------------------------------------------------

describe('usePageStore — reloadFromDisk', () => {
  test('does nothing when no project is set', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);

    await usePageStore.getState().reloadFromDisk();

    expect(mockScan).not.toHaveBeenCalled();
  });

  test('clears selection and reloads open file when still present', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);
    usePageStore.setState({
      project: { path: '/my/project', name: 'project' },
      currentPage: { kind: 'page', name: 'idx', path: '/p/index.astro' },
    });

    const scanResult = {
      pages: [{ name: 'index.astro', path: '/p/index.astro', route: '/' }],
      layouts: [],
      components: [],
    };
    mockScan.mockResolvedValue({ ok: true, value: scanResult });
    mockPageRead.mockResolvedValue({
      ok: true,
      value: { editable: true, model: { nodes: [], imports: [], frontmatter: '' } },
    });

    await usePageStore.getState().reloadFromDisk();

    expect(deps.setPageState).toHaveBeenCalledWith(
      expect.objectContaining({ editable: true, dirty: false }),
    );
    expect(deps.setSelectedId).toHaveBeenCalledWith(null);
    expect(deps.dropPageHistory).toHaveBeenCalled();
    expect(deps.setRefreshKey).toHaveBeenCalled();
  });

  test('switches to first page when open file is gone', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);
    usePageStore.setState({
      project: { path: '/my/project', name: 'project' },
      currentPage: { kind: 'page', name: 'deleted.astro', path: '/p/deleted.astro' },
    });

    const scanResult = {
      pages: [{ name: 'index.astro', path: '/p/index.astro', route: '/' }],
      layouts: [],
      components: [],
    };
    mockScan.mockResolvedValue({ ok: true, value: scanResult });
    mockPageRead.mockResolvedValue({ ok: false });

    await usePageStore.getState().reloadFromDisk();

    expect(usePageStore.getState().editStack).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'index.astro' })]),
    );
  });

  test('clears currentPage when no pages remain', async () => {
    const deps = makeDeps();
    usePageStore.getState().wire(deps);
    usePageStore.setState({
      project: { path: '/my/project', name: 'project' },
      currentPage: { kind: 'page', name: 'deleted.astro', path: '/p/deleted.astro' },
    });

    const scanResult = { pages: [], layouts: [], components: [] };
    mockScan.mockResolvedValue({ ok: true, value: scanResult });

    await usePageStore.getState().reloadFromDisk();

    expect(usePageStore.getState().currentPage).toBeNull();
    expect(deps.setPageState).toHaveBeenCalledWith(null);
    expect(deps.setSelectedId).toHaveBeenCalledWith(null);
  });
});

// ---------------------------------------------------------------------------
// persistPage / persistSource
// ---------------------------------------------------------------------------

describe('usePageStore — persistPage / persistSource', () => {
  test('persistPage calls ipc.page.write', async () => {
    mockPageWrite.mockResolvedValue({ ok: true });
    await usePageStore.getState().persistPage('/p/index.astro', {} as never);
    expect(mockPageWrite).toHaveBeenCalledWith({ pagePath: '/p/index.astro', model: {} });
  });

  test('persistPage throws when write fails', async () => {
    mockPageWrite.mockResolvedValue({ ok: false, error: { message: 'disk full' } });
    await expect(
      usePageStore.getState().persistPage('/p/index.astro', {} as never),
    ).rejects.toThrow('disk full');
  });

  test('persistSource calls ipc.page.writeRaw', async () => {
    mockPageWriteRaw.mockResolvedValue({ ok: true });
    await usePageStore.getState().persistSource('/p/index.astro', 'hello');
    expect(mockPageWriteRaw).toHaveBeenCalledWith({ pagePath: '/p/index.astro', source: 'hello' });
  });

  test('persistSource throws when write fails', async () => {
    mockPageWriteRaw.mockResolvedValue({ ok: false, error: { message: 'no space' } });
    await expect(
      usePageStore.getState().persistSource('/p/index.astro', 'hello'),
    ).rejects.toThrow('no space');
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
        layouts: [{ name: 'BaseLayout', path: '/l/base.astro' } as never],
        components: [{ name: 'Card', path: '/c/card.astro' } as never],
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

const PAGE_STORE_SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/page/usePageStore.ts');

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
