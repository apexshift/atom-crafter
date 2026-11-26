// The ipc mock every usePageStore test file registers. Kept apart from
// ./pageStore.ts on purpose: the vi.mock factory imports this module while
// the mock is being built, so it must not import the ipc module itself.

import { vi } from 'vitest';

export function pageStoreIpcMock() {
  return {
    ipc: {
      project: {
        scan: vi.fn(),
        listClasses: vi.fn().mockResolvedValue({ ok: true, value: [] }),
        listMarkupClasses: vi.fn().mockResolvedValue({ ok: true, value: [] }),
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
      designSystem: {
        entitled: vi.fn().mockResolvedValue({ ok: true, value: false }),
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
  };
}
