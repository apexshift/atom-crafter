// Picking a variable in the spacing popover puts it in the field it was picked in.
// Ported from test/spacing-pick.js — uses Vitest jsdom + React + vi.mock.

import { vi } from 'vitest';

vi.mock('../src/style-panel/lib/webflow', () => ({
  streamProjectVariables: async (onAdd: (v: any) => void) => {
    onAdd({ name: 'site-margin', collection: 'Sizes', group: '', value: '2rem', binding: 'var(--site-margin)', kind: 'Size' });
    return [];
  },
}));

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { SpacingEditor } from '../src/style-panel/SpacingBox.tsx';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

describe('spacing-pick — the pick lands in the field', () => {
  let rootEl: HTMLDivElement;
  let reactRoot: ReturnType<typeof createRoot>;
  const committed: [string, string][] = [];
  const cleared: string[] = [];
  const values: Record<string, string> = {};

  const origConsoleError = console.error;

  beforeAll(async () => {
    console.error = (...args: any[]) => {
      if (typeof args[0] === 'string' && args[0].includes('flushSync was called from inside a lifecycle')) return;
      origConsoleError(...args);
    };

    rootEl = document.createElement('div');
    document.body.appendChild(rootEl);
    reactRoot = createRoot(rootEl);

    await act(async () => {
      reactRoot.render(
        React.createElement(SpacingEditor, {
          prop: 'padding-top',
          side: 'top',
          placeholder: '0',
          read: (prop: string) =>
            values[prop] != null
              ? { source: 'selected', selectedValue: { value: values[prop], important: false }, winner: { value: values[prop], important: false, selectorText: '.x' }, contributors: [], overridden: false }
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

  const field = () => rootEl.querySelector('input.embed-editor_spacing-editor') as HTMLInputElement | null;
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

  test('the popover has its field and starts empty', () => {
    check('the popover has its field', !!field(), rootEl.innerHTML.slice(0, 200));
    check('and it starts empty, with nothing set', field()?.value === '', JSON.stringify(field()?.value));
  });

  test('picking a variable writes it and shows it in the field', async () => {
    const dot = rootEl.querySelector('.embed-editor_varconnect-dot');
    check('the field offers a variable picker', !!dot, rootEl.innerHTML.slice(0, 300));

    await act(async () => {
      dot!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      dot!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await settle();

    const row = [...document.querySelectorAll('.embed-editor_varpicker-item')][0];
    check('the picker lists the variable', !!row, document.body.innerHTML.slice(-300));

    await act(async () => { row.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    await settle();

    check('picking it writes the property', committed.some(([p, v]) => p === 'padding-top' && v === 'var(--site-margin)'), JSON.stringify(committed));
    check('and the field shows it', field()?.value === 'var(--site-margin)', `the field holds ${JSON.stringify(field()?.value)} — the pick landed on the element but not in the field`);

    const shown = rootEl.querySelector('.embed-editor_varconnect-editor')?.textContent ?? '';
    check('and it is legible in the visible editor', shown.includes('site-margin'), JSON.stringify(shown));
  });

  test('closing after a pick writes nothing further', async () => {
    const before = committed.length;
    await act(async () => {
      document.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    });
    await settle();
    check('closing after a pick writes nothing further', committed.length === before, JSON.stringify(committed));
    check('and clears nothing', cleared.length === 0, JSON.stringify(cleared));
  });
});
