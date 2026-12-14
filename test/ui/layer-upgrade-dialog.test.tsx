// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LayerUpgradeDialog } from '../../electron-renderer/features/layer-upgrade/LayerUpgradeDialog.tsx';
import type { LayerPreviewDeps, LayerUpgradeDeps } from '../../electron-renderer/features/layer-upgrade/layerUpgradeSteps.ts';
import { ipcFake } from '../../electron-renderer/platform/ipcFake.ts';
import type { LayerUpgradePreview } from '../../shared/ipcContracts.ts';
import type { LayerPreviewPlan, LayerPreviewReport } from '../../shared/layerPreview.ts';

function planFor(unticked: readonly string[]): LayerUpgradePreview {
  const files = [
    { path: 'src/layouts/Base.astro', kind: 'astro' as const, ticked: !unticked.includes('src/layouts/Base.astro') },
    { path: 'src/styles/site.css', kind: 'stylesheet' as const, ticked: !unticked.includes('src/styles/site.css') },
  ];
  return {
    files,
    writes: files.filter((f) => f.ticked).map((f) => ({ path: f.path, before: 'a{}', after: '@layer ac.shared{a{}}' })),
    marker: null,
  };
}

describe('layer upgrade dialog preview', () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  let shown: LayerPreviewPlan[];
  let cleared: number;
  let reportListener: ((report: LayerPreviewReport) => void) | null;
  const apply = vi.fn(async () => ({ writes: [], metaBefore: null }));
  const onClose = vi.fn();

  const deps = (): LayerUpgradeDeps & LayerPreviewDeps => ({
    showToast: () => {},
    flushSave: async () => {},
    afterWrite: async () => {},
    pushCommand: () => {},
    showPreview: (plan) => {
      shown.push(plan);
    },
    clearPreview: () => {
      cleared++;
    },
    onPreviewReport: (listener) => {
      reportListener = listener;
      return () => {
        reportListener = null;
      };
    },
    pages: [
      { path: 'src/pages/index.astro', name: 'Home' },
      { path: 'src/pages/about.astro', name: 'About' },
    ],
    pagePath: 'src/pages/index.astro',
    selectPage: () => {},
  });

  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  const button = (name: string): HTMLButtonElement => {
    const found = [...host.querySelectorAll('button')].find((b) => b.textContent === name);
    if (!found) throw new Error(`no ${name} button`);
    return found;
  };

  beforeEach(async () => {
    shown = [];
    cleared = 0;
    reportListener = null;
    apply.mockClear();
    onClose.mockClear();
    vi.stubGlobal('bridge', {
      ...ipcFake,
      layerUpgradePlan: async ({ unticked }: { unticked: string[] }) => planFor(unticked),
      layerUpgradeApply: apply,
    });
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => { root.render(<LayerUpgradeDialog deps={deps()} onClose={onClose} />); });
    await settle();
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    host.remove();
    vi.unstubAllGlobals();
  });

  test('opening the dialog shows the plan on the canvas without the overlay', () => {
    expect(host.querySelector('.modal-overlay')).toBeNull();
    expect(shown.at(-1)?.targets.map((t) => t.path)).toEqual(['src/layouts/Base.astro', 'src/styles/site.css']);
    expect(button('After').getAttribute('aria-pressed')).toBe('true');
  });

  test('unticking a file updates the preview', async () => {
    const box = host.querySelector<HTMLInputElement>('input[aria-label="src/styles/site.css"]');
    await act(async () => { box?.click(); });
    await settle();
    expect(shown.at(-1)?.targets.map((t) => t.path)).toEqual(['src/layouts/Base.astro']);
  });

  test('the changed elements list shows each property change from the canvas report', async () => {
    await act(async () => {
      reportListener?.({
        route: '/',
        changed: [{ path: '0.1', label: 'h1.card', changes: [{ prop: 'color', before: 'red', after: 'blue' }] }],
      });
    });
    const list = host.querySelector('section[aria-label="Changed elements"]');
    expect(list?.textContent).toContain('h1.card');
    expect(list?.textContent).toContain('color: red → blue');
    await act(async () => { reportListener?.({ route: '/', changed: [] }); });
    expect(list?.textContent).toContain('No element changes on this page.');
  });

  test('Closing the preview without applying leaves every file unchanged', async () => {
    await act(async () => { button('Not now').click(); });
    expect(onClose).toHaveBeenCalledWith('later');
    expect(apply).not.toHaveBeenCalled();
    expect(cleared).toBeGreaterThan(0);
  });

  test('Escape closes the preview without applying', async () => {
    const dialog = host.querySelector('[role="dialog"]');
    await act(async () => {
      dialog?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).toHaveBeenCalledWith('later');
    expect(apply).not.toHaveBeenCalled();
    expect(cleared).toBeGreaterThan(0);
  });

  test('Apply clears the preview before it writes', async () => {
    let clearedAtWrite = -1;
    apply.mockImplementationOnce(async () => {
      clearedAtWrite = cleared;
      return { writes: [], metaBefore: null };
    });
    await act(async () => { button('Apply').click(); });
    await settle();
    expect(clearedAtWrite).toBeGreaterThan(0);
    expect(onClose).toHaveBeenCalledWith('applied');
  });
});
