// Editing what a chip is bound to, per chip.
// Ported from test/chip-edit.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { BindField } from '../../electron-renderer/features/props/PropsPanel.tsx';
const FRONTMATTER = 'const media = "(min-width: 40em)";\nconst spare = 1;\n';
const IMPORTS = "import theme from '../lib/theme.js';\n";

describe('chip-edit — per chip, in the menu', () => {
  beforeAll(() => {
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
      configurable: true,
      value: () => new DOMRect(),
    });
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true,
      value: () => ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} }),
    });
  });

  const mount = async (value: unknown) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const opened: string[] = [];
    const wrote: string[] = [];
    await act(async () => {
      function asLoose(c: unknown): React.ComponentType<Record<string, unknown>> {
        if (typeof c !== 'function') throw new Error('expected component');
        return c as React.ComponentType<Record<string, unknown>>;
      }
      root.render(
        React.createElement(asLoose(BindField), {
          value,
          placeholder: '',
          bindCtx: {},
          dataCtx: {
            frontmatter: FRONTMATTER,
            imports: IMPORTS,
            onSetFrontmatter: (code: string) => wrote.push(code),
            onOpenSymbol: (name: string) => opened.push(name),
          },
          onChange: () => {},
        })
      );
    });
    const chips = () => [...host.querySelectorAll('.expr-chip')];
    const press = async (chip: Element) => {
      await act(async () => { chip.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
    };
    const menuRows = () =>
      [...document.querySelectorAll('.bind-menu .dp-foot')].map((r) => r.textContent?.trim() ?? '');
    const clickRow = async (match: string) => {
      const row = [...document.querySelectorAll('.bind-menu .dp-foot')].find((r) => r.textContent?.includes(match));
      expect(!!row, [`the menu offers "${match}"`, `rows were ${JSON.stringify(menuRows())}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      if (!row) return false;
      await act(async () => { row.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
      return true;
    };
    return {
      host, chips, press, menuRows, clickRow, opened, wrote,
      menuOpen: () => !!document.querySelector('.bind-menu'),
      done: async () => { await act(async () => { root.unmount(); }); host.remove(); },
    };
  };

  test('two chips in one field — each opens its own answer', async () => {
    const m = await mount({ type: 'expr', value: '`${media} ${theme}`' });
    expect(m.chips().length === 2, ['both bindings draw as chips', `${m.chips().length} chips: ${m.host.textContent}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!m.host.querySelector('.attr-asset-toggle'), ['the field has no pencil beside it', m.host.innerHTML.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await m.press(m.chips()[0]);
    expect(m.menuOpen(), ['pressing a chip opens the menu', 'no menu'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(m.menuRows().some((t) => t === 'Edit media'), ['and the menu offers to edit THAT chip', JSON.stringify(m.menuRows())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await m.press(m.chips()[1]);
    expect(m.menuRows().some((t) => t === 'Open where theme is defined'), ['the second chip gets its own answer', JSON.stringify(m.menuRows())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!m.menuRows().some((t) => t.includes('media')), ['and not the first chip\'s', JSON.stringify(m.menuRows())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await m.clickRow('Open where theme');
    expect(m.opened.join(',') === 'theme', ['choosing it opens that symbol', JSON.stringify(m.opened)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!m.menuOpen(), ['and closes the menu', 'menu still open'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await m.press(m.chips()[0]);
    await m.clickRow('Edit media');
    expect(!!document.querySelector('.var-src'), ['editing a local const opens it in place', 'no inline editor'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(m.opened.join(',') === 'theme', ['and does not open a file', JSON.stringify(m.opened)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('nothing to edit — no edit row offered', async () => {
    const m = await mount({ type: 'expr', value: '`${nowhere}`' });
    await m.press(m.chips()[0]);
    expect(m.menuOpen(), 'an unfindable binding still opens the menu').toBe(true);
    expect(!m.menuRows().some((t) => t.startsWith('Edit') || t.startsWith('Open where')), ['but offers no edit row', JSON.stringify(m.menuRows())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(m.menuRows().some((t) => t.includes('Write an expression')), ['while still offering the rest of it', JSON.stringify(m.menuRows())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });
});
