// The dropdown (legacy widget) and the entry picker built on Select.
// Ported from test/dropdown.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import DynamicPicker from '../src/ui/DynamicPicker.jsx';
import Select from '../src/ui/Select.jsx';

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

describe('dropdown — the dropdown, and the entry picker built on it', () => {
  const all = (selector: string) => [...document.body.querySelectorAll(selector)];
  const find = (selector: string) => document.body.querySelector(selector);

  test('the filter box, keyboard pick, and collection classes', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const reactRoot = createRoot(host);
    let picked: number | null = null;

    const render = (entries: string[]) =>
      act(async () => {
        reactRoot.render(
          React.createElement(DynamicPicker as any, {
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
      (find('[aria-haspopup="listbox"]') as HTMLElement).click();
      await settle(20);
    });
    expect(!!find('.popup-surface'), 'the popup opens').toBe(true);
    expect(!!find('.popup-surface.collection'), 'purple carries into the list').toBe(true);
    expect(all('.u-select-option .u-select-icon svg').length === ids.length, ['every option has a glyph', `${all('.u-select-option .u-select-icon svg').length}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!!find('.u-select-option.is-selected .u-select-check svg'), 'the current one is ticked').toBe(true);
    expect(!!find('.u-select-search-input'), 'the list has a filter box').toBe(true);

    await act(async () => {
      const input = find('.u-select-search-input') as HTMLInputElement;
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
      (find('[aria-haspopup="listbox"]') as HTMLElement).click();
      await settle(20);
    });
    expect(!!find('.u-select-search-input'), 'a short list has one too').toBe(true);
    expect(all('.u-select-option .u-select-icon svg').length === 3, 'and still has its glyphs').toBe(true);

    await act(async () => reactRoot.unmount());
    host.remove();
  });

  test('Select onPreview: navigating previews; Escape reverts; Enter commits', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root2 = createRoot(host);
    const previewed: (string | null)[] = [];
    const committed: string[] = [];
    const OPTIONS = [
      { value: 'main', label: 'main' },
      { value: 'play', label: 'play' },
      { value: 'pause', label: 'pause' },
    ];
    await act(async () => {
      root2.render(
        React.createElement(Select as any, {
          value: 'main',
          options: OPTIONS,
          onChange: (v: string) => committed.push(v),
          onPreview: (v: string | null) => previewed.push(v),
        })
      );
      await settle(20);
    });

    await act(async () => {
      (find('[aria-haspopup="listbox"]') as HTMLElement).click();
      await settle(20);
    });
    expect(!!find('.popup-surface'), 'the popup opens').toBe(true);

    // ArrowDown from 'main' (index 0) to 'play' (index 1).
    await act(async () => {
      find('[role="listbox"]')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
      );
      await settle(20);
    });
    expect(previewed.at(-1) === 'play', ['moving highlight calls onPreview with the option', String(previewed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    // Escape: no pick → onPreview(null), no commit.
    await act(async () => {
      find('[role="listbox"]')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
      await settle(20);
    });
    expect(previewed.at(-1) === null, ['Escape fires onPreview(null) — the revert signal', String(previewed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(committed.length === 0, ['Escape does not commit', String(committed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!find('.popup-surface'), 'popup closed on Escape').toBe(true);

    // Open again, navigate to 'pause', pick with Enter.
    await act(async () => {
      (find('[aria-haspopup="listbox"]') as HTMLElement).click();
      await settle(20);
    });
    await act(async () => {
      find('[role="listbox"]')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
      );
      await settle(20);
    });
    await act(async () => {
      find('[role="listbox"]')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
      );
      await settle(20);
    });
    await act(async () => {
      find('[role="listbox"]')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
      );
      await settle(20);
    });
    expect(committed.at(-1) === 'pause', ['Enter commits via onChange', String(committed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!find('.popup-surface'), 'popup closes on pick').toBe(true);

    await act(async () => root2.unmount());
    host.remove();
  });
});
