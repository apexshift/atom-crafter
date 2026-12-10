// DynamicPicker — the entry picker for dynamic routes. Same button and
// searchable menu as the page switcher.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import DynamicPicker from '../../electron-renderer/primitives/ui/DynamicPicker.jsx';

function asLoose(c: unknown): React.ComponentType<Record<string, unknown>> {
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
    const button = find<HTMLButtonElement>('.route-picker.page-switch-btn.collection');
    expect(button != null, 'the trigger reads as a generated route').toBe(true);
    expect(button?.querySelector('svg') != null, 'and carries a page glyph').toBe(true);
    expect(/editorial-calendar-notes/.test(button?.querySelector('.page-switch-label')?.textContent || ''), 'showing the current entry').toBe(true);

    await act(async () => {
      button?.click();
      await settle(20);
    });
    expect(!!find('.page-menu'), 'the menu opens').toBe(true);
    expect(all('.page-menu-item.collection').length === ids.length, ['every option reads as a generated route', `${all('.page-menu-item.collection').length}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(all('.page-menu-item > svg:first-child').length === ids.length, ['every option has a glyph', `${all('.page-menu-item > svg:first-child').length}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(find('.page-menu-item.current')?.querySelectorAll('svg').length === 2, 'the current one is ticked').toBe(true);
    expect(!!find('.page-menu-search'), 'the list has a filter box').toBe(true);

    await act(async () => {
      const input = find<HTMLInputElement>('.page-menu-search')!;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input, 'spring');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await settle(20);
    });
    expect(all('.page-menu-item').length === 3, ['the filter narrows the list', `${all('.page-menu-item').length} shown`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(all('.page-menu-item').every((node) => /spring/.test(node.textContent || '')), 'to the options that match').toBe(true);

    await act(async () => {
      find('.page-menu-search')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle(20);
    });
    expect(picked === 2, ['Enter picks from the filtered list', `picked index ${picked}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!find('.page-menu'), 'and the menu closes').toBe(true);

    await render(ids.slice(0, 3));
    await act(async () => {
      find<HTMLElement>('.route-picker')?.click();
      await settle(20);
    });
    expect(!!find('.page-menu-search'), 'a short list has one too').toBe(true);
    expect(all('.page-menu-item > svg:first-child').length === 3, 'and still has its glyphs').toBe(true);

    await act(async () => reactRoot.unmount());
    host.remove();
  });
});
