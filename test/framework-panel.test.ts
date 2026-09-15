// @vitest-environment jsdom
// The Framework panel: empty-state chooser, load/save, tabs, live preview.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import FrameworkPanel from '../src/panels/FrameworkPanel.jsx';
import LeftRail from '../src/ui/LeftRail.jsx';
import { ATOM_FRAMEWORK_PRESET } from '../src/framework-engine.ts';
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
    expect(text).toContain('Load Atom Framework defaults');
    expect(text).toContain('Start from scratch');
    expect(host.querySelectorAll('button').length).toBeGreaterThanOrEqual(2);
  });

  test('Load Atom Framework defaults populates the panel with the preset and saves both files', async () => {
    stored = null;
    await render();
    const btn = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Load Atom Framework defaults')
    );
    await click(btn);
    expect(writes).toHaveLength(1);
    expect(writes[0].settings).toEqual(ATOM_FRAMEWORK_PRESET);
    expect(writes[0].css).toContain('--primary');
    expect(host.textContent).toContain('Colors');
    expect(host.textContent).toContain('Typography');
    expect(host.textContent).toContain('Spacing');
    expect(host.textContent).not.toContain('Load Atom Framework defaults');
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
    expect(host.textContent).not.toContain('Load Atom Framework defaults');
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
    expect(host.textContent).not.toContain('Load Atom Framework defaults');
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

  const typeInto = async (input: HTMLInputElement, text: string) => {
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await settle(20);
    });
  };

  const lastPreview = () => {
    const previews = posted.filter((m: any) => m?.type === 'avb:framework-preview') as Array<{ css: string }>;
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
    await render();
    const slugs = [...host.querySelectorAll('input[aria-label^="Slug"]')].map(
      (el) => (el as HTMLInputElement).value
    );
    expect(slugs).toEqual(['brand', 'ink']);
  });

  test('each token row shows a swatch, slug, category, and variant toggles', async () => {
    stored = {
      colors: [{ slug: 'brand', value: '#ff00aa', category: 'Brand', shadeCount: 3, tintCount: 2, generateTransparent: true }],
      typography: [],
      spacing: [],
    };
    await render();
    const row = host.querySelector('.framework-color-row');
    expect(row).toBeTruthy();
    expect(row!.querySelector('.u-color-swatch')).toBeTruthy();
    expect((row!.querySelector('input[aria-label^="Slug"]') as HTMLInputElement).value).toBe('brand');
    expect((row!.querySelector('input[aria-label^="Category"]') as HTMLInputElement).value).toBe('Brand');
    expect(row!.querySelector('[aria-label="Shades"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(row!.querySelector('[aria-label="Tints"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(row!.querySelector('[aria-label="Transparent steps"]')?.getAttribute('aria-pressed')).toBe('true');
  });

  test('clicking a swatch opens ColorPicker; changing the colour updates the token and live preview', async () => {
    stored = {
      colors: [{ slug: 'brand', value: '#ff00aa' }],
      typography: [],
      spacing: [],
    };
    await render();
    const swatch = host.querySelector('.u-color-swatch') as HTMLElement;
    await click(swatch);
    const picker = document.querySelector('.u-color-picker');
    expect(picker).toBeTruthy();
    const hex = document.querySelector('.u-color-picker input[aria-label="HEX"]') as HTMLInputElement;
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
    await render();
    const slug = host.querySelector('input[aria-label^="Slug"]') as HTMLInputElement;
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
    await render();
    expect(lastPreview()).not.toContain('--brand-d-1:');
    expect(lastPreview()).not.toContain('--brand-l-1:');
    expect(lastPreview()).not.toContain('--brand-10:');

    await click(host.querySelector('[aria-label="Shades"]'));
    expect(lastPreview()).toContain('--brand-d-1:');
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
    await render();
    const shadeCount = host.querySelector('input[aria-label="Shade count"]') as HTMLInputElement;
    expect(shadeCount).toBeTruthy();
    expect(host.querySelector('input[aria-label="Tint count"]')).toBeNull();
    expect(shadeCount.min).toBe('1');
    expect(shadeCount.max).toBe('12');
    expect(shadeCount.value).toBe('3');

    await typeInto(shadeCount, '5');
    expect(lastPreview()).toContain('--brand-d-5:');
    expect(lastPreview()).not.toContain('--brand-d-6:');

    await click(host.querySelector('[aria-label="Tints"]'));
    const tintCount = host.querySelector('input[aria-label="Tint count"]') as HTMLInputElement;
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
    await render();
    const add = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Add token'));
    await click(add);
    const slugs = [...host.querySelectorAll('input[aria-label^="Slug"]')].map(
      (el) => (el as HTMLInputElement).value
    );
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
    await render();
    const remove = host.querySelector('[aria-label="Delete brand"]') as HTMLElement;
    await click(remove);
    const slugs = [...host.querySelectorAll('input[aria-label^="Slug"]')].map(
      (el) => (el as HTMLInputElement).value
    );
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
    await render();
    const dt = { effectAllowed: '', setData() {}, getData: () => '' };
    const grip = host.querySelector('[aria-label="Drag to reorder"]') as HTMLElement;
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
    const slugs = [...host.querySelectorAll('input[aria-label^="Slug"]')].map(
      (el) => (el as HTMLInputElement).value
    );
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
    await render();
    const slug = host.querySelector('input[aria-label^="Slug"]') as HTMLInputElement;
    await typeInto(slug, 'accent');
    const save = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Save');
    await click(save);
    expect(writes).toHaveLength(1);
    expect((writes[0].settings as { colors: Array<{ slug: string }> }).colors[0].slug).toBe('accent');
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
    await render();
    const slugs = [...host.querySelectorAll('input[aria-label^="Slug"]')] as HTMLInputElement[];
    await typeInto(slugs[1], 'brand');
    expect(host.textContent).toMatch(/duplicate/i);
    expect(lastPreview()).toContain('--brand:');
    expect(lastPreview()).toContain('--brand-2:');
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
