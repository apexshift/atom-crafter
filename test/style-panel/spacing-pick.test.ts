// Picking a variable in the spacing popover puts it in the field it was picked in.
// Ported from test/spacing-pick.js — uses Vitest jsdom + React + vi.mock.

import { vi } from 'vitest';

vi.mock('../../electron-renderer/features/style-panel/lib/embed-sources', () => ({
  streamProjectVariables: async (_reader: unknown, onAdd: (v: Record<string, unknown>) => void) => {
    onAdd({ name: 'site-margin', collection: 'Sizes', group: '', value: '2rem', binding: 'var(--site-margin)', kind: 'Size' });
    return [];
  },
}));

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { SpacingEditor } from '../../electron-renderer/features/style-panel/SpacingBox.tsx';

type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent { if (typeof C !== 'function') throw new Error('expected component'); return C as LooseComponent; }
describe('spacing-pick — the pick lands in the field', () => {
  let rootEl: HTMLDivElement;
  let reactRoot: ReturnType<typeof createRoot>;
  const committed: [string, string][] = [];
  const cleared: string[] = [];
  const values: Record<string, string> = {};

  const origConsoleError = console.error;

  beforeAll(async () => {
    console.error = (...args: unknown[]) => {
      if (typeof args[0] === 'string' && args[0].includes('flushSync was called from inside a lifecycle')) return;
      origConsoleError(...args);
    };

    rootEl = document.createElement('div');
    document.body.appendChild(rootEl);
    reactRoot = createRoot(rootEl);

    await act(async () => {
      reactRoot.render(
        React.createElement(asLoose(SpacingEditor), {
          prop: 'padding-top',
          side: 'top',
          placeholder: '0',
          read: (prop: string) =>
            values[prop] != null
              ? { prop, source: 'selected' as const, selectedValue: { value: values[prop], important: false }, winner: { value: values[prop], important: false, selectorText: '.x' }, contributors: [], overridden: false }
              : undefined,
          setProp: (prop: string, value: string) => { committed.push([prop, value]); values[prop] = value; },
          clearProp: (prop: string) => cleared.push(prop),
          liveSetProp: () => {},
          onSelectSelector: () => {},
          onClose: () => {},
          onSameLabelPress: () => {},
        })
      );
    });

    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  });

  afterAll(async () => {
    await act(async () => { reactRoot.unmount(); });
    rootEl.remove();
    console.error = origConsoleError;
  });

  const field = () => rootEl.querySelector<HTMLInputElement>('input.embed-editor_spacing-editor');
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

  test('the popover has its field and starts empty', () => {
    expect(!!field(), ['the popover has its field', rootEl.innerHTML.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(field()?.value === '', ['and it starts empty, with nothing set', JSON.stringify(field()?.value)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('picking a variable writes it and shows it in the field', async () => {
    const dot = rootEl.querySelector('.embed-editor_varconnect-dot');
    expect(!!dot, ['the field offers a variable picker', rootEl.innerHTML.slice(0, 300)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => {
      dot!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      dot!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await settle();

    const row = [...document.querySelectorAll('.embed-editor_varpicker-item')][0];
    expect(!!row, ['the picker lists the variable', document.body.innerHTML.slice(-300)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => { row.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    await settle();

    expect(committed.some(([p, v]) => p === 'padding-top' && v === 'var(--site-margin)'), ['picking it writes the property', JSON.stringify(committed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(field()?.value === 'var(--site-margin)', ['and the field shows it', `the field holds ${JSON.stringify(field()?.value)} — the pick landed on the element but not in the field`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const shown = rootEl.querySelector('.embed-editor_varconnect-editor')?.textContent ?? '';
    expect(shown.includes('site-margin'), ['and it is legible in the visible editor', JSON.stringify(shown)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('closing after a pick writes nothing further', async () => {
    const before = committed.length;
    await act(async () => {
      document.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    });
    await settle();
    expect(committed.length === before, ['closing after a pick writes nothing further', JSON.stringify(committed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(cleared.length === 0, ['and clears nothing', JSON.stringify(cleared)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
