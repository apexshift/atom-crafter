// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ATTR, MSG } from '../../shared/canvasProtocol.ts';
import { applyLayerPreview } from '../../frame/layerPreview.ts';
import { LAYER_PREVIEW_OUTLINE } from '../../shared/layerPreview.ts';
import type { CanvasFrame } from '../../electron-renderer/app/canvas/canvasQuery.ts';

afterEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

function flushPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve());
    });
  });
}

describe('layer preview canvas', () => {
  test('wraps the matching Vite tag, toggles Before, and restores on clear', async () => {
    const tag = document.createElement('style');
    tag.setAttribute('data-vite-dev-id', '/proj/src/styles/site.css');
    tag.textContent = '.hero { color: red; }';
    document.head.appendChild(tag);
    applyLayerPreview({
      requestId: 1,
      face: 'after',
      wraps: [{ match: 'src/styles/site.css', layer: 'shared' }],
    });
    await flushPaint();
    await flushPaint();
    expect(tag.textContent).toContain('@layer ac.shared');
    applyLayerPreview({
      requestId: 1,
      face: 'before',
      wraps: [{ match: 'src/styles/site.css', layer: 'shared' }],
    });
    expect(tag.textContent).toBe('.hero { color: red; }');
    applyLayerPreview({ face: 'clear' });
    expect(tag.textContent).toBe('.hero { color: red; }');
  });

  test('outlines changed elements with the preview colour', async () => {
    const tag = document.createElement('style');
    tag.setAttribute('data-vite-dev-id', '/proj/src/styles/site.css');
    tag.textContent = '.hero { color: red; }';
    document.head.appendChild(tag);
    const el = document.createElement('h1');
    el.setAttribute(ATTR.path, '0');
    el.className = 'hero';
    document.body.appendChild(el);
    const posted: unknown[] = [];
    const spy = vi.spyOn(window.parent, 'postMessage').mockImplementation((message: unknown) => {
      posted.push(message);
    });
    applyLayerPreview({
      requestId: 2,
      face: 'after',
      wraps: [{ match: 'src/styles/site.css', layer: 'shared' }],
    });
    await flushPaint();
    await flushPaint();
    const result = posted.find(
      (row) => typeof row === 'object' && row !== null && Reflect.get(row, 'type') === MSG.layerPreviewResult,
    );
    expect(result).toBeTruthy();
    const outline = document.getElementById('atom-layer-preview-outline');
    expect(outline?.textContent).toContain(LAYER_PREVIEW_OUTLINE);
    spy.mockRestore();
  });

  test('unticking one of two style blocks in a file wraps only the other', async () => {
    const rel = 'src/layouts/VerifyLayout.astro';
    const scoped = document.createElement('style');
    scoped.setAttribute('data-vite-dev-id', `/proj/${rel}?astro&type=style&index=0&lang.css`);
    scoped.textContent = 'h1 { color: green; }';
    const global = document.createElement('style');
    global.setAttribute('data-vite-dev-id', `/proj/${rel}?astro&type=style&index=1&lang.css`);
    global.textContent = 'body { margin: 0; }';
    document.head.append(scoped, global);
    applyLayerPreview({
      requestId: 2,
      face: 'after',
      wraps: [{ match: `${rel}?astro&type=style&index=1&`, layer: 'shared' }],
    });
    expect(scoped.textContent).toBe('h1 { color: green; }');
    expect(global.textContent).toContain('@layer ac.shared');
    expect(global.textContent).toContain('body { margin: 0; }');
    applyLayerPreview({ face: 'clear' });
  });

  test('a page with no mapped nodes reports a visible failure', async () => {
    const posted: unknown[] = [];
    const spy = vi.spyOn(window.parent, 'postMessage').mockImplementation((message: unknown) => {
      posted.push(message);
    });
    applyLayerPreview({
      requestId: 3,
      face: 'after',
      wraps: [{ match: 'src/styles/site.css', layer: 'shared' }],
    });
    await flushPaint();
    await flushPaint();
    expect(posted).toContainEqual({ type: MSG.layerPreviewResult, requestId: 3, error: true });
    spy.mockRestore();
  });
});

describe('layer preview replay when the canvas is ready', () => {
  test('a preview posted before the frame exists is sent again when the canvas is ready', async () => {
    const { setCanvasFrame, tellLayerPreview, noteCanvasReady } = await import(
      '../../electron-renderer/app/canvas/canvasQuery.ts'
    );
    const posted: unknown[] = [];
    tellLayerPreview({ requestId: 1, face: 'after', wraps: [] });
    expect(posted).toHaveLength(0);
    const stub: CanvasFrame = {
      postMessage: (m: unknown) => {
        posted.push(m);
      },
    };
    setCanvasFrame(stub);
    noteCanvasReady();
    expect(posted).toEqual([{ type: MSG.layerPreview, requestId: 1, face: 'after', wraps: [] }]);
    tellLayerPreview({ face: 'clear' });
    setCanvasFrame(null);
  });
});
