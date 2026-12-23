// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useUndoShortcuts } from '../../electron-renderer/features/pages/useUndoShortcuts.ts';
import { useSelectionStore } from '../../electron-renderer/client/selection/useSelectionStore.ts';
import type { PageModel } from '../../engine/page/pageModel.ts';

const FAKE_BRIDGE = {
  platform: 'darwin',
  onMenu: () => () => {},
  nativeUndo: vi.fn(),
  nativeRedo: vi.fn(),
};

const appMode = {
  preview: false,
  cms: false,
  codeDock: false,
  codeFullscreen: false,
  drilledIn: false,
};

const model: PageModel = {
  nodes: [
    { id: 'hero', kind: 'element', name: 'h1', props: {}, children: [] },
  ],
  imports: [],
};

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('bridge', FAKE_BRIDGE);
  useSelectionStore.setState({ selectedIds: ['hero'] });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe('hideElement shortcut', () => {
  test('⌘⇧H toggles hide while Structure has focus', async () => {
    const setNodesHidden = vi.fn();
    const tree = document.createElement('div');
    tree.setAttribute('role', 'tree');
    tree.setAttribute('aria-label', 'Page structure');
    document.body.appendChild(tree);
    function Harness() {
      useUndoShortcuts({
        undo: () => {},
        redo: () => {},
        removeNodes: () => {},
        duplicateNode: () => {},
        copyNode: () => {},
        pasteNode: () => {},
        flushSave: async () => {},
        showToast: () => {},
        pageStateRef: {
          current: {
            pageState: { editable: true, model },
            currentPage: null,
          },
        },
        selectedIdRef: { current: 'hero' },
        appModeRef: { current: appMode },
        nodeClipboardRef: { current: null },
        cmsOpenRef: { current: false },
        selectionKeysRef: { current: [] },
        projectRef: { current: null },
        setInsertOpen: () => {},
        requestConvertRef: { current: () => {} },
        canUnlinkNodeRef: { current: () => false },
        unlinkNodeRef: { current: async () => {} },
        openCodeDockRef: { current: null },
        setNodesHidden,
      });
      return null;
    }
    await act(async () => {
      root.render(<Harness />);
    });
    tree.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'H',
        metaKey: true,
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(setNodesHidden).toHaveBeenCalledWith(['hero'], true);
    tree.remove();
  });
});
