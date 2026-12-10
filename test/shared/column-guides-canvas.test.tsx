// @vitest-environment jsdom
// Column guides: the toolbar shows the default grid and writes the project file.

import { createRoot, type Root } from 'react-dom/client';
import React from 'react';
import { act } from 'react';
import { vi } from 'vitest';
import { DEFAULT_COLUMN_GUIDES } from '../../shared/columnGuides.ts';
import { HASH, MSG } from '../../shared/canvasProtocol.ts';
import { installIframeDismissBridge } from '../../electron-renderer/primitives/ui/iframeDismissBridge.ts';
import { PreviewOverlays } from '../../electron-renderer/app/CanvasOverlays.tsx';
import { useWorkspaceStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';
import { armColumnGuideFrame, columnBand, setPreviewSiteColumns } from '../helpers/columnGuideFrame.ts';
import { SHORTCUTS } from '../../shared/shortcuts/registry.ts';
import { ALL_VIEW_MODE, CUSTOM_VIEW_MODE } from '../../electron-renderer/app/canvas/activeBreakpoint.ts';
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts';
import {
  bandColour,
  bridgeCalls,
  columnGuideFile,
  commitField,
  guidesButton,
  guidesDialog,
  guidesOf,
  installColumnGuideBridge,
  renderColumnGuides,
  setField,
  settle,
  tellPreviewReady,
  writes,
} from '../helpers/columnGuideCanvas.tsx';

describe('Column guides on the editing canvas', () => {
  let container: HTMLDivElement;
  let root: Root;
  let watch: MutationObserver;

  beforeEach(() => {
    columnGuideFile.read = { ...DEFAULT_COLUMN_GUIDES };
    setPreviewSiteColumns('');
    writes.length = 0;
    bridgeCalls.length = 0;
    useWorkspaceStore.setState({ interaction: false, inPreview: false, previewSrc: null });
    installColumnGuideBridge();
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
    await renderColumnGuides(root, container);
    const end = container.querySelector('.preview-toolbar-end');
    const labels = [...(end?.querySelectorAll('button') ?? [])].map((b) => b.getAttribute('aria-label'));
    expect(labels[0]).toBe('Guides');
    expect(labels[1]).toBe('Interaction');
    expect(SHORTCUTS.some((s) => s.id.toLowerCase().includes('guide') || s.label === 'Guides')).toBe(false);
  });

  test('Guides and Interaction share one shell, with a hairline between them and a gap before the size fields', async () => {
    await renderColumnGuides(root, container);
    const end = container.querySelector('.preview-toolbar-end');
    const guides = guidesButton(container);
    const interaction = container.querySelector<HTMLButtonElement>('button[aria-label="Interaction"]');
    const shell = guides?.closest('.guides-interaction');
    expect(shell).not.toBeNull();
    expect(interaction?.closest('.guides-interaction')).toBe(shell);
    expect(shell?.parentElement).toBe(end);

    const order = [...(shell?.querySelectorAll('button, [role="separator"]') ?? [])].map(
      (el) => el.getAttribute('aria-label') ?? el.getAttribute('role'),
    );
    expect(order).toEqual(['Guides', 'separator', 'Interaction']);

    const fields = end?.querySelector('.wh-fields');
    expect(fields).not.toBeNull();
    expect(shell?.contains(fields ?? null)).toBe(false);
    expect(fields?.parentElement).toBe(end);

    expect(guides?.classList.contains('is-on')).toBe(false);
    expect(interaction?.classList.contains('is-on')).toBe(false);
    await act(async () => { guides?.click(); await settle(20); });
    expect(guides?.classList.contains('is-on')).toBe(true);
    expect(interaction?.classList.contains('is-on')).toBe(false);
    expect(guidesDialog()).not.toBeNull();
    await act(async () => { interaction?.click(); await settle(20); });
    expect(guides?.classList.contains('is-on')).toBe(true);
    expect(interaction?.classList.contains('is-on')).toBe(true);
    expect(interaction?.getAttribute('aria-pressed')).toBe('true');

    await renderColumnGuides(root, container, { activeBreakpoint: ALL_VIEW_MODE });
    const allGuides = guidesButton(container);
    const allInteraction = container.querySelector<HTMLButtonElement>('button[aria-label="Interaction"]');
    expect(allGuides?.closest('.guides-interaction')).toBe(allInteraction?.closest('.guides-interaction'));
    expect(allGuides?.disabled).toBe(false);
    expect(allInteraction?.disabled).toBe(true);
    expect(container.querySelector('.preview-toolbar-end .wh-fields')).toBeNull();
  });

  test('an absent file leaves the grid hidden and does not write', async () => {
    await renderColumnGuides(root, container);
    expect(guidesOf(container)).toBeNull();
    expect(writes).toEqual([]);
    expect(bridgeCalls.filter((c) => c === 'columnGuidesWrite')).toEqual([]);
  });

  test('turning Guides on draws the default grid and writes the settings file', async () => {
    await renderColumnGuides(root, container);
    const control = container.querySelector<HTMLButtonElement>('button[aria-label="Guides"]');
    expect(control?.getAttribute('aria-pressed')).toBe('false');
    await act(async () => { control?.click(); await settle(20); });
    const grid = guidesOf(container);
    expect(grid).not.toBeNull();
    expect(grid?.style.gap).toBe('24px');
    expect(grid?.style.pointerEvents).toBe('none');
    expect(grid?.style.backgroundColor || grid?.style.background).toBe('');
    expect(grid?.children).toHaveLength(12);
    const band = columnBand(grid);
    expect(bandColour(band)).toMatch(/#22d3ee|rgb\(34,211,238\)/);
    expect(band.style.opacity).toBe('0.35');
    expect(container.querySelector('[aria-label="Column guides"]')).toBeNull();
    expect(grid?.ownerDocument.defaultView?.frameElement?.closest('.frame-sized')).not.toBeNull();
    expect(writes).toEqual([{ ...DEFAULT_COLUMN_GUIDES, visible: true }]);
    expect(bridgeCalls.filter((c) => c === 'writePage')).toEqual([]);
    expect(control?.getAttribute('aria-pressed')).toBe('true');
  });

  test('the grid does not replace selection or spacing', async () => {
    await renderColumnGuides(root, container, { spacingHover: { kind: 'padding', sides: ['top'] } });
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
    columnGuideFile.read = { ...DEFAULT_COLUMN_GUIDES, visible: true };
    await renderColumnGuides(root, container, { activeBreakpoint: CUSTOM_VIEW_MODE, projectPath: '/proj-a' });
    expect(guidesOf(container)?.children).toHaveLength(12);
  });

  test('the settings popover opens from Guides and closes on Escape', async () => {
    await renderColumnGuides(root, container);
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
    columnGuideFile.read = { ...DEFAULT_COLUMN_GUIDES, visible: true };
    await renderColumnGuides(root, container);
    await act(async () => { guidesButton(container)?.click(); await settle(20); });
    expect(guidesDialog()).not.toBeNull();
    expect(guidesOf(container)?.style.gap).toBe('24px');
    expect(writes).toEqual([]);
  });

  test('an outside press closes the settings popover', async () => {
    await renderColumnGuides(root, container);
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
      await renderColumnGuides(root, container);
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
    await renderColumnGuides(root, container);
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
    await renderColumnGuides(root, container);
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
    await renderColumnGuides(root, container);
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
    await renderColumnGuides(root, container);
    await act(async () => { guidesButton(container)?.click(); await settle(20); });
    const toggle = guidesDialog()?.querySelector<HTMLInputElement>('input[aria-label="Guide"]');
    await act(async () => { toggle?.click(); await settle(20); });
    expect(guidesOf(container)).toBeNull();
    expect(guidesDialog()).not.toBeNull();
    expect(writes.at(-1)).toEqual({ ...DEFAULT_COLUMN_GUIDES, visible: false });
  });

  test('clicking Guides while its settings are open closes them and leaves the grid', async () => {
    await renderColumnGuides(root, container);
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
    await renderColumnGuides(root, container);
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

  test('a positive --site-columns becomes the count and updates when the preview changes', async () => {
    setPreviewSiteColumns('8');
    columnGuideFile.read = { ...DEFAULT_COLUMN_GUIDES, visible: true };
    await renderColumnGuides(root, container, { selPath: null });
    expect(guidesOf(container)?.children).toHaveLength(8);
    expect(guidesOf(container)?.style.gap).toBe('24px');
    expect(writes).toEqual([]);
    setPreviewSiteColumns('  5');
    await tellPreviewReady(container);
    expect(guidesOf(container)?.children).toHaveLength(5);
    expect(writes).toEqual([]);
  });

  test('a token that is not a positive integer keeps the fallback and says so', async () => {
    columnGuideFile.read = { ...DEFAULT_COLUMN_GUIDES, visible: true, columns: 9 };
    for (const token of ['12px', '0', '1.5', '']) {
      setPreviewSiteColumns(token);
      await renderColumnGuides(root, container);
      await tellPreviewReady(container);
      expect(guidesOf(container)?.children).toHaveLength(9);
      await act(async () => { guidesButton(container)?.click(); await settle(20); });
      expect(guidesDialog()?.textContent).toContain('not a positive integer');
      expect(guidesDialog()?.querySelector<HTMLInputElement>('input[aria-label="Columns"]')?.value).toBe('9');
      await act(async () => { guidesButton(container)?.click(); await settle(20); });
    }
    expect(writes).toEqual([]);
  });

  test('typing a count stops following', async () => {
    setPreviewSiteColumns('8');
    columnGuideFile.read = { ...DEFAULT_COLUMN_GUIDES, visible: true };
    await renderColumnGuides(root, container);
    await act(async () => { guidesButton(container)?.click(); await settle(20); });
    const columns = guidesDialog()?.querySelector<HTMLInputElement>('input[aria-label="Columns"]');
    await act(async () => {
      if (columns) commitField(columns, '4');
      await settle(20);
    });
    expect(guidesOf(container)?.children).toHaveLength(4);
    expect(writes.at(-1)?.columns).toBe(4);
    expect(writes.at(-1)?.followSiteColumns).toBe(false);
    expect(guidesDialog()?.textContent).not.toContain('not a positive integer');
    setPreviewSiteColumns('3');
    await tellPreviewReady(container);
    expect(guidesOf(container)?.children).toHaveLength(4);
  });

  test('choosing follow again uses the token and keeps the typed count as the fallback', async () => {
    setPreviewSiteColumns('8');
    columnGuideFile.read = { ...DEFAULT_COLUMN_GUIDES, visible: true };
    await renderColumnGuides(root, container);
    await act(async () => { guidesButton(container)?.click(); await settle(20); });
    const columns = guidesDialog()?.querySelector<HTMLInputElement>('input[aria-label="Columns"]');
    await act(async () => {
      if (columns) commitField(columns, '4');
      await settle(20);
    });
    const follow = guidesDialog()?.querySelector<HTMLInputElement>('input[aria-label="Follow --site-columns"]');
    await act(async () => { follow?.click(); await settle(20); });
    expect(guidesOf(container)?.children).toHaveLength(8);
    expect(writes.at(-1)?.followSiteColumns).toBe(true);
    expect(writes.at(-1)?.columns).toBe(4);
    expect(writes.at(-1)?.gutter).toBe('24px');
    setPreviewSiteColumns('12px');
    await tellPreviewReady(container);
    expect(guidesOf(container)?.children).toHaveLength(4);
    expect(guidesDialog()?.textContent).toContain('not a positive integer');
    expect(writes.at(-1)?.columns).toBe(4);
  });

  test('a style remeasure updates the count, and retyping that count stops following', async () => {
    setPreviewSiteColumns('8');
    columnGuideFile.read = { ...DEFAULT_COLUMN_GUIDES, visible: true };
    await renderColumnGuides(root, container);
    setPreviewSiteColumns('6');
    await act(async () => {
      const frame = container.querySelector('iframe')?.contentWindow;
      if (!frame) throw new Error('canvas iframe not found');
      window.dispatchEvent(new MessageEvent('message', { data: { type: MSG.rects, rects: {} }, source: frame }));
      await settle(160);
    });
    expect(guidesOf(container)?.children).toHaveLength(6);
    expect(writes).toEqual([]);
    await act(async () => { guidesButton(container)?.click(); await settle(20); });
    const columns = guidesDialog()?.querySelector<HTMLInputElement>('input[aria-label="Columns"]');
    await act(async () => {
      if (columns) {
        setField(columns, '');
        commitField(columns, '6');
      }
      await settle(20);
    });
    expect(writes.at(-1)?.followSiteColumns).toBe(false);
    expect(writes.at(-1)?.columns).toBe(6);
    setPreviewSiteColumns('4');
    await tellPreviewReady(container);
    expect(guidesOf(container)?.children).toHaveLength(6);
  });

  test('All draws the same guides on every frame and the cover still takes the pointer', async () => {
    columnGuideFile.read = {
      ...DEFAULT_COLUMN_GUIDES,
      visible: true,
      columns: 8,
      gutter: '1.5rem',
      colour: '#ff00aa',
      opacity: 0.5,
    };
    await renderColumnGuides(root, container);
    expect(guidesOf(container)?.children).toHaveLength(8);
    const before = [...writes];

    await renderColumnGuides(root, container, { activeBreakpoint: ALL_VIEW_MODE });

    const frames = [...container.querySelectorAll('.canvas-frame')];
    expect(frames).toHaveLength(DEFAULT_BREAKPOINTS.length);
    const grids = frames.map((frame) =>
      frame.querySelector('iframe')?.contentDocument?.querySelector<HTMLElement>('[aria-label="Column guides"]') ?? null,
    );
    expect(grids.every((grid) => grid != null)).toBe(true);
    for (const grid of grids) {
      expect(grid?.children).toHaveLength(8);
      expect(grid?.style.gap).toBe('1.5rem');
      expect(grid?.style.pointerEvents).toBe('none');
      expect(bandColour(columnBand(grid))).toMatch(/#ff00aa|rgb\(255, 0, 170\)|rgb\(255,0,170\)/);
      expect(columnBand(grid).style.opacity).toBe('0.5');
    }
    const button = guidesButton(container);
    expect(button?.disabled).toBe(false);
    expect(button?.getAttribute('aria-pressed')).toBe('true');
    expect(writes).toEqual(before);
    await act(async () => { button?.click(); await settle(20); });
    expect(guidesDialog()).not.toBeNull();
    expect(writes).toEqual(before);

    const cover = frames[0]?.querySelector('.canvas-frame-cover');
    expect(cover).not.toBeNull();
    await act(async () => {
      cover?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 4, clientY: 4 }));
    });
    expect(container.querySelector('.canvas-view')?.classList.contains('panning')).toBe(true);
    await act(async () => {
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    });
  });

  test('switching project shows that project’s settings', async () => {
    await renderColumnGuides(root, container, { projectPath: '/proj-a' });
    expect(guidesOf(container)).toBeNull();
    columnGuideFile.read = { ...DEFAULT_COLUMN_GUIDES, visible: true };
    await renderColumnGuides(root, container, { projectPath: '/proj-b' });
    expect(guidesOf(container)?.children).toHaveLength(12);
    expect(writes).toEqual([]);
  });

  test('Interaction leaves the guides visible and they take no pointer events', async () => {
    columnGuideFile.read = { ...DEFAULT_COLUMN_GUIDES, visible: true, columns: 8, gutter: '1.5rem' };
    await renderColumnGuides(root, container);
    expect(guidesOf(container)?.children).toHaveLength(8);
    const before = [...writes];
    const reads = bridgeCalls.filter((call) => call === 'columnGuidesRead').length;

    await act(async () => {
      container.querySelector<HTMLButtonElement>('button[aria-label="Interaction"]')?.click();
      await settle(20);
    });

    const grid = guidesOf(container);
    expect(container.querySelector<HTMLButtonElement>('button[aria-label="Interaction"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(grid?.children).toHaveLength(8);
    expect(grid?.style.gap).toBe('1.5rem');
    expect(grid?.style.pointerEvents).toBe('none');
    expect(writes).toEqual(before);
    expect(bridgeCalls.filter((call) => call === 'columnGuidesRead')).toHaveLength(reads);
  });

  test('the full-site preview draws no guides and does not touch the settings file', async () => {
    columnGuideFile.read = { ...DEFAULT_COLUMN_GUIDES, visible: true, columns: 8 };
    await renderColumnGuides(root, container);
    expect(guidesOf(container)?.children).toHaveLength(8);
    const before = [...writes];
    const reads = bridgeCalls.filter((call) => call === 'columnGuidesRead').length;

    const cover = document.createElement('div');
    container.appendChild(cover);
    const coverRoot = createRoot(cover);
    const previewIframeRef = React.createRef<HTMLIFrameElement>();
    await act(async () => {
      coverRoot.render(
        <PreviewOverlays previewIframeRef={previewIframeRef} oldVersionUrl={null} exitCommitPreview={() => {}} />,
      );
    });
    await act(async () => {
      useWorkspaceStore.setState({ inPreview: true, previewSrc: 'http://localhost:4321/about' });
      await settle(20);
    });

    const preview = container.querySelector<HTMLIFrameElement>('iframe[title="Site preview (interactive)"]');
    expect(preview).not.toBeNull();
    expect(preview?.src ?? '').not.toContain(HASH.design);
    expect(preview?.contentDocument?.documentElement).not.toBeNull();
    expect(preview?.contentDocument?.querySelector('[aria-label="Column guides"]')).toBeNull();
    expect(guidesOf(container)?.children).toHaveLength(8);
    expect(writes).toEqual(before);
    expect(bridgeCalls.filter((call) => call === 'columnGuidesRead')).toHaveLength(reads);

    await act(async () => {
      useWorkspaceStore.setState({ inPreview: false, previewSrc: null });
      await settle(20);
    });
    expect(container.querySelector('iframe[title="Site preview (interactive)"]')).toBeNull();
    expect(guidesOf(container)?.children).toHaveLength(8);
    expect(writes).toEqual(before);
    expect(bridgeCalls.filter((call) => call === 'columnGuidesRead')).toHaveLength(reads);
    await act(async () => { coverRoot.unmount(); });
  });
});
