// @vitest-environment jsdom
// Staged code-window saves (#723): a stylesheet commit records one undo
// command and bumps the history tick so the style panel drops stale rules.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, test, vi } from 'vitest';

const writeFile = vi.fn(async (_p: { filePath: string; css: string }) => ({ ok: true as const, value: { ok: true as const } }));
vi.mock('../../electron-renderer/repos/styleRepo.ts', () => ({ styleRepo: { writeFile: (p: { filePath: string; css: string }) => writeFile(p) } }));

import { useCodeWindow } from '../../electron-renderer/workspace/useCodeWindow.ts';
import { useWorkspaceStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';
import { usePageStore } from '../../electron-renderer/client/page/usePageStore.ts';
import type { UndoCommand } from '../../electron-renderer/page/history.ts';

function mount() {
  const deps = { showToast: vi.fn(), pushCommand: vi.fn<(cmd: UndoCommand) => void>(), bumpHistoryTick: vi.fn() };
  let api: ReturnType<typeof useCodeWindow> | undefined;
  function Harness() {
    api = useCodeWindow(deps);
    return null;
  }
  act(() => { createRoot(document.createElement('div')).render(React.createElement(Harness)); });
  if (!api) throw new Error('not rendered');
  return { api, deps };
}

describe('commitCodeWin — staged stylesheet', () => {
  test('writes the file, records a command and bumps the history tick', async () => {
    usePageStore.setState({ project: { path: '/p', name: 'p' } });
    useWorkspaceStore.setState({
      codeWin: { kind: 'file', rel: 'src/a.css', title: 'a.css', language: 'css', staged: true, writeMode: 'style', absPath: '/p/src/a.css' },
      codeWinBuffer: '.a{color:red}',
      fileText: '.a{color:blue}',
    });
    const { api, deps } = mount();

    await api.commitCodeWin();

    expect(writeFile).toHaveBeenCalledWith({ filePath: '/p/src/a.css', css: '.a{color:red}', baseDigest: null });
    expect(deps.pushCommand).toHaveBeenCalledTimes(1);
    expect(deps.bumpHistoryTick).toHaveBeenCalled();
  });
});
