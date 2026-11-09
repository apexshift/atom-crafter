// Shared fixtures for the usePageStore test files. Each file must register
//   vi.mock('../src/ipc/ipc', async () =>
//     (await import('./helpers/pageStoreIpcMock.ts')).pageStoreIpcMock());
// before importing this, so the refs below are the mocked vi.fn instances.

import { vi } from 'vitest';
import { ipc } from '../../src/ipc/ipc';
import { usePageStore } from '../../src/page/usePageStore';

export const mockScan = ipc.project.scan as ReturnType<typeof vi.fn>;
export const mockListClasses = ipc.project.listClasses as ReturnType<typeof vi.fn>;
export const mockPageRead = ipc.page.read as ReturnType<typeof vi.fn>;
export const mockPageWrite = ipc.page.write as ReturnType<typeof vi.fn>;
export const mockPageWriteRaw = ipc.page.writeRaw as ReturnType<typeof vi.fn>;
export const mockProjectClose = ipc.project.close as ReturnType<typeof vi.fn>;
export const mockHasNodeModules = ipc.project.hasNodeModules as ReturnType<typeof vi.fn>;

export const EMPTY_SCAN = { pages: [], layouts: [], components: [] };

/** Full deps for loadProject use-case. */
export const makeLoadDeps = (overrides: Partial<Record<string, unknown>> = {}) => ({
  showToast: vi.fn(),
  setBusy: vi.fn(),
  startPreview: vi.fn().mockResolvedValue(undefined),
  showBaseBreakpoint: vi.fn(),
  setManagerView: vi.fn(),
  onTrailingSlash: vi.fn(),
  ...overrides,
});

/** OpenFileDeps for store actions (openFile, selectPage, etc.). */
export const makeOpenFileDeps = () => ({
  flushSave: vi.fn().mockResolvedValue(undefined),
  setPageState: vi.fn(),
  setSelectedId: vi.fn(),
  dropPageHistory: vi.fn(),
  setRefreshKey: vi.fn(),
});

/** Reset the store and mocks; register with beforeEach. */
export function resetPageStore() {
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
  });
  vi.clearAllMocks();
  mockListClasses.mockResolvedValue({ ok: true, value: [] });
  mockHasNodeModules.mockResolvedValue({ ok: true, value: true });
  mockProjectClose.mockResolvedValue({ ok: true });
}
