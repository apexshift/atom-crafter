// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, test, vi } from 'vitest';
import EmbedEditor from '../../electron-renderer/features/style-panel/EmbedEditor.tsx';
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore.ts';

const INITIAL = 'Select an element to inspect its embed styles.';

describe('style panel save status', () => {
  let reactRoot: Root | undefined;

  afterEach(() => {
    act(() => { reactRoot?.unmount(); });
    reactRoot = undefined;
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  test('the Style panel renders the save status', async () => {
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

    const host = document.createElement('div');
    document.body.appendChild(host);
    reactRoot = createRoot(host);
    await act(async () => {
      reactRoot?.render(React.createElement(EmbedEditor, { hasStyleSurface: false }));
    });

    let text = '';
    for (let i = 0; i < 20; i += 1) {
      text = host.querySelector('.embed-editor_status')?.textContent ?? '';
      if (text && text !== INITIAL) break;
      await act(async () => { await Promise.resolve(); });
    }

    expect(text, 'the Style panel shows the status the save state is holding').toMatch(
      /Scanning embeds…|Loading this view…|No stylesheets or style blocks found\.|No styles target this element\.|\d+ matching rules?\./,
    );
  });
});
