// @vitest-environment node
// Unit tests for src/page/usePageStore.ts — project lifecycle: load / leave,
// open / select a page or route, reload from disk.
// No React/jsdom needed — uses Zustand's getState/setState API directly.

import { vi, describe, test, expect, beforeEach } from 'vitest';

vi.mock('../../electron-renderer/platform/ipc', async () =>
  (await import('../helpers/pageStoreIpcMock.ts')).pageStoreIpcMock());

import { usePageStore } from '../../electron-renderer/client/page/usePageStore';
import { ipc } from '../../electron-renderer/platform/ipc';
import {
  loadProject,
  leaveProject,
} from '../../electron-renderer/features/pages/use-cases/projectLifecycle';
import {
  mockScan,
  mockPageRead,
  mockProjectClose,
  EMPTY_SCAN,
  makeLoadDeps,
  makeOpenFileDeps,
  resetPageStore,
} from '../helpers/pageStore.ts';
import { ipcOk, ipcErr } from '../helpers/ipcResult.ts';

beforeEach(resetPageStore);

// ---------------------------------------------------------------------------
// loadProject (use-case)
// ---------------------------------------------------------------------------

describe('usePageStore — loadProject', () => {
  test('sets project from path', async () => {
    const deps = makeLoadDeps();
    mockScan.mockResolvedValue(ipcOk(EMPTY_SCAN));

    await loadProject('/my/project', deps);

    expect(usePageStore.getState().project).toEqual({
      path: '/my/project',
      name: 'project',
    });
  });

  test('panels see the project only once the watcher is live', async () => {
    const deps = makeLoadDeps();
    mockScan.mockResolvedValue(ipcOk(EMPTY_SCAN));
    let attach: (value: { ok: true; value: unknown }) => void = () => {};
    vi.mocked(ipc.project.watch).mockReturnValueOnce(
      new Promise((resolve) => {
        attach = resolve;
      }),
    );

    const loading = loadProject('/my/project', deps);
    await vi.waitFor(() => expect(ipc.project.watch).toHaveBeenCalledWith('/my/project'));
    expect(usePageStore.getState().project).toBeNull();

    attach({ ok: true, value: { ok: true } });
    await loading;
    expect(usePageStore.getState().project).toEqual({ path: '/my/project', name: 'project' });
  });

  test('shows the base breakpoint on open', async () => {
    const deps = makeLoadDeps();
    mockScan.mockResolvedValue(ipcOk(EMPTY_SCAN));

    await loadProject('/my/project', deps);

    expect(deps.showBaseBreakpoint).toHaveBeenCalledTimes(1);
  });

  test('calls setManagerView to structure', async () => {
    const deps = makeLoadDeps();
    mockScan.mockResolvedValue(ipcOk(EMPTY_SCAN));

    await loadProject('/my/project', deps);

    expect(deps.setManagerView).toHaveBeenCalledWith('manager', 'structure');
  });

  test('shows toast and aborts when scan fails', async () => {
    const deps = makeLoadDeps();
    mockScan.mockResolvedValue(ipcErr('nope'));

    await loadProject('/bad/project', deps);

    expect(deps.showToast).toHaveBeenCalledWith("Couldn't scan that project.", 'error');
    expect(deps.startPreview).not.toHaveBeenCalled();
  });

  test('calls startPreview on success', async () => {
    const deps = makeLoadDeps();
    mockScan.mockResolvedValue(ipcOk(EMPTY_SCAN));

    await loadProject('/my/project', deps);

    expect(deps.startPreview).toHaveBeenCalledWith('/my/project');
  });

  test('extracts project name from path', async () => {
    const deps = makeLoadDeps();
    mockScan.mockResolvedValue(ipcOk(EMPTY_SCAN));

    await loadProject('/users/aaron/sites/my-site', deps);

    expect(usePageStore.getState().project?.name).toBe('my-site');
  });

  test('returns first page from scan (compositor then calls selectPage)', async () => {
    const deps = makeLoadDeps();
    mockPageRead.mockResolvedValue(ipcErr());

    const scanResult = {
      pages: [
        { name: 'about.astro', path: '/p/about.astro', route: '/about' },
        { name: 'index.astro', path: '/p/index.astro', route: '/' },
      ],
      layouts: [],
      components: [],
    };
    mockScan.mockResolvedValue(ipcOk(scanResult));

    const firstPage = await loadProject('/my/project', deps);

    // loadProject prefers index.astro
    expect(firstPage?.name).toBe('index.astro');
  });

  test('selectPage after loadProject sets editStack', async () => {
    const loadDeps = makeLoadDeps();
    const openDeps = makeOpenFileDeps();
    mockPageRead.mockResolvedValue(ipcErr());

    const scanResult = {
      pages: [
        { name: 'about.astro', path: '/p/about.astro', route: '/about' },
        { name: 'index.astro', path: '/p/index.astro', route: '/' },
      ],
      layouts: [],
      components: [],
    };
    mockScan.mockResolvedValue(ipcOk(scanResult));

    const firstPage = await loadProject('/my/project', loadDeps);
    if (firstPage) await usePageStore.getState().selectPage(firstPage, openDeps);

    expect(usePageStore.getState().editStack).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'index.astro' })]),
    );
  });
});

// ---------------------------------------------------------------------------
// leaveProject (use-case)
// ---------------------------------------------------------------------------

describe('usePageStore — leaveProject', () => {
  test('calls flushSave then project.close', async () => {
    const flushSave = vi.fn().mockResolvedValue(undefined);

    await leaveProject(null, { flushSave });

    expect(flushSave).toHaveBeenCalled();
    expect(mockProjectClose).toHaveBeenCalledWith(null);
  });

  test('passes next project path to close', async () => {
    const flushSave = vi.fn().mockResolvedValue(undefined);

    await leaveProject('/projects/next', { flushSave });

    expect(mockProjectClose).toHaveBeenCalledWith('/projects/next');
  });
});

// ---------------------------------------------------------------------------
// openFile
// ---------------------------------------------------------------------------

describe('usePageStore — openFile', () => {
  test('sets currentPage', async () => {
    const deps = makeOpenFileDeps();
    mockPageRead.mockResolvedValue(ipcErr());

    await usePageStore.getState().openFile({ kind: 'page', name: 'index', path: '/p/index.astro', route: '/' }, deps);

    expect(usePageStore.getState().currentPage).toEqual({
      kind: 'page',
      name: 'index',
      path: '/p/index.astro',
      route: '/',
    });
  });

  test('calls flushSave before opening', async () => {
    const deps = makeOpenFileDeps();
    mockPageRead.mockResolvedValue(ipcErr());

    await usePageStore.getState().openFile({ kind: 'page', name: 'idx', path: '/p/index.astro', route: '/' }, deps);

    expect(deps.flushSave).toHaveBeenCalled();
  });

  test('sets page state on success', async () => {
    const deps = makeOpenFileDeps();
    mockPageRead.mockResolvedValue(ipcOk({ editable: true, model: { nodes: [], imports: [], frontmatter: '' } }));

    await usePageStore.getState().openFile({ kind: 'page', name: 'idx', path: '/p/index.astro', route: '/' }, deps);

    expect(deps.setPageState).toHaveBeenCalledWith(
      expect.objectContaining({ editable: true, dirty: false, path: '/p/index.astro' }),
    );
  });

  test('sets page state null when read fails', async () => {
    const deps = makeOpenFileDeps();
    mockPageRead.mockResolvedValue(ipcErr('not found'));

    await usePageStore.getState().openFile({ kind: 'page', name: 'idx', path: '/p/index.astro', route: '/' }, deps);

    expect(deps.setPageState).toHaveBeenCalledWith(null);
  });

  test('returns early and does not read page when no path', async () => {
    const deps = makeOpenFileDeps();

    await usePageStore.getState().openFile({ kind: 'route', name: 'r', route: '/blog' }, deps);

    expect(mockPageRead).not.toHaveBeenCalled();
    expect(deps.setSelectedId).toHaveBeenCalledWith(null);
  });
});

// ---------------------------------------------------------------------------
// selectPage
// ---------------------------------------------------------------------------

describe('usePageStore — selectPage', () => {
  test('sets editStack in store with page entry', async () => {
    const deps = makeOpenFileDeps();
    mockPageRead.mockResolvedValue(ipcErr());

    const page = { name: 'about.astro', path: '/p/about.astro', route: '/about' };
    await usePageStore.getState().selectPage(page, deps);

    expect(usePageStore.getState().editStack).toEqual([
      expect.objectContaining({ name: 'about.astro', kind: 'page' }),
    ]);
  });

  test('sets currentPage via openFile', async () => {
    const deps = makeOpenFileDeps();
    mockPageRead.mockResolvedValue(ipcErr());

    const page = { name: 'about.astro', path: '/p/about.astro', route: '/about' };
    await usePageStore.getState().selectPage(page, deps);

    expect(usePageStore.getState().currentPage).toEqual(
      expect.objectContaining({ name: 'about.astro', kind: 'page' }),
    );
  });
});

// ---------------------------------------------------------------------------
// selectRoute
// ---------------------------------------------------------------------------

describe('usePageStore — selectRoute', () => {
  test('sets currentPage to route entry', async () => {
    const deps = makeOpenFileDeps();

    const route = { route: '/blog', from: 'some-package' };
    await usePageStore.getState().selectRoute(route, deps);

    expect(usePageStore.getState().currentPage).toEqual({
      kind: 'route',
      name: '/blog',
      route: '/blog',
      from: 'some-package',
    });
  });

  test('clears edit stack in store', async () => {
    const deps = makeOpenFileDeps();
    usePageStore.setState({ editStack: [{ kind: 'page', name: 'index.astro', path: '/p/index.astro', route: '/' }] });

    await usePageStore.getState().selectRoute({ route: '/blog' }, deps);

    expect(usePageStore.getState().editStack).toEqual([]);
  });

  test('sets page state null and clears selection', async () => {
    const deps = makeOpenFileDeps();

    await usePageStore.getState().selectRoute({ route: '/blog' }, deps);

    expect(deps.setPageState).toHaveBeenCalledWith(null);
    expect(deps.setSelectedId).toHaveBeenCalledWith(null);
  });
});

// ---------------------------------------------------------------------------
// reloadFromDisk
// ---------------------------------------------------------------------------

describe('usePageStore — reloadFromDisk', () => {
  test('does nothing when no project is set', async () => {
    const deps = makeOpenFileDeps();

    await usePageStore.getState().reloadFromDisk(deps);

    expect(mockScan).not.toHaveBeenCalled();
  });

  test('clears selection and reloads open file when still present', async () => {
    const deps = makeOpenFileDeps();
    usePageStore.setState({
      project: { path: '/my/project', name: 'project' },
      currentPage: { kind: 'page', name: 'idx', path: '/p/index.astro', route: '/' },
    });

    const scanResult = {
      pages: [{ name: 'index.astro', path: '/p/index.astro', route: '/' }],
      layouts: [],
      components: [],
    };
    mockScan.mockResolvedValue(ipcOk(scanResult));
    mockPageRead.mockResolvedValue(ipcOk({ editable: true, model: { nodes: [], imports: [], frontmatter: '' } }));

    await usePageStore.getState().reloadFromDisk(deps);

    expect(deps.setPageState).toHaveBeenCalledWith(
      expect.objectContaining({ editable: true, dirty: false }),
    );
    expect(deps.setSelectedId).toHaveBeenCalledWith(null);
    expect(deps.dropPageHistory).toHaveBeenCalled();
    expect(deps.setRefreshKey).toHaveBeenCalled();
  });

  test('switches to first page when open file is gone', async () => {
    const deps = makeOpenFileDeps();
    usePageStore.setState({
      project: { path: '/my/project', name: 'project' },
      currentPage: { kind: 'page', name: 'deleted.astro', path: '/p/deleted.astro', route: '/deleted' },
    });

    const scanResult = {
      pages: [{ name: 'index.astro', path: '/p/index.astro', route: '/' }],
      layouts: [],
      components: [],
    };
    mockScan.mockResolvedValue(ipcOk(scanResult));
    mockPageRead.mockResolvedValue(ipcErr());

    await usePageStore.getState().reloadFromDisk(deps);

    expect(usePageStore.getState().editStack).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'index.astro' })]),
    );
  });

  test('clears currentPage when no pages remain', async () => {
    const deps = makeOpenFileDeps();
    usePageStore.setState({
      project: { path: '/my/project', name: 'project' },
      currentPage: { kind: 'page', name: 'deleted.astro', path: '/p/deleted.astro', route: '/deleted' },
    });

    const scanResult = { pages: [], layouts: [], components: [] };
    mockScan.mockResolvedValue(ipcOk(scanResult));

    await usePageStore.getState().reloadFromDisk(deps);

    expect(usePageStore.getState().currentPage).toBeNull();
    expect(deps.setPageState).toHaveBeenCalledWith(null);
    expect(deps.setSelectedId).toHaveBeenCalledWith(null);
  });
});

