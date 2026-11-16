// A page with no stylesheet and no style block has nowhere for a style edit to go.
// The panel offers to create one instead of showing the editor.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { vi } from 'vitest';
import EmbedEditor from '../src/style-panel/EmbedEditor.tsx';
import { useStyleStore } from '../src/style-panel/useStyleStore.ts';

describe('style surface prompt', () => {
  test('a page with no stylesheet and no style block offers to create one', async () => {
    vi.stubGlobal('bridge', {
      listStyleFiles: async () => ({ files: [] }),
      listAstroStyleFiles: async () => ({ files: [] }),
      listAssets: async () => ({ entries: [] }),
      readStyleFile: async () => ({ css: '' }),
      writeStyleFile: async () => ({ ok: true }),
    });

    useStyleStore.getState().setHostData({
      projectPath: '/p',
      nodes: [{ id: 'html', kind: 'element', name: 'html', props: {}, children: [] }],
      selectedId: 'html',
      files: [],
      astroFiles: [],
      renderedClasses: [],
    });
    useStyleStore.getState().setHostCallbacks({ pathOf: () => '0' });

    const created = { sheet: 0, block: 0 };
    const host = document.createElement('div');
    document.body.appendChild(host);
    const reactRoot = createRoot(host);
    await act(async () => {
      reactRoot.render(React.createElement(EmbedEditor, {
        hasStyleSurface: false,
        onCreateStylesheet: () => { created.sheet += 1; },
        onCreateStyleBlock: () => { created.block += 1; },
      }));
    });

    const button = (name: string) => [...host.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === name);
    const sheet = button('Create a stylesheet');
    const block = button('Create a style block');
    expect(sheet, 'the empty page offers to create a stylesheet').toBeTruthy();
    expect(block, 'the empty page offers to create a style block').toBeTruthy();
    expect(host.querySelector('[aria-label="Add a selector"]'), 'the selector editor stays hidden').toBeNull();

    await act(async () => { sheet?.click(); });
    await act(async () => { block?.click(); });
    expect(created.sheet, 'creating a stylesheet runs the page action').toBe(1);
    expect(created.block, 'creating a style block runs the page action').toBe(1);

    await act(async () => { reactRoot.unmount(); });
    host.remove();
  });
});
