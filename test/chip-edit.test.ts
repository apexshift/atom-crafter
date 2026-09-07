// Editing what a chip is bound to, per chip.
// Ported from test/chip-edit.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { BindField } from '../src/panels/PropsPanel.jsx';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

const FRONTMATTER = 'const media = "(min-width: 40em)";\nconst spare = 1;\n';
const IMPORTS = "import theme from '../lib/theme.js';\n";

describe('chip-edit — per chip, in the menu', () => {
  beforeAll(() => {
    Range.prototype.getBoundingClientRect = () =>
      ({ x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 } as DOMRect);
    Range.prototype.getClientRects = () =>
      ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} } as unknown as DOMRectList);
  });

  const mount = async (value: any) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const opened: string[] = [];
    const wrote: string[] = [];
    await act(async () => {
      root.render(
        React.createElement(BindField, {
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
      check(`the menu offers "${match}"`, !!row, `rows were ${JSON.stringify(menuRows())}`);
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
    check('both bindings draw as chips', m.chips().length === 2, `${m.chips().length} chips: ${m.host.textContent}`);
    check('the field has no pencil beside it', !m.host.querySelector('.attr-asset-toggle'), m.host.innerHTML.slice(0, 200));

    await m.press(m.chips()[0]);
    check('pressing a chip opens the menu', m.menuOpen(), 'no menu');
    check('and the menu offers to edit THAT chip', m.menuRows().some((t) => t === 'Edit media'), JSON.stringify(m.menuRows()));

    await m.press(m.chips()[1]);
    check('the second chip gets its own answer', m.menuRows().some((t) => t === 'Open where theme is defined'), JSON.stringify(m.menuRows()));
    check('and not the first chip\'s', !m.menuRows().some((t) => t.includes('media')), JSON.stringify(m.menuRows()));

    await m.clickRow('Open where theme');
    check('choosing it opens that symbol', m.opened.join(',') === 'theme', JSON.stringify(m.opened));
    check('and closes the menu', !m.menuOpen(), 'menu still open');

    await m.press(m.chips()[0]);
    await m.clickRow('Edit media');
    check('editing a local const opens it in place', !!document.querySelector('.var-src'), 'no inline editor');
    check('and does not open a file', m.opened.join(',') === 'theme', JSON.stringify(m.opened));
    await m.done();
  });

  test('nothing to edit — no edit row offered', async () => {
    const m = await mount({ type: 'expr', value: '`${nowhere}`' });
    await m.press(m.chips()[0]);
    check('an unfindable binding still opens the menu', m.menuOpen());
    check('but offers no edit row', !m.menuRows().some((t) => t.startsWith('Edit') || t.startsWith('Open where')), JSON.stringify(m.menuRows()));
    check('while still offering the rest of it', m.menuRows().some((t) => t.includes('Write an expression')), JSON.stringify(m.menuRows()));
    await m.done();
  });
});
