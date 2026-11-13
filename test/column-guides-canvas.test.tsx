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
  return (
    <AppModeContext.Provider value={{ preview: false, cms: false, codeDock: false, codeFullscreen: false, drilledIn: false, designSystem: false }}>
      <PreviewPane
        spacingHover={null}
        devUrl="http://localhost:4321"
        devStatus="on"
        devLog={[]}
        devDiag={null}
        pathScope=""
        route="/"
        refreshKey={0}
        crumbs={[]}
        onCrumb={() => {}}
        onRefresh={() => {}}
        onRestart={() => {}}
        selPath="0"
        navHoverPath="1"
        overlayInfo={overlayInfo}
        onSelectPath={() => {}}
        onOpenPath={() => {}}
        onSelectedClasses={() => {}}
        onRenderedPaths={() => {}}
        onNodeStates={() => {}}
        onNodeClasses={() => {}}
        focusPath={null}
        focusOcc={null}
        focusWhole={false}
        breakpoints={DEFAULT_BREAKPOINTS}
        onBreakpointsChange={() => {}}
        onBreakpointSetBase={() => {}}
        onBreakpointPause={() => {}}
        onBreakpointDelete={() => {}}
        activeBreakpoint={bp('desktop')}
        onActiveBreakpointChange={() => {}}
        projectPath="/proj-a"
        {...props}
      />
    </AppModeContext.Provider>
  );
}

function render(root: Root, props: Partial<React.ComponentProps<typeof PreviewPane>> = {}) {
  return act(async () => {
    root.render(<Host props={props} />);
    await settle(30);
  });
}

function guidesOf(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>('[aria-label="Column guides"]');
}

function bandColour(el: HTMLElement): string {
  return (el.style.backgroundColor || el.style.background).replace(/\s/g, '').toLowerCase();
}

describe('Column guides on the editing canvas', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    readValue = { ...DEFAULT_COLUMN_GUIDES };
    writes.length = 0;
    bridgeCalls.length = 0;
    vi.stubGlobal('bridge', makeBridge());
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    vi.unstubAllGlobals();
  });

  test('Guides sits before Interaction and has no accelerator', async () => {
    await render(root);
    const end = container.querySelector('.preview-toolbar-end');
    const labels = [...(end?.querySelectorAll('button') ?? [])].map((b) => b.getAttribute('aria-label'));
    expect(labels[0]).toBe('Guides');
    expect(labels[1]).toBe('Interaction');
    expect(SHORTCUTS.some((s) => s.id.toLowerCase().includes('guide') || s.label === 'Guides')).toBe(false);
  });

  test('an absent file leaves the grid hidden and does not write', async () => {
    await render(root);
    expect(guidesOf(container)).toBeNull();
    expect(writes).toEqual([]);
    expect(bridgeCalls.filter((c) => c === 'columnGuidesWrite')).toEqual([]);
  });

  test('turning Guides on draws the default grid and writes the settings file', async () => {
    await render(root);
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
    expect(grid?.closest('.frame-sized')).not.toBeNull();
    expect(writes).toEqual([{ ...DEFAULT_COLUMN_GUIDES, visible: true }]);
    expect(bridgeCalls.filter((c) => c === 'writePage')).toEqual([]);
    expect(control?.getAttribute('aria-pressed')).toBe('true');
  });

  test('the grid does not replace selection or spacing', async () => {
    await render(root, { spacingHover: { kind: 'padding', sides: ['top'] } });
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
    await render(root, { activeBreakpoint: CUSTOM_VIEW_MODE, projectPath: '/proj-a' });
    expect(guidesOf(container)?.children).toHaveLength(12);
  });

  test('switching project shows that project’s settings', async () => {
    await render(root, { projectPath: '/proj-a' });
    expect(guidesOf(container)).toBeNull();
    readValue = { ...DEFAULT_COLUMN_GUIDES, visible: true };
    await render(root, { projectPath: '/proj-b' });
    expect(guidesOf(container)?.children).toHaveLength(12);
    expect(writes).toEqual([]);
  });
});
