// #764 — StylePanel must not write the style store during render (that updates
// PreviewPane / other subscribers mid-tree). Host sync belongs in useLayoutEffect.

import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import StylePanel from '../../electron-renderer/features/style-panel/StylePanel.tsx';
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore';
import { DEFAULT_BREAKPOINTS, baseBreakpoint } from '../../shared/breakpoints.ts';

const STYLE_PANEL_SRC = fs.readFileSync(
  path.join(process.cwd(), 'electron-renderer/features/style-panel/StylePanel.tsx'),
  'utf8'
);

describe('StylePanel host sync (#764)', () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    vi.stubGlobal('bridge', {
      listStyleFiles: async () => ({ files: [] }),
      listAstroStyleFiles: async () => ({ files: [] }),
      onCssChanged: () => () => {},
    });
    useStyleStore.setState({
      projectPath: null,
      nodes: [],
      selectedId: null,
      activeBreakpoint: baseBreakpoint(DEFAULT_BREAKPOINTS).id,
      breakpoints: DEFAULT_BREAKPOINTS,
      files: [],
      astroFiles: [],
      openFilePath: null,
      historyTick: 0,
      renderedClasses: [],
      projectClasses: [],
      differingBreakpoints: [],
      differingProperties: [],
    });
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    host.remove();
  });

  test('host data and callbacks are synced from a layout effect, not render', () => {
    expect(
      /useLayoutEffect\(\(\) => \{[\s\S]*?setHostData\([\s\S]*?setHostCallbacks\(/.test(STYLE_PANEL_SRC),
      'setHostData/setHostCallbacks must run inside useLayoutEffect'
    ).toBe(true);
    // No render-phase store writes left in the component body.
    const withoutEffects = STYLE_PANEL_SRC
      .replace(/useLayoutEffect\(\(\) => \{[\s\S]*?\}, \[[\s\S]*?\]\);/g, '')
      .replace(/useEffect\(\(\) => \{[\s\S]*?\}, \[[\s\S]*?\]\);/g, '');
    expect(withoutEffects.includes('setHostData(')).toBe(false);
    expect(withoutEffects.includes('setHostCallbacks(')).toBe(false);
  });

  test('opening StylePanel still publishes host data before paint settles', async () => {
    // Empty selection avoids mounting EmbedEditor; host sync still runs.
    await act(async () => {
      root.render(
        <StylePanel
          project={{ path: '/tmp/demo' }}
          model={{ nodes: [{ id: 'n1', kind: 'element', name: 'div' }] }}
          activeBreakpoint={baseBreakpoint(DEFAULT_BREAKPOINTS).id}
          breakpoints={DEFAULT_BREAKPOINTS}
          renderedClasses={['hero']}
          projectClasses={['hero', 'card']}
          historyTick={3}
        />
      );
    });

    const s = useStyleStore.getState();
    expect(s.projectPath).toBe('/tmp/demo');
    expect(s.selectedId).toBeNull();
    expect(s.historyTick).toBe(3);
    expect(s.renderedClasses).toEqual(['hero']);
    expect(s.projectClasses).toEqual(['hero', 'card']);
    expect(s.nodes.map((n) => n.id)).toEqual(['n1']);
  });
});
