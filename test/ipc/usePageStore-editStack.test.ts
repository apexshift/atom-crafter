// @vitest-environment node
// Unit tests for editStack state and closeComponent() action in usePageStore.

import { vi, describe, test, expect, beforeEach } from 'vitest';

vi.mock('../../electron-renderer/platform/ipc', () => ({
  ipc: {
    project: {
      scan: vi.fn().mockResolvedValue({ ok: true, value: { pages: [], layouts: [], components: [] } }),
      listClasses: vi.fn().mockResolvedValue({ ok: true, value: [] }),
      listMarkupClasses: vi.fn().mockResolvedValue({ ok: true, value: [] }),
      close: vi.fn().mockResolvedValue({ ok: true }),
      watch: vi.fn().mockResolvedValue({ ok: true }),
      hasNodeModules: vi.fn().mockResolvedValue({ ok: true, value: true }),
      installDeps: vi.fn().mockResolvedValue({ ok: true }),
    },
    page: {
      read: vi.fn().mockResolvedValue({ ok: false }),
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

import { usePageStore, type EditStackEntry } from '../../electron-renderer/client/page/usePageStore';

// ---------------------------------------------------------------------------
// Minimal open-file deps — passed at call time (wire() removed in #705).
// ---------------------------------------------------------------------------

const makeDeps = () => ({
  flushSave: vi.fn().mockResolvedValue(undefined),
  setPageState: vi.fn(),
  setSelectedId: vi.fn(),
  dropPageHistory: vi.fn(),
  setRefreshKey: vi.fn(),
  releaseDockDraft: vi.fn().mockResolvedValue(true),
});

const pageEntry = (name: string): EditStackEntry => ({
  kind: 'page',
  name,
  path: `/p/${name}`,
  route: `/${name.replace('.astro', '')}`,
});

const componentEntry = (name: string): EditStackEntry => ({
  kind: 'component',
  name,
  path: `/c/${name}.astro`,
});

// ---------------------------------------------------------------------------
// Reset before each test
// ---------------------------------------------------------------------------

beforeEach(() => {
  usePageStore.setState({
    project: null,
    scan: { pages: [], layouts: [], components: [] },
    projectClasses: [],
    currentPage: null,
    editStack: [],
    dynamicPaths: [],
    injectedRoutes: [],
    collectionSamples: {},
    collections: [],
    dynamicIndex: 0,
    dynamicError: null,
  });
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Initial state
// ---------------------------------------------------------------------------

describe('usePageStore — editStack initial state', () => {
  test('editStack starts empty', () => {
    expect(usePageStore.getState().editStack).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Pushing entries
// ---------------------------------------------------------------------------

describe('usePageStore — editStack push behaviour', () => {
  test('selectPage sets editStack to a single page entry', async () => {
    const deps = makeDeps();
    const page = { name: 'index.astro', path: '/p/index.astro', route: '/' };
    await usePageStore.getState().selectPage(page, deps);

    expect(usePageStore.getState().editStack).toEqual([
      expect.objectContaining({ kind: 'page', name: 'index.astro' }),
    ]);
  });

  test('direct setState pushes multiple entries', () => {
    const page = pageEntry('index.astro');
    const comp = componentEntry('Card');
    usePageStore.setState({ editStack: [page, comp] });

    expect(usePageStore.getState().editStack).toHaveLength(2);
    expect(usePageStore.getState().editStack[1]).toMatchObject({ kind: 'component', name: 'Card' });
  });

  test('selectPage replaces any existing editStack', async () => {
    const deps = makeDeps();
    usePageStore.setState({ editStack: [pageEntry('old.astro'), componentEntry('OldComp')] });

    await usePageStore.getState().selectPage({ name: 'new.astro', path: '/p/new.astro', route: '/new' }, deps);

    expect(usePageStore.getState().editStack).toHaveLength(1);
    expect(usePageStore.getState().editStack[0]).toMatchObject({ kind: 'page', name: 'new.astro' });
  });
});

// ---------------------------------------------------------------------------
// closeComponent — pop behaviour
// ---------------------------------------------------------------------------

describe('usePageStore — closeComponent()', () => {
  test('pops the top entry from a two-entry stack', async () => {
    const deps = makeDeps();
    const page = pageEntry('index.astro');
    const comp = componentEntry('Card');
    usePageStore.setState({ editStack: [page, comp] });

    await usePageStore.getState().closeComponent(deps);

    expect(usePageStore.getState().editStack).toEqual([page]);
  });

  test('pops the top entry from a three-entry stack', async () => {
    const deps = makeDeps();
    const page = pageEntry('index.astro');
    const outer = componentEntry('Outer');
    const inner = componentEntry('Inner');
    usePageStore.setState({ editStack: [page, outer, inner] });

    await usePageStore.getState().closeComponent(deps);

    expect(usePageStore.getState().editStack).toEqual([page, outer]);
  });

  test('opens the new top file after popping', async () => {
    const deps = makeDeps();
    const page = pageEntry('index.astro');
    const comp = componentEntry('Card');
    usePageStore.setState({ editStack: [page, comp] });

    await usePageStore.getState().closeComponent(deps);

    expect(usePageStore.getState().currentPage).toMatchObject({ kind: 'page', name: 'index.astro' });
  });

  test('is a no-op when stack has only one entry', async () => {
    const deps = makeDeps();
    const page = pageEntry('index.astro');
    usePageStore.setState({ editStack: [page], currentPage: page });

    await usePageStore.getState().closeComponent(deps);

    expect(usePageStore.getState().editStack).toEqual([page]);
    expect(usePageStore.getState().currentPage).toMatchObject({ kind: 'page', name: 'index.astro' });
  });

  test('is a no-op when stack is empty', async () => {
    const deps = makeDeps();

    await usePageStore.getState().closeComponent(deps);

    expect(usePageStore.getState().editStack).toEqual([]);
  });
});
