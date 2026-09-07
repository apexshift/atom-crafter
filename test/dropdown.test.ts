// The dropdown, and the entry picker built on it.
// Ported from test/dropdown.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import DynamicPicker from '../src/ui/DynamicPicker.jsx';
import Dropdown from '../src/ui/Dropdown.jsx';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};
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
    check('the trigger reads as a generated route', !!find('.dd-trigger.collection'));
    check('and carries a page glyph', !!find('.dd-trigger .dd-icon svg'));
    check('showing the current entry', /editorial-calendar-notes/.test(find('.dd-label')?.textContent || ''));

    await act(async () => {
      (find('.dd-trigger') as HTMLElement).click();
      await settle(20);
    });
    check('the popup opens', !!find('.dd-popup'));
    check('purple carries into the list', !!find('.dd-popup.collection'));
    check('every option has a glyph', all('.dd-option .dd-icon svg').length === ids.length, `${all('.dd-option .dd-icon svg').length}`);
    check('the current one is ticked', !!find('.dd-option.selected .dd-check svg'));
    check('the list has a filter box', !!find('.dd-search'));

    await act(async () => {
      const input = find('.dd-search') as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input, 'spring');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await settle(20);
    });
    check('the filter narrows the list', all('.dd-option').length === 3, `${all('.dd-option').length} shown`);
    check(
      'to the options that match',
      all('.dd-option').every((node) => /spring/.test(node.textContent || ''))
    );

    await act(async () => {
      find('.dd-search')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle(20);
    });
    check('Enter picks from the filtered list', picked === 2, `picked index ${picked}`);
    check('and the popup closes', !find('.dd-popup'));

    await render(ids.slice(0, 3));
    await act(async () => {
      (find('.dd-trigger') as HTMLElement).click();
      await settle(20);
    });
    check('a short list has one too', !!find('.dd-search'));
    check('and still has its glyphs', all('.dd-option .dd-icon svg').length === 3);

    await act(async () => reactRoot.unmount());
    host.remove();
  });

  test('hovering an option applies it once; picking it does not ask again', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root2 = createRoot(host);
    const applied: string[] = [];
    const OPTIONS = [
      { value: 'main', label: 'main' },
      { value: 'play', label: 'play' },
      { value: 'pause', label: 'pause' },
    ];
    const show = (value: string) =>
      act(async () => {
        root2.render(
          React.createElement(Dropdown as any, {
            value,
            options: OPTIONS,
            onChange: (v: string) => applied.push(v),
          })
        );
        await settle(20);
      });
    await show('main');
    await act(async () => {
      (find('.dd-trigger') as HTMLElement).click();
      await settle(20);
    });
    const option = (label: string) => all('.dd-option').find((o) => o.textContent?.trim() === label);
    const hover = (label: string) =>
      act(async () => {
        option(label)?.dispatchEvent(
          new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body })
        );
        await settle(20);
      });

    await hover('play');
    check('hovering an option applies it, so the canvas can show it', applied.join() === 'play', applied.join());

    await act(async () => {
      option('play')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(20);
    });
    check(
      'and picking the option you hovered does not ask for it again',
      applied.join() === 'play',
      applied.join()
    );
    check('the popup closes on the pick', !find('.dd-popup'), 'still open');

    await act(async () => {
      (find('.dd-trigger') as HTMLElement).click();
      await settle(20);
    });
    await act(async () => {
      option('pause')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(20);
    });
    check('a pick nobody hovered is applied', applied.join() === 'play,pause', applied.join());
    await act(async () => root2.unmount());
    host.remove();
  });
});
