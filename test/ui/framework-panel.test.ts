// @vitest-environment jsdom
// The Framework panel: empty-state chooser, load/save, tabs, live preview.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import FrameworkPanel from '../../electron-renderer/features/design-system/FrameworkPanel.jsx';
import { ColorSwatch } from '../../electron-renderer/app/designSystemStyle.tsx';
import Panel from '../../electron-renderer/primitives/ui/Panel.tsx';
import { useWorkspaceStore as usePanelStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';
import { railGroups } from '../../electron-renderer/primitives/ui/managerGroups.ts';
import { ATOM_FRAMEWORK_PRESET } from '../../electron-renderer/primitives/tokens/framework-engine.ts';
import { setCanvasFrame, type CanvasFrame } from '../../electron-renderer/app/canvas/canvasQuery.js';
import { BY_ID } from '../../shared/shortcuts/registry.ts';
import { AppModeContext } from '../../electron-renderer/shortcuts/appModeContext.ts';

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

function WithPanelView({ children }: { children: React.ReactNode }) {
  return React.createElement(
    Panel,
    { name: 'manager', available: true },
    React.createElement(Panel.View, { id: 'test' }, children),
  );
}

describe('framework-panel — empty state, load/save, tabs', () => {
  let host: HTMLDivElement;
  let reactRoot: ReturnType<typeof createRoot>;
  let stored: unknown;
  let writes: Array<{ settings: unknown; css: string }>;
  let removals: number;
  let writeResult: { ok: true; needsManualImport?: boolean };
  let posted: Array<{ type?: string; css?: string }>;
  let toasts: Array<[string, string?]>;
  let writeError: Error | null;

  beforeEach(() => {
    stored = null;
    writes = [];
    removals = 0;
    writeResult = { ok: true };
    posted = [];
    toasts = [];
    writeError = null;
    vi.stubGlobal('bridge', {
      platform: 'darwin',
      designSystemRead: async () => stored,
      designSystemWrite: async (payload: { settings: unknown; css: string }) => {
        if (writeError) throw writeError;
        writes.push(payload);
        stored = payload.settings;
        return writeResult;
      },
      designSystemRemove: async () => {
        removals += 1;
        stored = null;
        return { ok: true };
      },
    });
    usePanelStore.setState({ manager: { view: 'test' }, inspector: { view: null } });
    const canvasStub: CanvasFrame = { postMessage: (m) => { if (typeof m === 'object' && m !== null) posted.push(m as { type?: string; css?: string }); } };
    setCanvasFrame(canvasStub);
    host = document.createElement('div');
    document.body.appendChild(host);
    reactRoot = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => reactRoot.unmount());
    host.remove();
    setCanvasFrame(null);
    vi.unstubAllGlobals();
  });

  const render = async (tab?: string) => {
    await act(async () => {
      reactRoot.render(
        React.createElement(WithPanelView, null,
          React.createElement(FrameworkPanel, {
            project: { path: '/tmp/site' },
            showToast: (msg: string, kind?: string) => toasts.push([msg, kind]),
            ColorSwatch,
          })
        )
      );
      await settle(20);
    });
    while (host.querySelector('[aria-label^="Expand "]')) {
      await click(host.querySelector('[aria-label^="Expand "]'));
    }
    if (tab) {
      await click(tabBtn(tab));
      while (host.querySelector('[aria-label^="Expand "]')) {
        await click(host.querySelector('[aria-label^="Expand "]'));
      }
    }
  };

  const click = async (el: Element | null | undefined) => {
    if (!el) throw new Error('nothing to click');
    await act(async () => {
      if (el instanceof HTMLElement) el.click();
      await settle(20);
    });
  };

  const expand = async (label: string) => {
    const btn = host.querySelector(`[aria-label="Expand ${label}"]`);
    if (btn) await click(btn);
  };

  const tabBtn = (name: string) => host.querySelector(`[role="tab"][aria-label="${name}"]`);

  const expectIconTabs = () => {
    expect([...host.querySelectorAll('[role="tab"]')].map((b) => b.getAttribute('aria-label'))).toEqual([
      'Preferences',
      'Colors',
      'Typography',
      'Spacing',
    ]);
    for (const tab of host.querySelectorAll('[role="tab"]')) {
      expect(tab.querySelector('svg')).toBeTruthy();
      expect((tab.textContent || '').trim()).toBe('');
    }
  };

  test('opening a project with no .atomcrafter/design-system.json shows the two-option chooser', async () => {
    stored = null;
    await render();
    const text = host.textContent || '';
    expect(text).toContain('Load Atom Design System defaults');
    expect(text).toContain('Start from scratch');
    expect(host.querySelectorAll('button').length).toBeGreaterThanOrEqual(2);
  });

  test('Load Atom Design System defaults populates the panel with the preset and saves both files', async () => {
    stored = null;
    await render();
    const btn = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Load Atom Design System defaults')
    );
    await click(btn);
    expect(writes).toHaveLength(1);
    expect(writes[0].settings).toEqual(ATOM_FRAMEWORK_PRESET);
    expect(writes[0].css).toContain('--primary');
    expectIconTabs();
    expect(host.textContent).not.toContain('Load Atom Design System defaults');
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
    expectIconTabs();
    expect(host.textContent).not.toContain('Start from scratch');
  });

  test('opening a project with an existing .atomcrafter/design-system.json loads that data', async () => {
    stored = {
      colors: [{ slug: 'brand', value: '#ff00aa' }],
      typography: [],
      spacing: [],
    };
    await render();
    expectIconTabs();
    expect(host.textContent).not.toContain('Load Atom Design System defaults');
    expect(writes).toHaveLength(0);
  });

  test('the Save button writes settings and generated CSS', async () => {
    stored = {
      colors: [{ slug: 'brand', value: '#ff00aa' }],
      typography: [],
      spacing: [],
    };
    await render();
    await click(host.querySelector('[aria-label="Save"]'));
    expect(writes).toHaveLength(1);
    expect(writes[0].settings).toEqual(stored);
    expect(writes[0].css).toContain('--brand');
    expect(toasts).toEqual([['Saved the Design System', 'success']]);
  });

  test('a failed Save shows an error toast', async () => {
    stored = {
      colors: [{ slug: 'brand', value: '#ff00aa' }],
      typography: [],
      spacing: [],
    };
    writeError = new Error('disk full');
    await render();
    await click(host.querySelector('[aria-label="Save"]'));
    expect(writes).toHaveLength(0);
    expect(toasts).toEqual([['disk full', 'error']]);
  });

  test('Reset to defaults writes the Atom preset', async () => {
    stored = {
      colors: [{ slug: 'brand', value: '#ff00aa' }],
      typography: [],
      spacing: [],
    };
    await render();
    await click(host.querySelector('[aria-label="Reset to defaults"]'));
    expect(writes).toHaveLength(1);
    expect(writes[0].settings).toEqual(ATOM_FRAMEWORK_PRESET);
    expect(writes[0].css).toContain('--primary');
    expect(toasts).toEqual([['Reset to Atom Design System defaults', 'success']]);
  });

  test('Delete removes the framework and returns to the chooser', async () => {
    stored = {
      colors: [{ slug: 'brand', value: '#ff00aa' }],
      typography: [],
      spacing: [],
    };
    await render();
    await click(host.querySelector('[aria-label="Delete"]'));
    expect(removals).toBe(1);
    expect(toasts).toEqual([['Removed the Design System', 'success']]);
    expect(host.textContent).toContain('Load Atom Design System defaults');
    expect(host.textContent).toContain('Start from scratch');
    expect(host.querySelector('[aria-label="Save"]')).toBeNull();
    const previews = posted.filter((m) => m?.type === 'atom:framework-preview');
    expect(previews.at(-1)?.css).toBe('');
  });

  test('needsManualImport notice is shown when no base layout is found', async () => {
    writeResult = { ok: true, needsManualImport: true };
    stored = null;
    await render();
    const btn = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Start from scratch')
    );
    await click(btn);
    expect(host.textContent).toMatch(/design-system\.css/);
  });

  test('loading settings injects generated CSS into the preview as one style tag message', async () => {
    stored = {
      colors: [{ slug: 'brand', value: '#ff00aa' }],
      typography: [],
      spacing: [],
    };
    await render();
    const previews = posted.filter((m) => m?.type === 'atom:framework-preview');
    expect(previews).toHaveLength(1);
    expect(previews[0]).toMatchObject({ type: 'atom:framework-preview' });
    expect(previews[0]?.css).toContain('--brand');
  });

  test('a file that will not parse shows an error rather than the chooser', async () => {
    stored = { error: 'Unexpected token' };
    await render();
    expect(host.textContent).toMatch(/could not read/i);
    expect(host.textContent).not.toContain('Load Atom Design System defaults');
    expect(writes).toHaveLength(0);
  });

  test('the four icon tabs switch between Preferences, Colors, Typography, and Spacing', async () => {
    stored = { colors: [], typography: [], spacing: [] };
    await render();
    expectIconTabs();
    expect(tabBtn('Preferences')?.getAttribute('aria-selected')).toBe('true');
    expect(host.querySelector('input[aria-label="Root font size"]')).toBeTruthy();
    expect(host.textContent).toMatch(/every type and spacing scale/i);
    await click(tabBtn('Colors'));
    expect(tabBtn('Colors')?.getAttribute('aria-selected')).toBe('true');
    await click(tabBtn('Typography'));
    expect(tabBtn('Typography')?.getAttribute('aria-selected')).toBe('true');
  });

  const typeInto = async (input: HTMLInputElement, text: string) => {
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await settle(20);
    });
  };

  const lastPreview = () => {
    const previews = posted.filter((m) => m?.type === 'atom:framework-preview');
    return previews[previews.length - 1]?.css ?? '';
  };

  test('the Colors tab renders the token list from loaded settings', async () => {
    stored = {
      colors: [
        { slug: 'brand', value: '#ff00aa', category: 'Brand' },
        { slug: 'ink', value: '#111111', category: 'Text' },
      ],
      typography: [],
      spacing: [],
    };
    await render('Colors');
    const slugs = [...host.querySelectorAll<HTMLInputElement>('input[aria-label^="Slug"]')].map((el) => el.value);
    expect(slugs).toEqual(['brand', 'ink']);
  });

  test('each token row shows a swatch, slug, category, and variant toggles', async () => {
    stored = {
      colors: [{ slug: 'brand', value: '#ff00aa', category: 'Brand', shadeCount: 3, tintCount: 2, generateTransparent: true }],
      typography: [],
      spacing: [],
    };
    await render('Colors');
    const row = host.querySelector('.framework-color-row');
    expect(row).toBeTruthy();
    expect(row!.querySelector('.u-color-swatch')).toBeTruthy();
    expect((row!.querySelector<HTMLInputElement>('input[aria-label^="Slug"]')!).value).toBe('brand');
    expect((host.querySelector<HTMLInputElement>('input[aria-label^="Category"]')!).value).toBe('Brand');
    expect((row!.querySelector<HTMLInputElement>('[aria-label="Shades"]')!).checked).toBe(true);
    expect((row!.querySelector<HTMLInputElement>('[aria-label="Tints"]')!).checked).toBe(true);
    expect((row!.querySelector<HTMLInputElement>('[aria-label="Transparent steps"]')!).checked).toBe(true);
  });

  test('clicking a swatch opens ColorPicker; changing the colour updates the token and live preview', async () => {
    stored = {
      colors: [{ slug: 'brand', value: '#ff00aa' }],
      typography: [],
      spacing: [],
    };
    await render('Colors');
    const swatch = host.querySelector<HTMLElement>('.u-color-swatch')!;
    await click(swatch);
    const picker = document.querySelector('.u-color-picker');
    expect(picker).toBeTruthy();
    const hex = document.querySelector<HTMLInputElement>('.u-color-picker input[aria-label="HEX"]')!;
    expect(hex).toBeTruthy();
    await typeInto(hex, '#112233');
    expect(lastPreview()).toContain('--brand: #112233');
  });

  test('editing the slug input updates the token and live preview', async () => {
    stored = {
      colors: [{ slug: 'brand', value: '#ff00aa' }],
      typography: [],
      spacing: [],
    };
    await render('Colors');
    const slug = host.querySelector<HTMLInputElement>('input[aria-label^="Slug"]')!;
    await typeInto(slug, 'accent');
    expect(lastPreview()).toContain('--accent:');
    expect(lastPreview()).not.toContain('--brand:');
  });

  test('shade, tint, and transparent-step toggles update the token and live preview', async () => {
    stored = {
      colors: [{ slug: 'brand', value: '#3B82F6' }],
      typography: [],
      spacing: [],
    };
    await render('Colors');
    expect(lastPreview()).not.toContain('--brand-d-1:');
    expect(lastPreview()).not.toContain('--brand-l-1:');
    expect(lastPreview()).not.toContain('--brand-10:');

    await click(host.querySelector('[aria-label="Extra options for brand"]'));
    await click(host.querySelector('[aria-label="Shades"]'));
    expect(lastPreview()).toContain('--brand-d-1:');
    const shadeSwatch = host.querySelector<HTMLElement>('.framework-color-ramp-swatch')!;
    expect(shadeSwatch.title).toBe('--brand-d-1');
    await click(host.querySelector('[aria-label="Tints"]'));
    expect(lastPreview()).toContain('--brand-l-1:');
    await click(host.querySelector('[aria-label="Transparent steps"]'));
    expect(lastPreview()).toContain('--brand-10:');

    await click(host.querySelector('[aria-label="Shades"]'));
    expect(lastPreview()).not.toContain('--brand-d-1:');
  });

  test('shade and tint count controls (1–12) are shown when the respective toggle is on', async () => {
    stored = {
      colors: [{ slug: 'brand', value: '#3B82F6', shadeCount: 3 }],
      typography: [],
      spacing: [],
    };
    await render('Colors');
    const shadeCount = host.querySelector<HTMLInputElement>('input[aria-label="Shade count"]')!;
    expect(shadeCount).toBeTruthy();
    expect(host.querySelector('input[aria-label="Tint count"]')).toBeNull();
    expect(shadeCount.min).toBe('1');
    expect(shadeCount.max).toBe('12');
    expect(shadeCount.value).toBe('3');

    await typeInto(shadeCount, '5');
    expect(lastPreview()).toContain('--brand-d-5:');
    expect(lastPreview()).not.toContain('--brand-d-6:');

    await click(host.querySelector('[aria-label="Tints"]'));
    const tintCount = host.querySelector<HTMLInputElement>('input[aria-label="Tint count"]')!;
    expect(tintCount).toBeTruthy();
    await typeInto(tintCount, '2');
    expect(lastPreview()).toContain('--brand-l-2:');
    expect(lastPreview()).not.toContain('--brand-l-3:');
  });

  test('Add token appends a new token row with a placeholder slug and default colour', async () => {
    stored = {
      colors: [{ slug: 'brand', value: '#ff00aa' }],
      typography: [],
      spacing: [],
    };
    await render('Colors');
    const add = host.querySelector('[aria-label="Add color"]');
    await click(add);
    const slugs = [...host.querySelectorAll<HTMLInputElement>('input[aria-label^="Slug"]')].map((el) => el.value);
    expect(slugs).toHaveLength(2);
    expect(slugs[0]).toBe('brand');
    expect(slugs[1].length).toBeGreaterThan(0);
    expect(lastPreview()).toMatch(new RegExp(`--${slugs[1]}:`));
  });

  test('delete removes the token and triggers live preview', async () => {
    stored = {
      colors: [
        { slug: 'brand', value: '#ff00aa' },
        { slug: 'ink', value: '#111111' },
      ],
      typography: [],
      spacing: [],
    };
    await render('Colors');
    await click(host.querySelector('[aria-label="Extra options for brand"]'));
    await click(host.querySelector('[aria-label="Delete brand"]'));
    const slugs = [...host.querySelectorAll<HTMLInputElement>('input[aria-label^="Slug"]')].map((el) => el.value);
    expect(slugs).toEqual(['ink']);
    expect(lastPreview()).toContain('--ink:');
    expect(lastPreview()).not.toContain('--brand:');
  });

  test('rows are drag-reorderable and the preview follows the new order', async () => {
    stored = {
      colors: [
        { slug: 'brand', value: '#ff00aa' },
        { slug: 'ink', value: '#111111' },
      ],
      typography: [],
      spacing: [],
    };
    await render('Colors');
    const dt = { effectAllowed: '', setData() {}, getData: () => '' };
    const grip = host.querySelector<HTMLElement>('[aria-label="Drag to reorder"]')!;
    const rows = () => [...host.querySelectorAll('.framework-color-row')];
    await act(async () => {
      grip.dispatchEvent(Object.assign(new Event('dragstart', { bubbles: true }), { dataTransfer: dt }));
    });
    await act(async () => {
      rows()[1].dispatchEvent(Object.assign(new Event('dragover', { bubbles: true, cancelable: true }), { dataTransfer: dt }));
    });
    await act(async () => {
      rows()[1].dispatchEvent(Object.assign(new Event('drop', { bubbles: true, cancelable: true }), { dataTransfer: dt }));
      await settle(20);
    });
    const slugs = [...host.querySelectorAll<HTMLInputElement>('input[aria-label^="Slug"]')].map((el) => el.value);
    expect(slugs).toEqual(['ink', 'brand']);
    const css = lastPreview();
    expect(css.indexOf('--ink:')).toBeGreaterThan(-1);
    expect(css.indexOf('--brand:')).toBeGreaterThan(css.indexOf('--ink:'));
  });

  test('saving writes the updated colours to the framework files', async () => {
    stored = {
      colors: [{ slug: 'brand', value: '#ff00aa' }],
      typography: [],
      spacing: [],
    };
    await render('Colors');
    const slug = host.querySelector<HTMLInputElement>('input[aria-label^="Slug"]')!;
    await typeInto(slug, 'accent');
    await click(host.querySelector('[aria-label="Save"]'));
    expect(writes).toHaveLength(1);
    const s475 = writes[0].settings;
    if (typeof s475 === 'object' && s475 !== null && 'colors' in s475 && Array.isArray((s475 as { colors: unknown }).colors)) {
      expect(((s475 as { colors: Array<{ slug: string }> }).colors)[0].slug).toBe('accent');
    }
    expect(writes[0].css).toContain('--accent:');
    expect(writes[0].css).not.toContain('--brand:');
  });

  test('a duplicate slug shows a warning and the engine still emits unique variables', async () => {
    stored = {
      colors: [
        { slug: 'brand', value: '#ff00aa' },
        { slug: 'ink', value: '#111111' },
      ],
      typography: [],
      spacing: [],
    };
    await render('Colors');
    const slugs = [...host.querySelectorAll<HTMLInputElement>('input[aria-label^="Slug"]')];
    await typeInto(slugs[1], 'brand');
    expect(host.textContent).toMatch(/duplicate/i);
    expect(lastPreview()).toContain('--brand:');
    expect(lastPreview()).toContain('--brand-2:');
  });

  const FLUID_TYPE = {
    namingConvention: 'text',
    steps: 'xs,s,m,l,xl,2xl,3xl,4xl',
    baseScaleIndex: 2,
    mode: 'fluid' as const,
    ratio: 1.333,
    minSize: 16,
    maxSize: 20,
  };

  const openTypography = async (typography: unknown[] = [FLUID_TYPE], preferences?: unknown) => {
    stored = {
      colors: [],
      typography,
      spacing: [],
      ...(preferences ? { preferences } : {}),
    };
    await render();
    await click(tabBtn('Typography'));
    const t0 = typography[0];
    const name = (typeof t0 === 'object' && t0 !== null && 'namingConvention' in t0 ? (t0 as { namingConvention?: string }).namingConvention : undefined) || 'text';
    await expand(name);
  };

  const stepLabels = () =>
    [...host.querySelectorAll('[data-step]')].map((el) => el.getAttribute('data-step'));

  const pickDropdown = async (scope: Element, optionText: string) => {
    await click(scope.querySelector('[aria-haspopup="listbox"]'));
    const opts = [...document.querySelectorAll('.u-select-option')];
    const opt =
      opts.find((el) => (el.textContent || '').trim() === optionText) ||
      opts.find((el) => (el.textContent || '').includes(optionText));
    await click(opt);
  };

  test('an empty typography list still renders a default scale group editor', async () => {
    await openTypography([]);
    const naming = host.querySelector<HTMLInputElement>('input[aria-label="Naming convention"]')!;
    expect(naming.value).toBe('text');
    expect(stepLabels()).toEqual(['xs', 's', 'm', 'l', 'xl', '2xl', '3xl', '4xl']);
    expect(lastPreview()).toContain('--text-m:');
  });

  test('the Typography tab renders the scale group editor from loaded settings', async () => {
    await openTypography();
    const naming = host.querySelector<HTMLInputElement>('input[aria-label="Naming convention"]')!;
    expect(naming).toBeTruthy();
    expect(naming.value).toBe('text');
    expect(stepLabels()).toEqual(['xs', 's', 'm', 'l', 'xl', '2xl', '3xl', '4xl']);
    expect(host.querySelector('[aria-label="Automatic"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(host.querySelector('.framework-scale-row.is-base')?.getAttribute('data-step')).toBe('m');
  });

  test('editing the naming convention updates the token prefix and live preview', async () => {
    await openTypography();
    expect(lastPreview()).toContain('--text-m:');
    const naming = host.querySelector<HTMLInputElement>('input[aria-label="Naming convention"]')!;
    await typeInto(naming, 'type');
    expect(lastPreview()).toContain('--type-m:');
    expect(lastPreview()).not.toContain('--text-m:');
  });

  test('renaming a type scale from the accordion title updates the prefix live', async () => {
    await openTypography();
    const title = host.querySelector<HTMLInputElement>('input[aria-label="Type scale name"]')!;
    expect(title).toBeTruthy();
    expect(title.value).toBe('text');
    await typeInto(title, 'heading');
    expect(lastPreview()).toContain('--heading-m:');
    expect(lastPreview()).not.toContain('--text-m:');
    const naming = host.querySelector<HTMLInputElement>('input[aria-label="Naming convention"]')!;
    expect(naming.value).toBe('heading');
  });

  test('steps can be added from adjacent ring positions and removed, staying in ring order', async () => {
    await openTypography([{ ...FLUID_TYPE, steps: 'xs,s,m,l,xl' }]);
    await click(host.querySelector('[aria-label="Add step after"]'));
    expect(stepLabels()).toEqual(['xs', 's', 'm', 'l', 'xl', '2xl']);
    expect(lastPreview()).toContain('--text-2xl:');

    await click(host.querySelector('[aria-label="Add step before"]'));
    expect(stepLabels()).toEqual(['2xs', 'xs', 's', 'm', 'l', 'xl', '2xl']);
    expect(lastPreview()).toContain('--text-2xs:');
    expect(lastPreview().indexOf('--text-2xs:')).toBeLessThan(lastPreview().indexOf('--text-xs:'));

    await click(host.querySelector('[aria-label="Remove last step"]'));
    expect(stepLabels()).toEqual(['2xs', 'xs', 's', 'm', 'l', 'xl']);
    expect(lastPreview()).not.toContain('--text-2xl:');
  });

  test('changing the base scale index recomputes fluid sizes around the new base step', async () => {
    await openTypography();
    const base = host.querySelector<HTMLElement>('[aria-label="Base scale"]')!;
    expect(base).toBeTruthy();
    expect(base.textContent).toMatch(/\bm\b/);
    const before = lastPreview();
    expect(before).toMatch(/--text-m:\s*clamp\(1\.6rem,/);

    await pickDropdown(base, 's');
    const after = lastPreview();
    expect(after).toMatch(/--text-s:\s*clamp\(1\.6rem,/);
    expect(after).not.toMatch(/--text-m:\s*clamp\(1\.6rem,/);
  });

  test('fluid mode shows min/max ratio pickers and a computed step preview table', async () => {
    await openTypography();
    const minSize = host.querySelector<HTMLInputElement>('input[aria-label="Min base size"]')!;
    const maxSize = host.querySelector<HTMLInputElement>('input[aria-label="Max base size"]')!;
    const minRatio = host.querySelector<HTMLElement>('[aria-label="Min scale ratio"]')!;
    const maxRatio = host.querySelector<HTMLElement>('[aria-label="Max scale ratio"]')!;
    expect(minSize.value).toBe('16');
    expect(maxSize.value).toBe('20');
    expect(minRatio.textContent).toMatch(/Perfect Fourth/);
    expect(maxRatio.textContent).toMatch(/Perfect Fourth/);
    expect(host.querySelector('[aria-label="Manual"]')?.getAttribute('aria-pressed')).toBe('false');

    const preview = host.querySelector<HTMLElement>('.framework-scale-preview')!;
    expect(preview).toBeTruthy();
    expect(preview.textContent).toContain('--text-xs');
    expect(preview.textContent).toContain('--text-m');
    expect(preview.textContent).toMatch(/Maximum/);
    expect(preview.querySelector('.framework-scale-row.is-base')).toBeTruthy();

    await pickDropdown(minRatio, 'Octave');
    // Octave on min: step xs is two steps below m, so 16 / 4 = 4px → 0.4rem
    expect(lastPreview()).toMatch(/--text-xs:\s*clamp\(0\.4rem,/);
    expect((host.querySelector<HTMLElement>('[aria-label="Max scale ratio"]')!).textContent).toMatch(/Perfect Fourth/);
  });

  test('manual mode shows min/max px inputs per step and uses those values', async () => {
    await openTypography([
      {
        ...FLUID_TYPE,
        mode: 'manual',
        steps: 'sm,md,lg',
        baseScaleIndex: 1,
        manualSizes: [
          { min: 12, max: 16 },
          { min: 16, max: 20 },
          { min: 20, max: 28 },
        ],
      },
    ], { rootFontSize: 16, minScreenWidth: 320, maxScreenWidth: 1400, isRem: true });
    expect(host.querySelector('[aria-label="Manual"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(host.querySelector('.framework-scale-preview')).toBeNull();
    const minSm = host.querySelector<HTMLInputElement>('input[aria-label="sm min"]')!;
    const maxSm = host.querySelector<HTMLInputElement>('input[aria-label="sm max"]')!;
    expect(minSm.value).toBe('12');
    expect(maxSm.value).toBe('16');
    expect(lastPreview()).toMatch(/--text-sm:\s*clamp\(0\.75rem,/);

    await typeInto(minSm, '14');
    expect(lastPreview()).toMatch(/--text-sm:\s*clamp\(0\.875rem,/);
  });

  test('switching between fluid and manual preserves the step list', async () => {
    await openTypography();
    expect(stepLabels()).toEqual(['xs', 's', 'm', 'l', 'xl', '2xl', '3xl', '4xl']);
    await click(host.querySelector('[aria-label="Manual"]'));
    expect(host.querySelector('[aria-label="Manual"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(stepLabels()).toEqual(['xs', 's', 'm', 'l', 'xl', '2xl', '3xl', '4xl']);
    expect(host.querySelector('input[aria-label="xs min"]')).toBeTruthy();
    await click(host.querySelector('[aria-label="Automatic"]'));
    expect(host.querySelector('[aria-label="Automatic"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(stepLabels()).toEqual(['xs', 's', 'm', 'l', 'xl', '2xl', '3xl', '4xl']);
    expect(host.querySelector('.framework-scale-preview')).toBeTruthy();
  });

  test('the Typography tab does not include the Preferences editor', async () => {
    await openTypography();
    expect(host.querySelector('input[aria-label="Root font size"]')).toBeNull();
    expect(host.querySelector('[aria-label="Expand Preferences"]')).toBeNull();
  });

  test('typography can add and remove extra type scales', async () => {
    await openTypography();
    await click([...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Create a type scale')));
    await expand('text-2');
    const namings = [...host.querySelectorAll<HTMLInputElement>('input[aria-label="Naming convention"]')];
    expect(namings).toHaveLength(2);
    expect(namings[1].value).toBe('text-2');
    expect(lastPreview()).toContain('--text-m:');
    expect(lastPreview()).toContain('--text-2-m:');

    await click(host.querySelector('[aria-label="Options for text-2"]'));
    await click([...document.querySelectorAll('[role="menuitem"]')].find((b) => b.textContent?.trim() === 'Delete'));
    expect(host.querySelectorAll('input[aria-label="Naming convention"]')).toHaveLength(1);
    expect(lastPreview()).not.toContain('--text-2-m:');
  });

  test('saving writes the updated typography settings to the framework files', async () => {
    await openTypography();
    const naming = host.querySelector<HTMLInputElement>('input[aria-label="Naming convention"]')!;
    await typeInto(naming, 'type');
    await click(host.querySelector('[aria-label="Save"]'));
    expect(writes).toHaveLength(1);
    const s693 = writes[0].settings;
    if (typeof s693 === 'object' && s693 !== null && 'typography' in s693 && Array.isArray((s693 as { typography: unknown }).typography)) {
      expect(((s693 as { typography: Array<{ namingConvention: string }> }).typography)[0].namingConvention).toBe('type');
    }
    expect(writes[0].css).toContain('--type-m:');
    expect(writes[0].css).not.toContain('--text-m:');
  });

  const FLUID_SPACE = {
    namingConvention: 'space',
    steps: '4xs,3xs,2xs,xs,s,m,l,xl,2xl,3xl,4xl',
    baseScaleIndex: 5,
    mode: 'fluid' as const,
    ratio: 1.333,
    minSize: 16,
    maxSize: 20,
  };

  const openSpacing = async (spacing: unknown[] = [FLUID_SPACE], preferences?: unknown) => {
    stored = {
      colors: [],
      typography: [],
      spacing,
      ...(preferences ? { preferences } : {}),
    };
    await render();
    await click(tabBtn('Spacing'));
    const s0 = spacing[0];
    const name = (typeof s0 === 'object' && s0 !== null && 'namingConvention' in s0 ? (s0 as { namingConvention?: string }).namingConvention : undefined) || 'space';
    await expand(name);
  };

  test('an empty spacing list still renders a default scale group editor', async () => {
    await openSpacing([]);
    const naming = host.querySelector<HTMLInputElement>('input[aria-label="Naming convention"]')!;
    expect(naming.value).toBe('space');
    expect(stepLabels()).toEqual(['4xs', '3xs', '2xs', 'xs', 's', 'm', 'l', 'xl', '2xl', '3xl', '4xl']);
    expect(lastPreview()).toContain('--space-m:');
  });

  test('the Spacing tab renders the scale group editor from loaded settings', async () => {
    await openSpacing();
    const naming = host.querySelector<HTMLInputElement>('input[aria-label="Naming convention"]')!;
    expect(naming).toBeTruthy();
    expect(naming.value).toBe('space');
    expect(stepLabels()).toEqual(['4xs', '3xs', '2xs', 'xs', 's', 'm', 'l', 'xl', '2xl', '3xl', '4xl']);
    expect(host.querySelector('[aria-label="Automatic"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(host.querySelector('.framework-scale-row.is-base')?.getAttribute('data-step')).toBe('m');
    expect(host.textContent).toContain('Min Size');
    expect(host.textContent).toContain('Max Size');
  });

  test('editing the spacing naming convention updates the token prefix and live preview', async () => {
    await openSpacing();
    expect(lastPreview()).toContain('--space-m:');
    const naming = host.querySelector<HTMLInputElement>('input[aria-label="Naming convention"]')!;
    await typeInto(naming, 'gap');
    expect(lastPreview()).toContain('--gap-m:');
    expect(lastPreview()).not.toContain('--space-m:');
  });

  test('renaming a space scale from the accordion title updates the prefix live', async () => {
    await openSpacing();
    const title = host.querySelector<HTMLInputElement>('input[aria-label="Space scale name"]')!;
    expect(title).toBeTruthy();
    expect(title.value).toBe('space');
    await typeInto(title, 'inset');
    expect(lastPreview()).toContain('--inset-m:');
    expect(lastPreview()).not.toContain('--space-m:');
    const naming = host.querySelector<HTMLInputElement>('input[aria-label="Naming convention"]')!;
    expect(naming.value).toBe('inset');
  });

  test('spacing steps can be added from adjacent ring positions and removed, staying in ring order', async () => {
    await openSpacing([{ ...FLUID_SPACE, steps: 'xs,s,m,l,xl' }]);
    await click(host.querySelector('[aria-label="Add step after"]'));
    expect(stepLabels()).toEqual(['xs', 's', 'm', 'l', 'xl', '2xl']);
    expect(lastPreview()).toContain('--space-2xl:');

    await click(host.querySelector('[aria-label="Add step before"]'));
    expect(stepLabels()).toEqual(['2xs', 'xs', 's', 'm', 'l', 'xl', '2xl']);
    expect(lastPreview()).toContain('--space-2xs:');
    expect(lastPreview().indexOf('--space-2xs:')).toBeLessThan(lastPreview().indexOf('--space-xs:'));

    await click(host.querySelector('[aria-label="Remove last step"]'));
    expect(stepLabels()).toEqual(['2xs', 'xs', 's', 'm', 'l', 'xl']);
    expect(lastPreview()).not.toContain('--space-2xl:');
  });

  test('changing the spacing base scale index recomputes fluid sizes around the new base step', async () => {
    await openSpacing();
    const base = host.querySelector<HTMLElement>('[aria-label="Base scale"]')!;
    expect(base).toBeTruthy();
    expect(base.textContent).toMatch(/\bm\b/);
    const before = lastPreview();
    expect(before).toMatch(/--space-m:\s*clamp\(1\.6rem,/);

    await pickDropdown(base, 's');
    const after = lastPreview();
    expect(after).toMatch(/--space-s:\s*clamp\(1\.6rem,/);
    expect(after).not.toMatch(/--space-m:\s*clamp\(1\.6rem,/);
  });

  test('spacing fluid mode shows min/max ratio pickers and a computed step preview', async () => {
    await openSpacing();
    const minSize = host.querySelector<HTMLInputElement>('input[aria-label="Min base size"]')!;
    const maxSize = host.querySelector<HTMLInputElement>('input[aria-label="Max base size"]')!;
    const minRatio = host.querySelector<HTMLElement>('[aria-label="Min scale ratio"]')!;
    const maxRatio = host.querySelector<HTMLElement>('[aria-label="Max scale ratio"]')!;
    expect(minSize.value).toBe('16');
    expect(maxSize.value).toBe('20');
    expect(minRatio.textContent).toMatch(/Perfect Fourth/);
    expect(maxRatio.textContent).toMatch(/Perfect Fourth/);
    expect(host.querySelector('[aria-label="Manual"]')?.getAttribute('aria-pressed')).toBe('false');

    const preview = host.querySelector<HTMLElement>('.framework-scale-preview')!;
    expect(preview).toBeTruthy();
    expect(preview.textContent).toContain('--space-4xs');
    expect(preview.textContent).toContain('--space-m');
    expect(preview.querySelector('.framework-scale-row.is-base')).toBeTruthy();
    expect(preview.querySelector('.framework-scale-bar')).toBeTruthy();
    expect(preview.textContent).not.toMatch(/Maximum/);

    await pickDropdown(minRatio, 'Octave');
    // Octave on min: s is one step below m, so 16 / 2 = 8px → 0.8rem
    expect(lastPreview()).toMatch(/--space-s:\s*clamp\(0\.8rem,/);
    expect((host.querySelector<HTMLElement>('[aria-label="Max scale ratio"]')!).textContent).toMatch(/Perfect Fourth/);
  });

  test('spacing manual mode shows min/max px inputs per step and uses those values', async () => {
    await openSpacing([
      {
        ...FLUID_SPACE,
        mode: 'manual',
        steps: 'sm,md,lg',
        baseScaleIndex: 1,
        manualSizes: [
          { min: 12, max: 16 },
          { min: 16, max: 20 },
          { min: 20, max: 28 },
        ],
      },
    ], { rootFontSize: 16, minScreenWidth: 320, maxScreenWidth: 1400, isRem: true });
    expect(host.querySelector('[aria-label="Manual"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(host.querySelector('.framework-scale-preview')).toBeNull();
    const minSm = host.querySelector<HTMLInputElement>('input[aria-label="sm min"]')!;
    const maxSm = host.querySelector<HTMLInputElement>('input[aria-label="sm max"]')!;
    expect(minSm.value).toBe('12');
    expect(maxSm.value).toBe('16');
    expect(lastPreview()).toMatch(/--space-sm:\s*clamp\(0\.75rem,/);

    await typeInto(minSm, '14');
    expect(lastPreview()).toMatch(/--space-sm:\s*clamp\(0\.875rem,/);
  });

  test('switching spacing between fluid and manual preserves the step list', async () => {
    await openSpacing();
    expect(stepLabels()).toEqual(['4xs', '3xs', '2xs', 'xs', 's', 'm', 'l', 'xl', '2xl', '3xl', '4xl']);
    await click(host.querySelector('[aria-label="Manual"]'));
    expect(host.querySelector('[aria-label="Manual"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(stepLabels()).toEqual(['4xs', '3xs', '2xs', 'xs', 's', 'm', 'l', 'xl', '2xl', '3xl', '4xl']);
    expect(host.querySelector('input[aria-label="4xs min"]')).toBeTruthy();
    await click(host.querySelector('[aria-label="Automatic"]'));
    expect(host.querySelector('[aria-label="Automatic"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(stepLabels()).toEqual(['4xs', '3xs', '2xs', 'xs', 's', 'm', 'l', 'xl', '2xl', '3xl', '4xl']);
    expect(host.querySelector('.framework-scale-preview')).toBeTruthy();
  });

  test('the Spacing tab does not include the Preferences editor', async () => {
    await openSpacing();
    expect(host.querySelector('input[aria-label="Root font size"]')).toBeNull();
    expect(host.querySelector('[aria-label="Expand Preferences"]')).toBeNull();
  });

  test('the Preferences tab is the single editor for root font size, screen widths, and rem/px', async () => {
    stored = {
      colors: [],
      typography: [FLUID_TYPE],
      spacing: [FLUID_SPACE],
    };
    await render();
    expect(lastPreview()).toMatch(/--text-m:\s*clamp\(1\.6rem,/);
    expect(lastPreview()).toMatch(/--space-m:\s*clamp\(1\.6rem,/);

    await click(tabBtn('Preferences'));
    expect(host.textContent).toMatch(/every type and spacing scale/i);
    expect(host.textContent).toContain('Output units');
    const root = host.querySelector<HTMLInputElement>('input[aria-label="Root font size"]')!;
    expect(root.value).toBe('10');
    await typeInto(root, '16');
    expect(lastPreview()).toMatch(/--text-m:\s*clamp\(1rem,/);
    expect(lastPreview()).toMatch(/--space-m:\s*clamp\(1rem,/);

    const minW = host.querySelector<HTMLInputElement>('input[aria-label="Min screen width"]')!;
    const maxW = host.querySelector<HTMLInputElement>('input[aria-label="Max screen width"]')!;
    expect(minW.value).toBe('320');
    expect(maxW.value).toBe('1400');
    await typeInto(minW, '400');
    expect(lastPreview()).toContain('vw');

    await click(host.querySelector('[aria-label="px"]'));
    expect(lastPreview()).toMatch(/--text-m:\s*clamp\(16px,/);
    expect(lastPreview()).toMatch(/--space-m:\s*clamp\(16px,/);
    expect(lastPreview()).not.toMatch(/--text-m:\s*clamp\(.*rem/);

    await click(tabBtn('Typography'));
    expect(host.querySelector('input[aria-label="Root font size"]')).toBeNull();
    await click(tabBtn('Preferences'));
    expect((host.querySelector<HTMLInputElement>('input[aria-label="Root font size"]')!).value).toBe('16');
  });

  test('spacing can add and remove extra space scales', async () => {
    await openSpacing();
    await click([...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Create a space scale')));
    await expand('space-2');
    const namings = [...host.querySelectorAll<HTMLInputElement>('input[aria-label="Naming convention"]')];
    expect(namings).toHaveLength(2);
    expect(namings[1].value).toBe('space-2');
    expect(lastPreview()).toContain('--space-m:');
    expect(lastPreview()).toContain('--space-2-m:');

    await click(host.querySelector('[aria-label="Options for space-2"]'));
    await click([...document.querySelectorAll('[role="menuitem"]')].find((b) => b.textContent?.trim() === 'Delete'));
    expect(host.querySelectorAll('input[aria-label="Naming convention"]')).toHaveLength(1);
    expect(lastPreview()).not.toContain('--space-2-m:');
  });

  test('saving writes the full three-family output to the framework files', async () => {
    stored = {
      colors: [{ slug: 'brand', value: '#ff00aa' }],
      typography: [FLUID_TYPE],
      spacing: [FLUID_SPACE],
    };
    await render();
    await click(tabBtn('Spacing'));
    await expand('space');
    const naming = host.querySelector<HTMLInputElement>('input[aria-label="Naming convention"]')!;
    await typeInto(naming, 'inset');
    await click(host.querySelector('[aria-label="Save"]'));
    expect(writes).toHaveLength(1);
    const s930 = writes[0].settings;
    if (typeof s930 === 'object' && s930 !== null && 'colors' in s930 && 'typography' in s930 && 'spacing' in s930) {
      const ts = s930 as { colors: Array<{ slug: string }>; typography: Array<{ namingConvention: string }>; spacing: Array<{ namingConvention: string }> };
      expect(ts.colors[0].slug).toBe('brand');
      expect(ts.typography[0].namingConvention).toBe('text');
      expect(ts.spacing[0].namingConvention).toBe('inset');
    }
    expect(writes[0].css).toContain('--brand:');
    expect(writes[0].css).toContain('--text-m:');
    expect(writes[0].css).toContain('--inset-m:');
    expect(writes[0].css.indexOf('--brand:')).toBeLessThan(writes[0].css.indexOf('--text-m:'));
    expect(writes[0].css.indexOf('--text-m:')).toBeLessThan(writes[0].css.indexOf('--inset-m:'));
    expect(writes[0].css).not.toContain('--space-m:');
  });
});

describe('framework-panel — left rail command', () => {
  test('toggleDesignSystemPanel is registered as a left-rail command', () => {
    expect(BY_ID.toggleDesignSystemPanel.label).toBe('Design System');
    expect(BY_ID.toggleDesignSystemPanel.category).toBe('leftRail');
    expect(BY_ID.toggleDesignSystemPanel.keys[0]).toBe('Alt+D');
    expect(BY_ID.toggleDataSourcesPanel.keys[0]).toBe('Alt+S');
  });

  test('the left rail offers a framework tab and the command selects it', async () => {
    vi.stubGlobal('bridge', { platform: 'darwin' });
    usePanelStore.setState({
      manager: { view: 'structure' },
      inspector: { view: null },
      designSystemEntitled: true,
    });
    const host = document.createElement('div');
    document.body.appendChild(host);
    const reactRoot = createRoot(host);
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
              designSystem: true,
            },
          },
          React.createElement(
            Panel,
            { name: 'manager', available: true },
            React.createElement(Panel.Rail, { groups: railGroups(false, true) }),
          ),
        )
      );
      await settle(0);
    });
    const buttons = [...host.querySelectorAll('[role="tab"][data-tab]')];
    expect(buttons.length).toBe(10);
    expect(buttons.map((b) => b.getAttribute('data-tab'))).toEqual([
      'structure',
      'pages', 'layouts', 'components',
      'assets', 'design-system', 'variables',
      'cms', 'data-sources',
      'history',
    ]);
    expect(buttons.map((b) => b.getAttribute('data-tab'))).not.toContain('integrations');
    expect(buttons.map((b) => b.getAttribute('data-tab'))).not.toContain('sitemap');
    // Four inter-group dividers (5 groups, no footer).
    expect(host.querySelectorAll('.rail-divider').length).toBe(4);
    const designSystemBtn = host.querySelector<HTMLElement>('[data-tab="design-system"]')!;
    await act(async () => {
      designSystemBtn.click();
    });
    expect(usePanelStore.getState().manager.view).toBe('design-system');

    await act(async () => {
      const e = new KeyboardEvent('keydown', {
        key: 'd',
        code: 'KeyD',
        altKey: true,
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(e);
    });
    // Second Alt+F toggles framework off (it was already active)
    expect(usePanelStore.getState().manager.view).toBeNull();

    await act(async () => reactRoot.unmount());
    host.remove();
    vi.unstubAllGlobals();
  });
});
