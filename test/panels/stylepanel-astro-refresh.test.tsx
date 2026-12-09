// A stylesheet change (the same signal the variables panel uses) must reload
// <style> blocks in other Astro files, not only .css files.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import StylePanel from '../../electron-renderer/features/style-panel/StylePanel.tsx';
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore';
import { DEFAULT_BREAKPOINTS, baseBreakpoint } from '../../shared/breakpoints.ts';

describe('StylePanel reloads Astro style files when CSS changes', () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  let notifyCss: (() => void) | null;
  let astroReads: number;

  beforeEach(() => {
    notifyCss = null;
    astroReads = 0;
    vi.stubGlobal('bridge', {
      listStyleFiles: async () => ({ files: [] }),
      listAstroStyleFiles: async () => {
        astroReads += 1;
        const files = astroReads === 1
          ? []
          : [{ path: '/tmp/demo/src/Hero.astro', rel: 'src/Hero.astro', name: 'Hero.astro', size: 12 }];
        return { files };
      },
      onCssChanged: (cb: () => void) => {
        notifyCss = cb;
        return () => {
          notifyCss = null;
        };
      },
    });
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  test('a CSS change publishes the new Astro style file without switching pages', async () => {
    await act(async () => {
      root.render(
        <StylePanel
          project={{ path: '/tmp/demo' }}
          activeBreakpoint={baseBreakpoint(DEFAULT_BREAKPOINTS).id}
        />,
      );
    });
    expect(astroReads).toBe(1);
    expect(useStyleStore.getState().astroFiles).toEqual([]);

    await act(async () => {
      notifyCss?.();
    });

    expect(astroReads).toBe(2);
    expect(useStyleStore.getState().astroFiles.map((f) => f.rel)).toEqual(['src/Hero.astro']);
  });
});
