// @vitest-environment jsdom
// The Framework panel: empty-state chooser, load/save, tabs, live preview.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import FrameworkPanel from '../src/panels/FrameworkPanel.jsx';
import LeftRail from '../src/ui/LeftRail.jsx';
import { CORE_FRAMEWORK_PRESET } from '../src/framework-engine.ts';
import { setCanvasFrame } from '../src/canvasQuery.js';
import { BY_ID } from '../shared/shortcuts/registry.mjs';
import { AppModeContext } from '../src/shortcuts/appModeContext.ts';

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

describe('framework-panel — empty state, load/save, tabs', () => {
  let host: HTMLDivElement;
  let reactRoot: ReturnType<typeof createRoot>;
  let stored: unknown;
  let writes: Array<{ settings: unknown; css: string }>;
  let writeResult: { ok: true; needsManualImport?: boolean };
  let posted: Array<unknown>;

  beforeEach(() => {
    stored = null;
    writes = [];
    writeResult = { ok: true };
    posted = [];
    (window as any).avb = {
      frameworkRead: async () => stored,
      frameworkWrite: async (payload: { settings: unknown; css: string }) => {
        writes.push(payload);
        stored = payload.settings;
        return writeResult;
      },
    };
    setCanvasFrame({ postMessage: (m: unknown) => posted.push(m) } as any);
    host = document.createElement('div');
    document.body.appendChild(host);
    reactRoot = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => reactRoot.unmount());
    host.remove();
    setCanvasFrame(null);
  });

  const render = async () => {
    await act(async () => {
      reactRoot.render(React.createElement(FrameworkPanel, { project: { path: '/tmp/site' } }));
      await settle(20);
    });
  };

  const click = async (el: Element | null | undefined) => {
    if (!el) throw new Error('nothing to click');
    await act(async () => {
      (el as HTMLElement).click();
      await settle(20);
    });
  };

  test('opening a project with no stacki.framework.json shows the two-option chooser', async () => {
    stored = null;
    await render();
    const text = host.textContent || '';
    expect(text).toContain('Load Core Framework defaults');
    expect(text).toContain('Start from scratch');
    expect(host.querySelectorAll('button').length).toBeGreaterThanOrEqual(2);
  });

  test('Load Core Framework defaults populates the panel with the preset and saves both files', async () => {
    stored = null;
    await render();
    const btn = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Load Core Framework defaults')
    );
    await click(btn);
    expect(writes).toHaveLength(1);
    expect(writes[0].settings).toEqual(CORE_FRAMEWORK_PRESET);
    expect(writes[0].css).toContain('--primary');
    expect(host.textContent).toContain('Colors');
    expect(host.textContent).toContain('Typography');
    expect(host.textContent).toContain('Spacing');
    expect(host.textContent).not.toContain('Load Core Framework defaults');
  });

  test('Start from scratch populates empty colours, typography, and spacing, then saves', async () => {
    stored = null;
    await render();
    const btn = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Start from scratch')
    );
    await click(btn);
    expect(writes).toHaveLength(1);
    expect(writes[0].settings).toEqual({
      colors: [],
      typography: [],
      spacing: [],
      preferences: {
        rootFontSize: 10,
        minScreenWidth: 320,
        maxScreenWidth: 1400,
        isRem: true,
      },
    });
    expect(host.textContent).toContain('Colors');
    expect(host.textContent).not.toContain('Start from scratch');
  });

  test('opening a project with an existing stacki.framework.json loads that data', async () => {
    stored = {
      colors: [{ slug: 'brand', value: '#ff00aa' }],
      typography: [],
      spacing: [],
    };
    await render();
    expect(host.textContent).toContain('Colors');
    expect(host.textContent).toContain('Typography');
    expect(host.textContent).toContain('Spacing');
    expect(host.textContent).not.toContain('Load Core Framework defaults');
    expect(writes).toHaveLength(0);
  });

  test('the Save button writes settings and generated CSS', async () => {
    stored = {
      colors: [{ slug: 'brand', value: '#ff00aa' }],
      typography: [],
      spacing: [],
    };
    await render();
    const save = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Save');
    await click(save);
    expect(writes).toHaveLength(1);
    expect(writes[0].settings).toEqual(stored);
    expect(writes[0].css).toContain('--brand');
  });

  test('needsManualImport notice is shown when no base layout is found', async () => {
    writeResult = { ok: true, needsManualImport: true };
    stored = null;
    await render();
    const btn = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Start from scratch')
    );
    await click(btn);
    expect(host.textContent).toMatch(/framework\.css/);
  });

  test('loading settings injects generated CSS into the preview as one style tag message', async () => {
    stored = {
      colors: [{ slug: 'brand', value: '#ff00aa' }],
      typography: [],
      spacing: [],
    };
    await render();
    const previews = posted.filter((m: any) => m?.type === 'avb:framework-preview');
    expect(previews).toHaveLength(1);
    expect(previews[0]).toMatchObject({ type: 'avb:framework-preview' });
    expect((previews[0] as { css: string }).css).toContain('--brand');
  });

  test('a file that will not parse shows an error rather than the chooser', async () => {
    stored = { error: 'Unexpected token' };
    await render();
    expect(host.textContent).toMatch(/could not read/i);
    expect(host.textContent).not.toContain('Load Core Framework defaults');
    expect(writes).toHaveLength(0);
  });

  test('the three-tab control switches between empty placeholders', async () => {
    stored = { colors: [], typography: [], spacing: [] };
    await render();
    const typography = [...host.querySelectorAll('[role="tab"]')].find((b) =>
      b.textContent?.includes('Typography')
    );
    expect(typography?.getAttribute('aria-selected')).toBe('false');
    await click(typography);
    expect(typography?.getAttribute('aria-selected')).toBe('true');
  });
});

describe('framework-panel — left rail command', () => {
  test('toggleFrameworkPanel is registered as a left-rail command', () => {
    expect(BY_ID.toggleFrameworkPanel.category).toBe('leftRail');
    expect(BY_ID.toggleFrameworkPanel.keys[0]).toBe('Alt+F');
  });

  test('the left rail offers a framework tab and the command selects it', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const reactRoot = createRoot(host);
    const selected: string[] = [];
    await act(async () => {
      reactRoot.render(
        React.createElement(
          AppModeContext.Provider,
          {
            value: {
              preview: false,
              cms: false,
              codeDock: false,
              codeFullscreen: false,
              drilledIn: false,
            },
          },
          React.createElement(LeftRail, {
            active: 'navigator',
            onSelect: (id: string) => selected.push(id),
          })
        )
      );
      await settle(0);
    });
    const buttons = [...host.querySelectorAll('.rail-btn')];
    expect(buttons.length).toBe(9);
    const frameworkBtn = host.querySelector('[data-tab="framework"]') as HTMLElement;
    frameworkBtn.click();
    expect(selected).toEqual(['framework']);

    const e = new KeyboardEvent('keydown', {
      key: 'f',
      code: 'KeyF',
      altKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(e);
    expect(selected).toEqual(['framework', 'framework']);

    await act(async () => reactRoot.unmount());
    host.remove();
  });
});
