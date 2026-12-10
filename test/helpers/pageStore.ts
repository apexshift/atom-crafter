// Shared fixtures for the usePageStore test files. Each file must register
//   vi.mock('../../src/ipc/ipc', async () =>
//     (await import('../helpers/pageStoreIpcMock.ts')).pageStoreIpcMock());
// before importing this, so the refs below are the mocked vi.fn instances.

import { vi } from 'vitest';
import { ipc } from '../../electron-renderer/platform/ipc';
import { usePageStore } from '../../electron-renderer/client/page/usePageStore';
import { ipcOk } from './ipcResult.ts';

export const mockScan = vi.mocked(ipc.project.scan);
export const mockListClasses = vi.mocked(ipc.project.listClasses);
export const mockPageRead = vi.mocked(ipc.page.read);
export const mockPageWrite = vi.mocked(ipc.page.write);
export const mockPageWriteRaw = vi.mocked(ipc.page.writeRaw);
export const mockProjectClose = vi.mocked(ipc.project.close);
export const mockHasNodeModules = vi.mocked(ipc.project.hasNodeModules);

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
  releaseDockDraft: vi.fn().mockResolvedValue(true),
});

/** Reset the store and mocks; register with beforeEach. */
export function resetPageStore() {
  usePageStore.setState({
    project: null,
    scan: EMPTY_SCAN,
    projectClasses: [],
    markupClasses: [],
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
  mockListClasses.mockResolvedValue(ipcOk([]));
  mockHasNodeModules.mockResolvedValue(ipcOk(true));
  mockProjectClose.mockResolvedValue(ipcOk(undefined));
}
