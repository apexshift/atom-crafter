// @vitest-environment jsdom
// Column guides: the toolbar shows the default grid and writes the project file.

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { vi } from 'vitest';
import PreviewPane from '../src/panels/PreviewPane.tsx';
import { AppModeContext } from '../src/shortcuts/appModeContext.ts';
import { DEFAULT_BREAKPOINTS } from '../shared/breakpoints.ts';
import {
  DEFAULT_COLUMN_GUIDES,
  type ColumnGuidesSettings,
} from '../shared/columnGuides.ts';
import { MSG } from '../shared/canvasProtocol.ts';
import { installIframeDismissBridge } from '../src/ui/iframeDismissBridge.ts';
import { armColumnGuideFrame, columnBand } from './helpers/columnGuideFrame.ts';
import { SHORTCUTS } from '../shared/shortcuts/registry.ts';
import { CUSTOM_VIEW_MODE } from '../src/canvas/activeBreakpoint.ts';
import { bp } from './helpers/breakpoints';

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
const overlayInfo = () => ({ label: 'h1', kind: 'element', tag: 'h1', nodeKind: 'element' });

let readValue: ColumnGuidesSettings = { ...DEFAULT_COLUMN_GUIDES };
const writes: ColumnGuidesSettings[] = [];
const bridgeCalls: string[] = [];

function makeBridge() {
  const base: Record<string, unknown> = {
    platform: 'darwin',
    closeProject: async () => ({ ok: true }),
    columnGuidesRead: async () => readValue,
    columnGuidesWrite: async (payload: ColumnGuidesSettings) => {
      writes.push(payload);
      return { ok: true };
    },
    writePage: async () => ({ ok: true }),
  };
  return new Proxy(base, {
    get(target, prop) {
      if (typeof prop === 'string' && prop in target) {
        const value = target[prop];
        if (typeof value === 'function') {
          return (...args: unknown[]) => {
            bridgeCalls.push(prop);
            return (value as (...a: unknown[]) => unknown)(...args);
          };
        }
        return value;
      }
      if (typeof prop === 'string' && prop.startsWith('on')) return () => () => {};
      return async () => null;
    },
  });
}

function Host({ props }: { props: Partial<React.ComponentProps<typeof PreviewPane>> }) {
  const noop = () => {};
  return (
    <AppModeContext.Provider value={{ preview: false, cms: false, codeDock: false, codeFullscreen: false, drilledIn: false, designSystem: false }}>
      <PreviewPane
        spacingHover={null} devUrl="http://localhost:4321" devStatus="on" devLog={[]} devDiag={null}
        pathScope="" route="/" refreshKey={0} crumbs={[]} projectPath="/proj-a"
        selPath="0" navHoverPath="1" overlayInfo={overlayInfo}
        focusPath={null} focusOcc={null} focusWhole={false}
        breakpoints={DEFAULT_BREAKPOINTS} activeBreakpoint={bp('desktop')}
        onCrumb={noop} onRefresh={noop} onRestart={noop} onSelectPath={noop} onOpenPath={noop}
        onSelectedClasses={noop} onRenderedPaths={noop} onNodeStates={noop} onNodeClasses={noop}
        onBreakpointsChange={noop} onBreakpointSetBase={noop} onBreakpointPause={noop} onBreakpointDelete={noop}
        onActiveBreakpointChange={noop}
        {...props}
      />
    </AppModeContext.Provider>
  );
}

async function render(root: Root, container: HTMLElement, props: Partial<React.ComponentProps<typeof PreviewPane>> = {}) {
  armColumnGuideFrame(container);
  await act(async () => {
    root.render(<Host props={props} />);
    await settle(30);
  });
  armColumnGuideFrame(container);
}

function guidesOf(container: HTMLElement): HTMLElement | null {
  return container.querySelector('iframe')?.contentDocument?.querySelector<HTMLElement>('[aria-label="Column guides"]') ?? null;
}

function bandColour(el: HTMLElement): string {
  return (el.style.backgroundColor || el.style.background).replace(/\s/g, '').toLowerCase();
}

function guidesButton(container: HTMLElement): HTMLButtonElement | null {
  return container.querySelector<HTMLButtonElement>('button[aria-label="Guides"]');
}

function guidesDialog(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="dialog"][aria-label="Column guide settings"]');
}

function setField(el: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  if (!setter) throw new Error('input value setter missing');
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function commitField(el: HTMLInputElement, value: string) {
  setField(el, value);
  // React's onBlur listens for focusout at the root. Native blur does not bubble.
  el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
}

describe('Column guides on the editing canvas', () => {
  let container: HTMLDivElement;
  let root: Root;
  let watch: MutationObserver;

  beforeEach(() => {
    readValue = { ...DEFAULT_COLUMN_GUIDES };
    writes.length = 0;
    bridgeCalls.length = 0;
    vi.stubGlobal('bridge', makeBridge());
    container = document.createElement('div');
    document.body.appendChild(container);
    watch = new MutationObserver(() => armColumnGuideFrame(container));
    watch.observe(container, { childList: true, subtree: true });
    root = createRoot(container);
  });

  afterEach(async () => {
    watch.disconnect();
    await act(async () => { root.unmount(); });
    container.remove();
    vi.unstubAllGlobals();
  });

  test('Guides sits before Interaction and has no accelerator', async () => {
    await render(root, container);
    const end = container.querySelector('.preview-toolbar-end');
    const labels = [...(end?.querySelectorAll('button') ?? [])].map((b) => b.getAttribute('aria-label'));
    expect(labels[0]).toBe('Guides');
    expect(labels[1]).toBe('Interaction');
    expect(SHORTCUTS.some((s) => s.id.toLowerCase().includes('guide') || s.label === 'Guides')).toBe(false);
  });

  test('an absent file leaves the grid hidden and does not write', async () => {
    await render(root, container);
    expect(guidesOf(container)).toBeNull();
    expect(writes).toEqual([]);
    expect(bridgeCalls.filter((c) => c === 'columnGuidesWrite')).toEqual([]);
  });

  test('turning Guides on draws the default grid and writes the settings file', async () => {
    await render(root, container);
    const control = container.querySelector<HTMLButtonElement>('button[aria-label="Guides"]');
    expect(control?.getAttribute('aria-pressed')).toBe('false');
    await act(async () => { control?.click(); await settle(20); });
    const grid = guidesOf(container);
    expect(grid).not.toBeNull();
    expect(grid?.style.gap).toBe('24px');
    expect(grid?.style.pointerEvents).toBe('none');
    expect(grid?.style.backgroundColor || grid?.style.background).toBe('');
    const bands = [...(grid?.children ?? [])];
    expect(bands).toHaveLength(12);
    expect(bandColour(bands[0] as HTMLElement)).toMatch(/#22d3ee|rgb\(34,211,238\)/);
    expect((bands[0] as HTMLElement).style.opacity).toBe('0.35');
    expect(container.querySelector('[aria-label="Column guides"]')).toBeNull();
    expect(grid?.ownerDocument.defaultView?.frameElement?.closest('.frame-sized')).not.toBeNull();
    expect(writes).toEqual([{ ...DEFAULT_COLUMN_GUIDES, visible: true }]);
    expect(bridgeCalls.filter((c) => c === 'writePage')).toEqual([]);
    expect(control?.getAttribute('aria-pressed')).toBe('true');
  });

  test('the grid does not replace selection or spacing', async () => {
    await render(root, container, { spacingHover: { kind: 'padding', sides: ['top'] } });
    await act(async () => {
      const frame = container.querySelector('iframe');
      if (!frame?.contentWindow) throw new Error('canvas iframe not found');
      window.dispatchEvent(new MessageEvent('message', {
        data: {
          type: MSG.rects,
          rects: { '0': [{ x: 10, y: 30, w: 80, h: 24 }] },
          spacing: { '0': [{ padding: { top: 8, right: 0, bottom: 0, left: 0 } }] },
        },
        source: frame.contentWindow,
      }));
      await settle(20);
    });
    const control = container.querySelector<HTMLButtonElement>('button[aria-label="Guides"]');
    await act(async () => { control?.click(); await settle(20); });
    expect(container.querySelector('.node-outline.sel')).not.toBeNull();
    expect(container.querySelector('.spacing-band')).not.toBeNull();
    expect(guidesOf(container)?.style.pointerEvents).toBe('none');
  });

  test('a custom width still shows the grid', async () => {
    readValue = { ...DEFAULT_COLUMN_GUIDES, visible: true };
    await render(root, container, { activeBreakpoint: CUSTOM_VIEW_MODE, projectPath: '/proj-a' });
    expect(guidesOf(container)?.children).toHaveLength(12);
  });

  test('the settings popover opens from Guides and closes on Escape', async () => {
    await render(root, container);
    expect(guidesDialog()).toBeNull();
    await act(async () => { guidesButton(container)?.click(); await settle(20); });
    expect(guidesDialog()).not.toBeNull();
    expect(guidesOf(container)).not.toBeNull();
    expect(writes).toEqual([{ ...DEFAULT_COLUMN_GUIDES, visible: true }]);
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle(20);
    });
    expect(guidesDialog()).toBeNull();
    expect(guidesOf(container)).not.toBeNull();
    expect(writes).toEqual([{ ...DEFAULT_COLUMN_GUIDES, visible: true }]);
  });

  test('Guides opens its settings without hiding the grid', async () => {
    readValue = { ...DEFAULT_COLUMN_GUIDES, visible: true };
    await render(root, container);
    await act(async () => { guidesButton(container)?.click(); await settle(20); });
    expect(guidesDialog()).not.toBeNull();
    expect(guidesOf(container)?.style.gap).toBe('24px');
    expect(writes).toEqual([]);
  });

  test('an outside press closes the settings popover', async () => {
    await render(root, container);
    await act(async () => { guidesButton(container)?.click(); await settle(20); });
    expect(guidesDialog()).not.toBeNull();
    const outside = container.querySelector<HTMLButtonElement>('button[aria-label="Interaction"]');
    await act(async () => {
      outside?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await settle(20);
    });
    expect(guidesDialog()).toBeNull();
    expect(guidesOf(container)).not.toBeNull();
  });

  test('a press in the iframe closes the settings popover', async () => {
    const uninstall = installIframeDismissBridge();
    try {
      await render(root, container);
      await act(async () => { guidesButton(container)?.click(); await settle(20); });
      expect(guidesDialog()).not.toBeNull();
      await act(async () => {
        window.dispatchEvent(new MessageEvent('message', { data: { type: MSG.clickNode } }));
        await settle(20);
      });
      expect(guidesDialog()).toBeNull();
      expect(guidesOf(container)).not.toBeNull();
    } finally {
      uninstall();
    }
  });

  test('editing gutter, colour, and opacity updates the grid and the settings file', async () => {
    await render(root, container);
    await act(async () => { guidesButton(container)?.click(); await settle(20); });
    const dialog = guidesDialog();
    const gutter = dialog?.querySelector<HTMLInputElement>('input[aria-label="Gutter"]');
    const colour = dialog?.querySelector<HTMLInputElement>('input[aria-label="Colour"]');
    const opacity = dialog?.querySelector<HTMLInputElement>('input[aria-label="Opacity"]');
    await act(async () => {
      if (gutter) setField(gutter, '1.');
      await settle(20);
    });
    expect(guidesOf(container)?.style.gap).toBe('24px');
    await act(async () => {
      if (gutter) commitField(gutter, '48px');
      if (colour) commitField(colour, '#ff00aa');
      if (opacity) setField(opacity, '0.5');
      await settle(20);
    });
    const grid = guidesOf(container);
    expect(grid?.style.gap).toBe('48px');
    expect(grid?.style.backgroundColor || grid?.style.background).toBe('');
    const band = columnBand(grid);
    expect(bandColour(band)).toMatch(/#ff00aa|rgb\(255,0,170\)/);
    expect(band.style.opacity).toBe('0.5');
    expect(writes.at(-1)).toEqual({
      ...DEFAULT_COLUMN_GUIDES,
      visible: true,
      gutter: '48px',
      colour: '#ff00aa',
      opacity: 0.5,
    });
    expect(bridgeCalls.filter((c) => c === 'writePage')).toEqual([]);
    expect(bridgeCalls.filter((c) => c !== 'columnGuidesRead' && c !== 'columnGuidesWrite')).toEqual([]);
    expect(guidesDialog()).not.toBeNull();
  });

  test('a blank gutter or an opacity outside 0 to 1 leaves the grid and the file', async () => {
    await render(root, container);
    await act(async () => { guidesButton(container)?.click(); await settle(20); });
    const dialog = guidesDialog();
    const gutter = dialog?.querySelector<HTMLInputElement>('input[aria-label="Gutter"]');
    const opacity = dialog?.querySelector<HTMLInputElement>('input[aria-label="Opacity"]');
    await act(async () => {
      if (gutter) setField(gutter, '   ');
      if (opacity) setField(opacity, '2');
      await settle(20);
    });
    expect(guidesOf(container)?.style.gap).toBe('24px');
    expect(columnBand(guidesOf(container)).style.opacity).toBe('0.35');
    expect(writes).toEqual([{ ...DEFAULT_COLUMN_GUIDES, visible: true }]);
    expect(guidesDialog()).not.toBeNull();
  });

  test('the opacity slider fades the columns', async () => {
    await render(root, container);
    await act(async () => { guidesButton(container)?.click(); await settle(20); });
    const slider = guidesDialog()?.querySelector<HTMLElement>('[role="slider"][aria-label="Opacity"]');
    await act(async () => {
      slider?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
      await settle(20);
    });
    expect(columnBand(guidesOf(container)).style.opacity).toBe('0');
    expect(writes.at(-1)?.opacity).toBe(0);
  });

  test('the Guides switch hides the grid and leaves the settings open', async () => {
    await render(root, container);
    await act(async () => { guidesButton(container)?.click(); await settle(20); });
    const toggle = guidesDialog()?.querySelector<HTMLInputElement>('input[aria-label="Guide"]');
    await act(async () => { toggle?.click(); await settle(20); });
    expect(guidesOf(container)).toBeNull();
    expect(guidesDialog()).not.toBeNull();
    expect(writes.at(-1)).toEqual({ ...DEFAULT_COLUMN_GUIDES, visible: false });
  });

  test('clicking Guides while its settings are open closes them and leaves the grid', async () => {
    await render(root, container);
    await act(async () => { guidesButton(container)?.click(); await settle(20); });
    expect(guidesDialog()).not.toBeNull();
    const button = guidesButton(container);
    await act(async () => {
      button?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      button?.click();
      await settle(20);
    });
    expect(guidesDialog()).toBeNull();
    expect(guidesOf(container)).not.toBeNull();
    expect(writes).toEqual([{ ...DEFAULT_COLUMN_GUIDES, visible: true }]);
  });

  test('the settings set columns, numbers, margin, and max width', async () => {
    await render(root, container);
    await act(async () => { guidesButton(container)?.click(); await settle(20); });
    expect(guidesOf(container)?.querySelector('.column-guides_num')?.textContent).toBe('1');
    const dialog = guidesDialog();
    const columns = dialog?.querySelector<HTMLInputElement>('input[aria-label="Columns"]');
    const margin = dialog?.querySelector<HTMLInputElement>('input[aria-label="Margin"]');
    const maxWidth = dialog?.querySelector<HTMLInputElement>('input[aria-label="Max width"]');
    const numbers = dialog?.querySelector<HTMLInputElement>('input[aria-label="Numbers"]');
    await act(async () => {
      if (columns) commitField(columns, '4');
      if (margin) commitField(margin, '16px');
      if (maxWidth) commitField(maxWidth, '800px');
      numbers?.click();
      await settle(20);
    });
    const grid = guidesOf(container);
    expect(grid?.children).toHaveLength(4);
    expect(grid?.querySelector('.column-guides_num')).toBeNull();
    expect(grid?.style.paddingInline).toBe('16px');
    expect(grid?.style.maxWidth).toBe('800px');
    expect(writes.at(-1)?.columns).toBe(4);
    expect(writes.at(-1)?.followSiteColumns).toBe(false);
    expect(writes.at(-1)?.margin).toBe('16px');
    expect(writes.at(-1)?.maxWidth).toBe('800px');
    expect(writes.at(-1)?.numbers).toBe(false);
  });

  test('switching project shows that project’s settings', async () => {
    await render(root, container, { projectPath: '/proj-a' });
    expect(guidesOf(container)).toBeNull();
    readValue = { ...DEFAULT_COLUMN_GUIDES, visible: true };
    await render(root, container, { projectPath: '/proj-b' });
    expect(guidesOf(container)?.children).toHaveLength(12);
    expect(writes).toEqual([]);
  });
});
