// DynamicPicker — the entry picker for dynamic routes, built on Select.
// Ported from test/dropdown.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import DynamicPicker from '../src/ui/DynamicPicker.jsx';

function asLoose<C extends React.ComponentType>(c: C): React.ComponentType<Record<string, unknown>> {
  if (typeof c !== 'function') throw new Error('expected component');
  return c as React.ComponentType<Record<string, unknown>>;
}

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const ids = [
  '2025/editorial-calendar-notes',
  '2025/the-cost-of-a-thousand-images',
  '2026/spring/an-mdx-post-with-components',
  '2026/spring/loaders-from-scratch',
  '2026/spring/translating-a-site-without-losing-your-mind',
  'schema-design-for-editors',
  'what-changed-in-the-content-layer',
];

describe('dynamic-picker — the entry picker for dynamic routes', () => {
  const all = (selector: string) => [...document.body.querySelectorAll(selector)];
  const find = <E extends Element = Element>(selector: string) => document.body.querySelector<E>(selector);

  test('the filter box, keyboard pick, and collection classes', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const reactRoot = createRoot(host);
    let picked: number | null = null;

    const render = (entries: string[]) =>
      act(async () => {
        reactRoot.render(
          React.createElement(asLoose(DynamicPicker), {
            entries: entries.map((label) => ({ label })),
            index: 0,
            onPick: (i: number) => { picked = i; },
          })
        );
        await settle(20);
      });

    await render(ids);
    expect(!!find('.u-select.collection'), 'the trigger reads as a generated route').toBe(true);
    expect(!!find('.u-select-button .u-select-icon svg'), 'and carries a page glyph').toBe(true);
    expect(/editorial-calendar-notes/.test(find('.u-select-button .u-select-label')?.textContent || ''), 'showing the current entry').toBe(true);

    await act(async () => {
      find<HTMLElement>('[aria-haspopup="listbox"]')?.click();
      await settle(20);
    });
    expect(!!find('.popup-surface'), 'the popup opens').toBe(true);
    expect(!!find('.popup-surface.collection'), 'purple carries into the list').toBe(true);
    expect(all('.u-select-option .u-select-icon svg').length === ids.length, ['every option has a glyph', `${all('.u-select-option .u-select-icon svg').length}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!!find('.u-select-option.is-selected .u-select-check svg'), 'the current one is ticked').toBe(true);
    expect(!!find('.u-select-search-input'), 'the list has a filter box').toBe(true);

    await act(async () => {
      const input = find<HTMLInputElement>('.u-select-search-input')!;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input, 'spring');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await settle(20);
    });
    expect(all('.u-select-option').length === 3, ['the filter narrows the list', `${all('.u-select-option').length} shown`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(all('.u-select-option').every((node) => /spring/.test(node.textContent || '')), 'to the options that match').toBe(true);

    await act(async () => {
      find('.u-select-search-input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle(20);
    });
    expect(picked === 2, ['Enter picks from the filtered list', `picked index ${picked}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!find('.popup-surface'), 'and the popup closes').toBe(true);

    await render(ids.slice(0, 3));
    await act(async () => {
      find<HTMLElement>('[aria-haspopup="listbox"]')?.click();
      await settle(20);
    });
    expect(!!find('.u-select-search-input'), 'a short list has one too').toBe(true);
    expect(all('.u-select-option .u-select-icon svg').length === 3, 'and still has its glyphs').toBe(true);

    await act(async () => reactRoot.unmount());
    host.remove();
  });
});
