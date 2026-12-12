// @vitest-environment jsdom

import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const info = vi.fn();
const commit = vi.fn();

vi.mock('../../electron-renderer/platform/ipc', () => ({
  ipc: {
    git: {
      info: (...args: unknown[]) => info(...args),
      commit: (...args: unknown[]) => commit(...args),
      status: async () => ({ ok: true, value: [] }),
    },
    shell: { openExternal: async () => ({ ok: true, value: undefined }) },
  },
}));

import GitChip from '../../electron-renderer/features/git/GitChip.tsx';
import { useGitStore } from '../../electron-renderer/client/git/useGitStore.ts';

const dirtyRepo = { isRepo: true, branch: 'main', branches: ['main'], dirty: true, dirtyFiles: ['notes.txt'] };

function renderChip() {
  render(
    <GitChip
      project={{ path: '/site', name: 'site' }}
      showToast={() => undefined}
      flushSave={() => undefined}
    />,
  );
}

beforeEach(() => {
  info.mockResolvedValue({ ok: true, value: dirtyRepo });
  commit.mockResolvedValue({ ok: true, value: undefined });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('git chip commit shortcut', () => {
  test('one request commits once, even when the tree is still dirty afterwards', async () => {
    renderChip();
    await screen.findByText('main');

    act(() => useGitStore.getState().bumpCommitRequest());

    await waitFor(() => expect(commit).toHaveBeenCalledOnce());
    await waitFor(() => expect(info.mock.calls.length).toBeGreaterThanOrEqual(2));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(commit).toHaveBeenCalledOnce();
  });
});
