// Arrowing through the variable chooser previews on the canvas only.
// The style surface and the undo stack stay put until a real pick.

import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest';

const { catalog, writeStyleDoc } = vi.hoisted(() => ({
  catalog: [] as Array<Record<string, unknown>>,
  writeStyleDoc: vi.fn(),
}));

vi.mock('../../electron-renderer/features/style-panel/lib/embed-sources', () => ({
  streamProjectVariables: async (_reader: unknown, onAdd: (v: Record<string, unknown>) => void) => {
    for (const v of catalog) onAdd(v);
    return [];
  },
  writeStyleDoc,
}));

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import * as styleWrite from '../../electron-renderer/features/style-panel/lib/style-write';
import { resetSharedVarsCache } from '../../electron-renderer/features/style-panel/lib/shared-project-vars';
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore';
import { setCanvasFrame } from '../../electron-renderer/canvas/canvasQuery';
import { MSG } from '../../shared/canvasProtocol';
import { listenForApp } from '../../frame/inbound';
import type { UndoCommand } from '../../electron-renderer/page/history';
import VariableConnect from '../../electron-renderer/features/style-panel/VariableConnect.tsx';

const BRAND = { name: 'brand', collection: 'Colors', group: '', value: '#f00', binding: 'var(--brand)', type: 'Color' };
const INK = { name: 'ink', collection: 'Colors', group: '', value: '#00f', binding: 'var(--ink)', type: 'Color' };

function deliver(message: unknown) {
  window.dispatchEvent(new MessageEvent('message', { data: message, source: window.parent }));
}

type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent {
  if (typeof C !== 'function') throw new Error('expected component');
  return C as LooseComponent;
}

describe('variable chooser preview', () => {
  const hostUndos: string[] = [];
  let liveWrite: ReturnType<typeof vi.spyOn>;

  beforeAll(() => {
    listenForApp();
    setCanvasFrame({ postMessage: (message) => { deliver(message); } });
  });

  afterAll(() => {
    setCanvasFrame(null);
  });

  beforeEach(() => {
    catalog.splice(0, catalog.length, BRAND, INK);
    resetSharedVarsCache();
    writeStyleDoc.mockClear();
    hostUndos.length = 0;
    liveWrite = vi.spyOn(styleWrite, 'routeLiveWrite');
    useStyleStore.getState().setHostData({ selectedId: 'node' });
    useStyleStore.getState().setHostCallbacks({
      pathOf: () => '0',
      recordUndo: (cmd) => { hostUndos.push(cmd.label); },
    });
  });

  afterEach(() => {
    deliver({ type: MSG.stylePreview, path: '', prop: '', value: '' });
    document.getElementById('probe')?.remove();
    liveWrite.mockRestore();
    useStyleStore.getState().setHostData({ selectedId: null });
    useStyleStore.getState().setHostCallbacks({ pathOf: null, recordUndo: null });
  });

  function probe(): HTMLElement {
    const el = document.createElement('div');
    el.id = 'probe';
    el.setAttribute('data-atom-p', '0');
    el.style.setProperty('color', 'blue');
    document.body.appendChild(el);
    return el;
  }

  async function arrow(key: string) {
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    });
  }

  async function openChooser(host: HTMLElement) {
    const dot = host.querySelector('.embed-editor_varconnect-dot');
    expect(dot, 'the chooser has a dot').toBeTruthy();
    await act(async () => {
      dot!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      dot!.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      dot!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await act(async () => {
      await new Promise<void>((resolve) => { requestAnimationFrame(() => resolve()); });
    });
    expect(document.querySelector('.embed-editor_varpicker'), 'the chooser is open').toBeTruthy();
  }

  async function mount() {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const surface = { decl: 'color: red' };
    const history: UndoCommand[] = [];
    const picked: string[] = [];
    await act(async () => {
      root.render(
        React.createElement(
          asLoose(VariableConnect),
          {
            prop: 'color',
            code: true,
            ariaLabel: 'Color',
            onPick: (binding: string) => {
              surface.decl = `color: ${binding}`;
              history.push({
                label: 'Edit styles',
                undo() { surface.decl = 'color: red'; },
                redo() { surface.decl = `color: ${binding}`; },
              });
              picked.push(binding);
            },
          },
          React.createElement('input', { className: 'u-input', value: 'red', onChange() {} }),
        ),
      );
    });
    return {
      host,
      surface,
      history,
      picked,
      async done() {
        await act(async () => { root.unmount(); });
        host.remove();
      },
    };
  }

  function highlightedName(): string {
    return document.querySelector('.is-highlighted .embed-editor_varpicker-item-name')?.textContent ?? '';
  }

  test('arrow keys preview the highlighted variable and a second arrow replaces it', async () => {
    const el = probe();
    const { host, surface, history, picked, done } = await mount();
    await openChooser(host);
    expect(el.style.getPropertyValue('color'), 'opening the chooser leaves the committed color').toBe('blue');
    expect(history, 'opening adds no undo row').toEqual([]);
    expect(surface.decl, 'opening leaves the style surface').toBe('color: red');

    await arrow('ArrowDown');
    expect(highlightedName()).toBe('brand');
    expect(el.style.getPropertyValue('color')).toBe('var(--brand)');
    expect(el.style.getPropertyPriority('color')).toBe('important');
    expect(surface.decl).toBe('color: red');
    expect(history).toEqual([]);
    expect(picked).toEqual([]);
    expect(hostUndos).toEqual([]);
    expect(writeStyleDoc).not.toHaveBeenCalled();
    expect(liveWrite).not.toHaveBeenCalled();
    expect(host.querySelector('.embed-editor_varconnect-editor')?.textContent ?? '').not.toContain('var(--brand)');

    await arrow('ArrowDown');
    expect(highlightedName()).toBe('ink');
    expect(el.style.getPropertyValue('color')).toBe('var(--ink)');
    expect(el.style.getPropertyPriority('color')).toBe('important');
    expect(surface.decl).toBe('color: red');
    expect(history).toEqual([]);
    expect(writeStyleDoc).not.toHaveBeenCalled();
    expect(liveWrite).not.toHaveBeenCalled();
    await done();
  });

  test('hovering a row previews that variable and does not write it', async () => {
    const el = probe();
    const { host, surface, history, picked, done } = await mount();
    await openChooser(host);
    const rows = [...document.querySelectorAll('.embed-editor_varpicker-item')];
    const ink = rows.find((row) => row.textContent?.includes('ink'));
    expect(ink, 'the ink row is in the list').toBeTruthy();
    await act(async () => {
      ink!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    });
    expect(el.style.getPropertyValue('color')).toBe('var(--ink)');
    expect(el.style.getPropertyPriority('color')).toBe('important');
    expect(surface.decl).toBe('color: red');
    expect(history).toEqual([]);
    expect(picked).toEqual([]);
    expect(hostUndos).toEqual([]);
    expect(writeStyleDoc).not.toHaveBeenCalled();
    expect(liveWrite).not.toHaveBeenCalled();
    await done();
  });

  test('escape restores the committed value', async () => {
    const el = probe();
    const { host, surface, history, done } = await mount();
    await openChooser(host);
    await arrow('ArrowDown');
    expect(el.style.getPropertyValue('color')).toBe('var(--brand)');
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(document.querySelector('.embed-editor_varpicker')).toBeNull();
    expect(el.style.getPropertyValue('color')).toBe('blue');
    expect(el.style.getPropertyPriority('color')).toBe('');
    expect(surface.decl).toBe('color: red');
    expect(history).toEqual([]);
    expect(hostUndos).toEqual([]);
    await done();
  });

  test('leaving the field without a pick restores the committed value', async () => {
    const el = probe();
    const { host, surface, history, done } = await mount();
    await openChooser(host);
    await arrow('ArrowDown');
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    await act(async () => { outside.focus(); });
    expect(document.querySelector('.embed-editor_varpicker')).toBeNull();
    expect(el.style.getPropertyValue('color')).toBe('blue');
    expect(surface.decl).toBe('color: red');
    expect(history).toEqual([]);
    outside.remove();
    await done();
  });

  test('a committed pick writes the style surface once and clears the preview', async () => {
    const el = probe();
    const { host, surface, history, picked, done } = await mount();
    await openChooser(host);
    await arrow('ArrowDown');
    await arrow('ArrowDown');
    expect(el.style.getPropertyValue('color')).toBe('var(--ink)');
    const row = document.querySelector('.is-highlighted');
    expect(row, 'the highlighted variable is the one to pick').toBeTruthy();
    await act(async () => {
      row!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      row!.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      row!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(picked).toEqual(['var(--ink)']);
    expect(history.map((cmd) => cmd.label)).toEqual(['Edit styles']);
    expect(surface.decl).toBe('color: var(--ink)');
    expect(el.style.getPropertyValue('color')).toBe('blue');
    expect(el.style.getPropertyPriority('color')).toBe('');
    expect(document.querySelector('.embed-editor_varpicker')).toBeNull();
    expect(hostUndos).toEqual([]);
    expect(writeStyleDoc).not.toHaveBeenCalled();
    expect(liveWrite).not.toHaveBeenCalled();
    await done();
  });
});
