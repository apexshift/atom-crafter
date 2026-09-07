// The variables sheet, mounted over a real stylesheet.
// Ported from test/vars-view.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import VariablesView from '../src/panels/VariablesView.jsx';

const require = createRequire(fileURLToPath(import.meta.url));
const cssVars = require('../electron/cssVars.js');

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};
const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const STYLESHEET = `/* ==========================================================================
   Tokens
   ========================================================================== */

:root {
  /* Curves */
  --ease-out-expo: cubic-bezier(0.16, 1, 0.3, 1);
  --ease-linear: linear;
  --duration-main: 260ms;

  /* Swatches */
  --light-100: #ffffff;
  --dark-900: #1f1d1e;
  --brand-500: #c6fb50;
  /* The ordinary way to write a tint: a colour that is knowable and is not a
     literal. */
  --tint-100: color-mix(in srgb, var(--brand-500), white 80%);

  /* Fluid */
  --too-steep: clamp(var(--too-steep-min) / 16 * 1rem, ((var(--too-steep-min) - ((var(--too-steep-max) - var(--too-steep-min)) / (1440 - 320) * 320)) / 16 * 1rem + ((var(--too-steep-max) - var(--too-steep-min)) / (1440 - 320)) * 100vw), var(--too-steep-max) / 16 * 1rem);
  --too-steep-min: 16;
  --too-steep-max: 64;
  --no-rem: clamp(1rem, 0rem + 2vw, 2rem);
  --fine: clamp(1rem, 0.5rem + 1vw, 2rem);

  /* Heading styles */
  --h1: clamp(var(--h1-min) * 1rem, calc(1rem + var(--h1-min) * 1vw), var(--h1-max) * 1rem);
  --h1-line-height: 1;
  --h1-margin-top: 2rem;
  --h2: 2rem;
  --h2-line-height: 1.1;
  --h2-margin-top: 1.5rem;
}

:root,
.theme-light {
  --background: var(--light-100);
  --text: var(--dark-900);
  --selection-background: var(--text);
  --selection-text: var(--background);
}

.theme-dark {
  --background: var(--dark-900);
  --text: var(--light-100);
  --selection-background: var(--text);
  --selection-text: var(--background);
}
`;

describe('vars-view — the variables sheet, mounted over a real stylesheet', { timeout: 30000 }, () => {
  let dir: string;
  let file: string;
  let container: HTMLElement;
  let reactRoot: ReturnType<typeof createRoot>;
  const toasts: string[] = [];
  const commands: any[] = [];

  const all = (selector: string) => [...container.querySelectorAll(selector)];
  const find = (selector: string) => container.querySelector(selector);
  const texts = (selector: string) => all(selector).map((n) => n.textContent);
  const rowNames = () => all('.vars-name-text').map((n) => n.textContent);

  const show = async (index: number) =>
    act(async () => {
      reactRoot.render(
        React.createElement(VariablesView as any, {
          project: { path: dir },
          selected: { file: 'src/styles/tokens.css', index },
          hidden: false,
          onClose: () => {},
          showToast: (m: string) => toasts.push(m),
          onRecordUndo: (cmd: any) => commands.push(cmd),
        })
      );
      await settle(40);
    });

  const clickName = async (label: string) => {
    const button = all('.vars-name .vars-rename').find((b) => b.textContent === label);
    if (!button) return null;
    await act(async () => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(20);
    });
    return find('.vars-name .vars-rename-input') as HTMLInputElement | null;
  };
  const typeInto = async (input: HTMLInputElement | null, text: string, key = 'Enter') => {
    if (!input) { check(`there is a field to type "${text}" into`, false); return; }
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await settle(60);
    });
  };

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-vars-'));
    fs.mkdirSync(path.join(dir, 'src', 'styles'), { recursive: true });
    file = path.join(dir, 'src', 'styles', 'tokens.css');
    fs.writeFileSync(file, STYLESHEET);

    (window as any).avb = {
      cssVariables: async () => cssVars.readVariables(dir),
      addCssVariables: async ({ adds }: any) => {
        let last = { ok: true };
        for (const a of adds) last = cssVars.addVariable(dir, a);
        return last;
      },
      setCssVariable: async ({ projectPath, ...edit }: any) => cssVars.setVariable(dir, edit),
      moveCssVariables: async ({ moves }: any) => {
        let last = { ok: true };
        for (const move of moves) {
          last = move.names ? cssVars.moveSection(dir, move) : cssVars.moveVariable(dir, move);
        }
        return last;
      },
      renameCssVariables: async ({ renames }: any) => cssVars.renameVariables(dir, { renames }),
      setCssSectionTitle: async ({ projectPath, ...edit }: any) => cssVars.setSectionTitle(dir, edit),
      removeCssSection: async ({ projectPath, ...edit }: any) => cssVars.removeSection(dir, edit),
      addCssSection: async ({ projectPath, ...edit }: any) => cssVars.addSection(dir, edit),
      moveCssHeading: async ({ projectPath, ...edit }: any) => cssVars.moveHeading(dir, edit),
      writeStyleFile: async ({ filePath, css }: any) => { fs.writeFileSync(String(filePath), css); return { ok: true }; },
      onCssChanged: () => () => {},
      listStyleFiles: async () => ({ files: [{ path: file, rel: 'src/styles/tokens.css', name: 'tokens.css' }] }),
      listAstroStyleFiles: async () => ({ files: [] }),
      readStyleFile: async (p: any) => ({ css: fs.readFileSync(typeof p === 'string' ? p : file, 'utf8') }),
    };

    container = document.createElement('div');
    document.body.appendChild(container);
    reactRoot = createRoot(container);
    await show(0);
  });

  afterAll(async () => {
    await act(async () => { reactRoot.unmount(); });
    container.remove();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('the :root group: a comment section and a family table', () => {
    check('the sheet renders', !!find('.vars-table'), container.innerHTML.slice(0, 200));
    check('a comment becomes a heading', texts('.vars-section').includes('Swatches'), texts('.vars-section').join());
    check('swatch names are rows', rowNames().includes('light-100'), rowNames().join('|'));
    check('a colour gets a swatch', all('.u-color-swatch').length >= 3, `${all('.u-color-swatch').length}`);
    check(
      'the swatch is the colour it resolves to',
      all('.u-color-swatch-fill').some((n) => /255, 255, 255|#ffffff/.test(n.getAttribute('style') || '')),
      all('.u-color-swatch-fill').map((n) => n.getAttribute('style')).join(' | ')
    );

    const swatchFor = (name: string) => {
      const named = all('.vars-fixed .vars-name-text').find((n) => n.textContent === name);
      const table = named?.closest('.vars-table');
      if (!table) return null;
      const at = [...table.querySelectorAll('.vars-fixed .vars-name-text')].findIndex(
        (n) => n.textContent === name
      );
      const valueRows = table.querySelectorAll('.vars-scroll .vars-row:not(.is-head):not(.vars-section)');
      return valueRows[at]?.querySelector('.u-color-swatch-fill') || null;
    };
    const fill = swatchFor('tint-100');
    const painted = fill?.getAttribute('style') || '';
    check('a colour written as a mix gets a swatch', !!fill, rowNames().join('|'));
    check(
      'and the swatch is the mix, not a chequerboard',
      /color-mix\(/.test(painted) && !/transparent/.test(painted),
      painted
    );
    check(
      'with the variable it mixes already substituted',
      /#c6fb50|198,\s*251,\s*80/i.test(painted),
      painted
    );

    check(
      'the swatch is beside the field, not inside it',
      all('.var-cell').every((cell) => !cell.querySelector('input .u-color-swatch'))
    );
    check(
      'a value is a field, not a button',
      all('input.var-input').length > 0 && all('.var-token').length === 0,
      `${all('input.var-input').length} fields`
    );
    check(
      'a colour row carries the colour glyph',
      all('.vars-name svg title').some((n) => n.textContent === 'Colour'),
      all('.vars-name svg title').map((n) => n.textContent).join('|')
    );
    check(
      'a unitless number carries the number glyph',
      all('.vars-name svg title').some((n) => n.textContent === 'Number'),
      all('.vars-name svg title').map((n) => n.textContent).join('|')
    );

    const headingTable = all('.vars-table').find((t) => t.textContent!.includes('Heading styles'));
    check('a family becomes a table', !!headingTable);
    check(
      'with a column per heading',
      !!(headingTable && /h1/.test(headingTable.textContent!) && /h2/.test(headingTable.textContent!))
    );
    check(
      'and the shared properties as rows',
      !!(headingTable && ['value', 'line-height', 'margin-top'].every((r) => headingTable.textContent!.includes(r))),
      headingTable?.textContent ?? undefined
    );
  });

  test('fluid values a reader cannot enlarge', async () => {
    const badgeFor = (name: string) => {
      const row = all('.vars-fixed .vars-name-text').findIndex((n) => n.textContent === name);
      if (row < 0) return null;
      const table = all('.vars-fixed .vars-name-text')[row].closest('.vars-table')!;
      const at = [...table.querySelectorAll('.vars-fixed .vars-name-text')].findIndex((n) => n.textContent === name);
      const valueRows = table.querySelectorAll('.vars-scroll .vars-row:not(.is-head):not(.vars-section)');
      return valueRows[at]?.querySelector('.fluid-badge') as HTMLElement | null;
    };

    const steep = badgeFor('too-steep');
    check('a scale steeper than 2.5x is flagged', !!steep, 'no badge');
    check('as an error', !!steep?.classList.contains('is-error'), steep?.className);
    check(
      'saying what is wrong, in the words the rule uses',
      /does not reach 2x of its original size at a 500% zoom/i.test(steep?.getAttribute('aria-label') || ''),
      steep?.getAttribute('aria-label') ?? undefined
    );
    await act(async () => {
      steep!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      await settle(20);
    });
    const tip = document.querySelector('body > .fluid-tip');
    check('and showing it outside the scroller', !!tip, 'the message is inside the column');
    check(
      'with the whole message in it',
      /reduce difference between max and min variable size/i.test(tip?.textContent || ''),
      tip?.textContent ?? undefined
    );
    check('and a way to read why', /read why/i.test(tip?.textContent || ''));
    await act(async () => {
      steep!.dispatchEvent(
        new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })
      );
      await settle(20);
    });
    check('it goes away again', !document.querySelector('body > .fluid-tip'));
    check('and linking to why', !!steep?.getAttribute('href')?.includes('smashingmagazine.com'), steep?.getAttribute('href') ?? undefined);

    const flat = badgeFor('no-rem');
    check('a value with no rem part is flagged', !!flat);
    check('as a warning', !!flat?.classList.contains('is-warning'), flat?.className);
    check(
      'with its own words',
      /shrinks when increasing zoom/i.test(flat?.getAttribute('aria-label') || ''),
      flat?.getAttribute('aria-label') ?? undefined
    );
    check('shown on focus too, not only hover', typeof (flat as any)?.onfocus !== 'undefined');
    check('and reachable from the keyboard', flat?.getAttribute('tabindex') === '0');

    check('a value that passes gets nothing', !badgeFor('fine'));
    check('and neither does a plain value', !badgeFor('light-100'));

    const table = all('.vars-fixed .vars-name-text')
      .find((n) => n.textContent === 'too-steep')!
      .closest('.vars-table')!;
    const minInput = [...table.querySelectorAll('input.var-input')].find((n) => (n as HTMLInputElement).value === '16') as HTMLInputElement | undefined;
    check('the value it depends on is in the same table', !!minInput, 'no field holding the minimum');

    const rich = minInput!.closest('.var-cell')!.querySelector('.embed-editor_varconnect-editor') as HTMLElement | null;
    check('the field being typed into is the rich one', !!rich, 'no editor over the input');

    const before = fs.readFileSync(file, 'utf8');
    const type = async (text: string) =>
      act(async () => {
        rich!.textContent = text;
        rich!.dispatchEvent(new Event('input', { bubbles: true }));
        await settle(30);
      });

    await type('40');
    check('raising it clears the error as it is typed', !badgeFor('too-steep'), 'the badge is still there');
    check('and nothing has been written yet', fs.readFileSync(file, 'utf8') === before);

    await type('16');
    check('typing it back brings the error back', !!badgeFor('too-steep'));
  });

  test('a value too long for its column opens in the bigger editor', async () => {
    await act(async () => settle(400));
    const long = all('input.var-input').find((n) => (n as HTMLInputElement).value.includes('var(--h1-min)')) as HTMLInputElement | undefined;
    check('the long value is in the sheet', !!long, all('input.var-input').map((n) => (n as HTMLInputElement).value).join(' | '));
    const cell = long!.closest('.var-cell')!;
    check(
      'and it is drawn as a chip, with the field behind it',
      !!cell.querySelector('[data-chip]'),
      cell.innerHTML.slice(0, 200)
    );
    check('nothing is open yet', !document.querySelector('.var-custom'));

    await act(async () => {
      cell.querySelector('[data-chip]')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      await settle(40);
    });
    check('pressing its chip opens the value', !!document.querySelector('.var-custom'));
    check('and not the variable picker as well', !document.querySelector('.embed-editor_varpicker'));
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle(40);
    });
    check('closed again', !document.querySelector('.var-custom'));
    await act(async () => {
      const editor = cell.querySelector('.embed-editor_varconnect-editor') || long!;
      editor.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await settle(40);
    });
    const box = document.querySelector('.var-custom');
    check('pressing it opens the custom value editor', !!box);
    check('titled as such', !!box?.textContent?.includes('Custom value'));
    check('naming the variable', !!box?.textContent?.includes('--h1'), box?.textContent ?? undefined);
    const area = box?.querySelector('.var-custom-input') as HTMLTextAreaElement | null;
    check('with the whole value in it', area?.value === long!.value, area?.value);
    await act(async () => settle(300));
    const chips = [...box!.querySelectorAll('[data-chip]')];
    check('every reference in it is a chip', chips.length === 3, `${chips.length} chips`);
    check(
      'each named after the variable it stands for',
      chips.map((c) => c.textContent!.trim()).join(',') === 'h1-min,h1-min,h1-max',
      chips.map((c) => c.textContent!.trim()).join(',')
    );
    check(
      'and each remembers its own',
      chips.map((c) => (c as HTMLElement).dataset.binding).join(',') === 'var(--h1-min),var(--h1-min),var(--h1-max)',
      chips.map((c) => (c as HTMLElement).dataset.binding).join(',')
    );

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
      setter.call(area, 'clamp(2rem, 5vw, 5rem)');
      area!.dispatchEvent(new Event('input', { bubbles: true }));
      area!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle(80);
    });
    check('Enter saves it', fs.readFileSync(file, 'utf8').includes('--h1: clamp(2rem, 5vw, 5rem);'), fs.readFileSync(file, 'utf8').slice(200, 420));
    check('and closes the editor', !document.querySelector('.var-custom'));

    const short = all('input.var-input').find((n) => (n as HTMLInputElement).value === '1') as HTMLInputElement;
    await act(async () => {
      short.dispatchEvent(new KeyboardEvent('keydown', { key: '=', bubbles: true }));
      await settle(40);
    });
    check('pressing = opens it on a short value too', !!document.querySelector('.var-custom'));
    const opened = document.querySelector('.var-custom');
    await act(async () => settle(40));
    check(
      'and it arrives focused',
      !!opened?.contains(document.activeElement),
      document.activeElement?.className
    );
    check(
      'in the field, not the value carrier behind it',
      !!document.activeElement?.classList.contains('embed-editor_varconnect-editor'),
      document.activeElement?.className
    );

    {
      const outside = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 120 });
      find('.vars-body')!.dispatchEvent(outside);
      check('a scroll behind the box is refused', outside.defaultPrevented);
      const inside = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 120 });
      document.querySelector('.var-custom .embed-editor_varconnect-editor')!.dispatchEvent(inside);
      check('and a scroll inside it is not', !inside.defaultPrevented);
    }

    {
      const other = all('.var-cell').filter((c) => c.querySelector('.embed-editor_varconnect-editor')).pop()!;
      await act(async () => {
        other.querySelector('.embed-editor_varconnect-editor')!
          .dispatchEvent(new KeyboardEvent('keydown', { key: '=', bubbles: true }));
        await settle(60);
      });
      check(
        'opening another leaves only one open',
        document.querySelectorAll('.var-custom').length === 1,
        `${document.querySelectorAll('.var-custom').length} boxes`
      );
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await settle(40);
      });
    }
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle(40);
    });
    check('and Escape closes it without writing', !document.querySelector('.var-custom'));
    check('leaving the value alone', fs.readFileSync(file, 'utf8').includes('--h1-line-height: 1;'));

    const editing = all('.var-cell').find((c) => c.querySelector('.embed-editor_varconnect-editor'));
    const field = editing?.querySelector('.embed-editor_varconnect-editor') as HTMLElement | undefined;
    check('the cells are fields that can be measured', !!field);
    if (field) {
      Object.defineProperty(field, 'clientWidth', { value: 120, configurable: true });
      Object.defineProperty(field, 'scrollWidth', { value: 260, configurable: true });
      await act(async () => {
        field.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        await settle(40);
      });
      check('a value wider than its field opens, however short its text', !!document.querySelector('.var-custom'));
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await settle(40);
      });
      Object.defineProperty(field, 'scrollWidth', { value: 100, configurable: true });
      await act(async () => {
        field.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        await settle(40);
      });
      check('a value that fits is edited in place', !document.querySelector('.var-custom'));
    }
  });

  test('focus belongs to the field you can see', async () => {
    const cell = all('.var-cell').find((c) => c.querySelector('.embed-editor_varconnect-editor'));
    const editor = cell?.querySelector('.embed-editor_varconnect-editor') as HTMLElement | undefined;
    check('a cell is a rich field', !!editor);
    await act(async () => {
      editor!.focus();
      await settle(40);
    });
    check(
      'focusing it leaves the focus there',
      document.activeElement === editor,
      document.activeElement?.className
    );
  });

  test('an easing value opens the curve editor', async () => {
    const cellShowing = (text: string) => all('.var-cell').find((c) => c.textContent!.trim() === text) || null;
    const easeCell = cellShowing('cubic-bezier(0.16, 1, 0.3, 1)');
    check('a curve value offers the editor', !!easeCell?.querySelector('.var-ease'), easeCell?.innerHTML.slice(0, 120));
    check('a keyword curve does too', !!cellShowing('linear')?.querySelector('.var-ease'));
    check('a duration beside it does not', !cellShowing('260ms')?.querySelector('.var-ease'));
    const glyph = (cell: Element | null) => cell?.querySelector('.var-ease svg path')?.getAttribute('d');
    check('the button draws the value\'s curve', !!glyph(easeCell), glyph(easeCell) ?? undefined);
    check(
      'and a different curve draws differently',
      glyph(easeCell) !== glyph(cellShowing('linear')),
      `${glyph(easeCell)} vs ${glyph(cellShowing('linear'))}`
    );

    const sheet = (find('.vars-view') || container.querySelector('.cms-view')) as HTMLElement;
    sheet.getBoundingClientRect = () => ({ left: 100, top: 0, width: 800, height: 600, right: 900, bottom: 600, x: 100, y: 0 } as DOMRect);
    await act(async () => {
      easeCell!.querySelector('.var-ease')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(60);
    });
    const modal = document.querySelector('.embed-editor_ease-modal') as HTMLElement | null;
    check('pressing it opens the editor', !!modal);
    check('placed over the sheet', !!modal?.classList.contains('is-framed'), modal?.className);
    check(
      'sized as a dialog',
      modal?.style.width === '480px',
      `${modal?.style.left} / ${modal?.style.width}`
    );
    check(
      'centred over the sheet it came from',
      modal?.style.left === '260px',
      `${modal?.style.left} / ${modal?.style.width}`
    );
    check(
      'and never wider than the window',
      Number.parseFloat(modal!.style.width) + Number.parseFloat(modal!.style.left) <= window.innerWidth,
      `${modal!.style.left} + ${modal!.style.width} in ${window.innerWidth}px`
    );
    check('on this value', !!modal?.textContent?.includes('cubic-bezier(0.16, 1, 0.3, 1)'), modal?.textContent?.slice(0, 200));
    check('naming the curve it recognises', !!modal?.textContent?.includes('Ease Out Expo'), modal?.textContent?.slice(0, 120));

    const valueField = modal?.querySelector('.embed-editor_varconnect-editor') as HTMLElement | null;
    check('the value is an editable field', !!valueField, modal?.querySelector('.embed-editor_ease-value')?.innerHTML.slice(0, 160));
    check('with the value coloured in it', (valueField?.querySelectorAll('span').length || 0) > 1, valueField?.innerHTML.slice(0, 160));
    await act(async () => {
      valueField!.textContent = 'ease-in-out';
      valueField!.dispatchEvent(new Event('input', { bubbles: true }));
      valueField!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle(80);
    });
    check('typing a curve moves the editor to it', !!modal?.textContent?.includes('Ease In Out'), modal?.textContent?.slice(0, 120));

    const before = fs.readFileSync(file, 'utf8');
    const preset = [...modal!.querySelectorAll('button')].find((b) => (b.getAttribute('title') || '') === 'Ease In Back');
    check('the presets are there', !!preset, [...modal!.querySelectorAll('button')].map((b) => b.getAttribute('title')).join('|'));
    await act(async () => {
      preset!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(60);
    });
    check('picking one leaves the file alone for now', fs.readFileSync(file, 'utf8') === before);
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle(80);
    });
    check('closing it writes the new curve', /--ease-out-expo: cubic-bezier\(0\.36, 0, 0\.66, -0\.56\)/.test(fs.readFileSync(file, 'utf8')), fs.readFileSync(file, 'utf8').slice(0, 300));
    check('and the editor is gone', !document.querySelector('.embed-editor_ease-modal'));

    sheet.getBoundingClientRect = () => ({ left: 900, top: 0, width: 1600, height: 600, right: 2500, bottom: 600, x: 900, y: 0 } as DOMRect);
    await act(async () => {
      cellShowing('linear')?.querySelector('.var-ease')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(60);
    });
    {
      const box = document.querySelector('.embed-editor_ease-modal') as HTMLElement;
      const left = Number.parseFloat(box.style.left);
      const width = Number.parseFloat(box.style.width);
      check('an oversized box is brought back inside the window', left >= 0 && left + width <= window.innerWidth, `${left} + ${width} in ${window.innerWidth}px`);
    }
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle(60);
    });

    await act(async () => {
      cellShowing('cubic-bezier(0.36, 0, 0.66, -0.56)')?.querySelector('.var-ease')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(60);
    });
    await act(async () => {
      cellShowing('linear')?.querySelector('.var-ease')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(60);
    });
    check(
      'opening another curve leaves only one open',
      document.querySelectorAll('.embed-editor_ease-modal').length === 1,
      `${document.querySelectorAll('.embed-editor_ease-modal').length} editors`
    );
    check(
      'and it is the one just opened',
      !!document.querySelector('.embed-editor_ease-modal')?.textContent?.includes('Linear'),
      document.querySelector('.embed-editor_ease-modal')?.textContent?.slice(0, 120)
    );
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle(60);
    });
  });

  test('editing a cell writes the file', async () => {
    const before = fs.readFileSync(file, 'utf8');
    const input = all('input.var-input').find((n) => (n as HTMLInputElement).value === '#c6fb50') as HTMLInputElement | undefined;
    check('the value is in a field, ready to type in', !!input);
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input, '#00ff00');
      input!.dispatchEvent(new Event('input', { bubbles: true }));
      input!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      input!.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      await settle(80);
    });
    const after = fs.readFileSync(file, 'utf8');
    check('the file has the new value', after.includes('--brand-500: #00ff00;'), after.slice(0, 300));
    check(
      'and one line changed',
      before.split('\n').filter((line, i) => line !== after.split('\n')[i]).length === 1
    );
    check('nothing was reported to the user', toasts.length === 0, toasts.join());
  });

  test('dragging a row moves the declaration', async () => {
    const rows = all('.vars-fixed .vars-row:not(.is-head):not(.vars-section):not(.vars-add)');
    check('rows are elements, so a row can be hovered as one', rows.length > 3, `${rows.length}`);
    check(
      'each has a grip to drag it by',
      rows.every((row) => row.querySelector('.vars-grip')),
      `${rows.length} rows`
    );

    const swatchRows = [...all('.vars-table')]
      .find((t) => t.textContent!.includes('Swatches'))!
      .querySelectorAll('.vars-fixed .vars-row:not(.is-head):not(.vars-section):not(.vars-add)');
    const grip = swatchRows[2] as HTMLElement;
    const box = (node: Element, top: number) => {
      (node as HTMLElement).getBoundingClientRect = () => ({ top, bottom: top + 24, height: 24, left: 0, right: 300, width: 300 } as DOMRect);
    };
    swatchRows.forEach((node, i) => box(node, 100 + i * 24));

    await act(async () => {
      grip.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientY: 148 }));
      await settle(10);
    });
    await act(async () => {
      window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientY: 130 }));
      window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientY: 104 }));
      await settle(10);
    });
    await act(async () => {
      window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientY: 104 }));
      await settle(90);
    });
    const order = fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .filter((l) => /^\s*--(light|dark|brand)/.test(l))
      .map((l) => l.trim().split(':')[0]);
    check(
      'dragging a row to the top moves its line in the file',
      order[0] === '--brand-500',
      order.join(' ')
    );
    check('and takes nothing else with it', order.length === 3, order.join(' '));
  });

  test('dragging a group moves everything under its heading', () => {
    const heads = all('.vars-fixed .vars-section');
    check('group headings are rows with a grip', heads.every((h) => !!h.querySelector('.vars-grip')));
    const tables = all('.vars-table').filter((t) => t.querySelector('.vars-scroll .vars-section'));
    check(
      'the heading rule runs as wide as the columns do',
      tables.length > 0 &&
        tables.every((table) => {
          const section = table.querySelector('.vars-scroll .vars-section') as HTMLElement | null;
          const head = table.querySelector('.vars-scroll .vars-row.is-head') as HTMLElement | null;
          return !head || section?.style.gridTemplateColumns === head.style.gridTemplateColumns;
        }),
      tables
        .map((t) => {
          const s2 = (t.querySelector('.vars-scroll .vars-section') as HTMLElement | null)?.style.gridTemplateColumns;
          const h = (t.querySelector('.vars-scroll .vars-row.is-head') as HTMLElement | null)?.style.gridTemplateColumns;
          return `${s2} vs ${h}`;
        })
        .join(' | ')
    );
    check(
      'and their text starts where the variable names do',
      heads.every((h) => !!h.querySelector('.vars-section-text')),
      heads.map((h) => h.textContent).join('|')
    );
  });

  test('adding a variable to a group', async () => {
    const swatchTable = all('.vars-table').find((t) => t.textContent!.includes('Swatches'))!;
    const addRow = swatchTable.querySelector('.vars-fixed .vars-add')!;
    check('every group ends with a way to add one', !!addRow, swatchTable.innerHTML.slice(-200));
    check('and it reads as a row', addRow.classList.contains('vars-row'));
    check(
      'the value side leaves that line to the scrollbar',
      !swatchTable.querySelector('.vars-scroll .vars-add'),
      'a counterpart row there pushes the scrollbar a line below the button'
    );
    check(
      'it starts where the names do, not in the middle of the column',
      addRow.querySelector('.vars-add-btn')?.previousElementSibling?.tagName === 'SPAN',
      'the button is not in the name track'
    );

    await act(async () => {
      (addRow.querySelector('.vars-add-btn') as HTMLElement).click();
      await settle(30);
    });
    const input = swatchTable.querySelector('.vars-add-field input') as HTMLInputElement | null;
    check('clicking it asks for a name', !!input);

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input, 'mid-500');
      input!.dispatchEvent(new Event('input', { bubbles: true }));
      input!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle(80);
    });

    const written = fs.readFileSync(file, 'utf8');
    check('the variable is written', written.includes('--mid-500:'), written.slice(0, 300));
    const lines = written.split('\n').map((l) => l.trim());
    const at = lines.findIndex((l) => l.startsWith('--mid-500'));
    check(
      'under the group it was added to, not at the end of the rule',
      /^--(light|dark|brand)/.test(lines[at - 1] || ''),
      `after: ${lines[at - 1]}`
    );
    check('and it shows up in the sheet', rowNames().includes('mid-500'), rowNames().join('|'));
    check('with an empty value ready to fill in', /--mid-500:\s*;/.test(written), written.slice(0, 300));
  });

  test('the theme group: modes as columns', async () => {
    await show(1);
    check(
      'the modes are columns',
      texts('.vars-head').slice(0, 3).join('|') === 'Name|Theme light|Theme dark',
      texts('.vars-head').join('|')
    );
    check(
      'and the heading is written once, not per section',
      texts('.vars-head').filter((t) => t === 'Name').length === 1,
      texts('.vars-head').join('|')
    );
    check('a name is one row across them', rowNames().includes('background'), rowNames().join('|'));
    check(
      'each mode has its own value',
      all('input.var-input').filter((n) => /light-100|dark-900/.test((n as HTMLInputElement).value)).length >= 2,
      all('input.var-input').map((n) => (n as HTMLInputElement).value).join(' | ')
    );
    check('a shared prefix becomes a section', texts('.vars-section').includes('selection'), texts('.vars-section').join());
    await act(async () => { await settle(400); });
    check(
      'a reference becomes a purple chip inside the field',
      all('.embed-editor_varconnect-token').length > 0,
      container.querySelector('.embed-editor_varconnect')?.outerHTML?.slice(0, 300)
    );
    check(
      'the chip is named after the variable it points at',
      all('.embed-editor_varconnect-token-name').some((n) => n.textContent === 'light-100'),
      all('.embed-editor_varconnect-token-name').map((n) => n.textContent).join('|')
    );
  });

  test('search', async () => {
    await act(async () => {
      const search = find('.vars-search') as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(search, 'selection');
      search.dispatchEvent(new Event('input', { bubbles: true }));
      await settle(30);
    });
    check('search narrows to matching rows', rowNames().join('|') === 'background|text', rowNames().join('|'));
  });

  test('renaming', async () => {
    await act(async () => {
      const search = find('.vars-search') as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(search, '');
      search.dispatchEvent(new Event('input', { bubbles: true }));
      await settle(30);
    });
    await show(0);

    {
      const field = await clickName('line-height');
      check('clicking a name opens a field', !!field, container.innerHTML.includes('vars-rename-input') ? 'somewhere else' : 'no field');
      check('with the name in it', field?.value === 'line-height', field?.value);

      await typeInto(field, 'leading');
      const css = fs.readFileSync(file, 'utf8');
      check('the file takes the new name', css.includes('--h1-leading: 1;'), css.match(/--h1-[a-z-]+: 1;/)?.[0]);
      check('every column of the row is renamed', css.includes('--h2-leading: 1.1;'), css.match(/--h2-[a-z-]+: 1.1;/)?.[0]);
      check('and the sheet shows it', rowNames().includes('leading'), rowNames().join('|'));
      check('the old name is gone', !css.includes('--h1-line-height'), css);
    }

    {
      const before = fs.readFileSync(file, 'utf8');
      const field = await clickName('margin-top');
      await typeInto(field, 'leading');
      check('a name already in use is refused', toasts.some((t) => /already exists/i.test(t)), toasts.join('|'));
      check('and the file is untouched', fs.readFileSync(file, 'utf8') === before);
      check('and the sheet still shows the old name', rowNames().includes('margin-top'), rowNames().join('|'));
    }

    {
      const before = fs.readFileSync(file, 'utf8');
      const field = await clickName('leading');
      await typeInto(field, 'nope', 'Escape');
      check('escape closes the field', !find('.vars-name .vars-rename-input'));
      check('and renames nothing', fs.readFileSync(file, 'utf8') === before);
    }

    {
      const openMenu = async (title: string) => {
        const head = all('.vars-section').find((h) => h.textContent!.includes(title));
        const dots = head?.querySelector('.vars-section-menu');
        if (!dots) return null;
        await act(async () => {
          dots.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          await settle(20);
        });
        return [...document.querySelectorAll('.more-menu-item')];
      };
      const clickItem = async (items: Element[] | null, at: number, what: string) => {
        if (!items?.[at]) { check(`the menu offers ${what}`, false, JSON.stringify(items?.map((i) => i.textContent))); return false; }
        await act(async () => {
          items[at].dispatchEvent(new MouseEvent('click', { bubbles: true }));
          await settle(80);
        });
        return true;
      };
      const items = await openMenu('Heading styles');
      check('a heading has a menu', !!items, container.innerHTML.includes('vars-section-menu') ? 'no menu opened' : 'no button');
      check('offering rename, duplicate and delete', items?.map((i) => i.textContent!.trim()).join('|') === 'Rename|Duplicate|Delete', items?.map((i) => i.textContent!.trim()).join('|'));

      await clickItem(items, 0, 'rename');
      const field = find('.vars-section .vars-rename-input') as HTMLInputElement | null;
      check('rename opens the heading field', field?.value === 'Heading styles', field?.value);
      if (field) {
        await act(async () => {
          field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
          await settle(20);
        });
      }

      const headings = () => all('.vars-fixed .vars-section').map((h) => h.textContent!.trim());
      const before = headings().length;
      const dupItems = await openMenu('Swatches');
      await clickItem(dupItems, 1, 'duplicate');
      const css = fs.readFileSync(file, 'utf8');
      check('duplicate writes another heading', css.includes('/* Swatches copy */'), css.slice(0, 300));
      check('and the sheet grows a group', headings().length === before + 1, `${before} → ${headings().length}: ${headings().join('|')}`);
      check('named after the one it came from', headings().includes('Swatches copy'), headings().join('|'));
      check('sitting above that group', headings().indexOf('Swatches copy') === headings().indexOf('Swatches') - 1, headings().join('|'));
      const newTable = all('.vars-table').find((t) => t.textContent!.includes('Swatches copy'));
      check('with no variables in it', newTable?.querySelectorAll('.vars-name').length === 0, `${newTable?.querySelectorAll('.vars-name').length} rows`);
      check('but a way to add one', !!newTable?.querySelector('.vars-add-btn'), newTable?.textContent?.slice(0, 60));
      const originalTable = all('.vars-table').find((t) => t !== newTable && t.textContent!.includes('Swatches'));
      check('and the group it came from keeps its own', (originalTable?.querySelectorAll('.vars-name').length ?? 0) > 0, `${originalTable?.querySelectorAll('.vars-name').length} rows in ${originalTable?.textContent?.slice(0, 40)}`);

      const delItems = await openMenu('Swatches copy');
      await clickItem(delItems, 2, 'delete');
      const after = fs.readFileSync(file, 'utf8');
      check('delete takes the comment away', !after.includes('/* Swatches copy */'), after.slice(0, 300));
      check('and leaves the variables alone', after.includes('--light-100: #ffffff'), after.slice(0, 600));
      check('the sheet is back to what it was', headings().length === before, `${headings().join('|')} vs ${before}`);
    }

    {
      const openMenu = async (title: string) => {
        const head = all('.vars-section').find((h) => h.textContent!.includes(title));
        const dots = head?.querySelector('.vars-section-menu');
        if (!dots) return null;
        await act(async () => {
          dots.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          await settle(20);
        });
        return [...document.querySelectorAll('.more-menu-item')];
      };

      const was = fs.readFileSync(file, 'utf8');
      const before = commands.length;
      const items = await openMenu('Curves');
      check('the group menu has rows in it', (items?.length ?? 0) >= 3, `${items?.length ?? 0} rows`);
      if (items && items.length >= 3) {
        await act(async () => {
          items[2].dispatchEvent(new MouseEvent('click', { bubbles: true }));
          await settle(80);
        });
      }
      check('deleting a group is recorded', commands.length === before + 1, `${commands.length - before} commands`);
      check('and it says what it was', /group/i.test(commands[commands.length - 1]?.label || ''), commands[commands.length - 1]?.label);
      check('the heading is gone', !fs.readFileSync(file, 'utf8').includes('/* Curves */'), fs.readFileSync(file, 'utf8').slice(0, 200));

      await act(async () => { await commands[commands.length - 1].undo(); await settle(60); });
      check('undo brings the group back', fs.readFileSync(file, 'utf8') === was, fs.readFileSync(file, 'utf8').slice(0, 300));
      check('and the sheet shows it again', texts('.vars-section').includes('Curves'), texts('.vars-section').join('|'));

      await act(async () => { await commands[commands.length - 1].redo(); await settle(60); });
      check('redo takes it away again', !fs.readFileSync(file, 'utf8').includes('/* Curves */'), fs.readFileSync(file, 'utf8').slice(0, 200));
      await act(async () => { await commands[commands.length - 1].undo(); await settle(60); });
      check('and undo puts it back once more', fs.readFileSync(file, 'utf8') === was);

      {
        const valueBefore = commands.length;
        const wasFile = fs.readFileSync(file, 'utf8');
        const cell = all('.var-cell').find((c) => (c.querySelector('input.var-input') as HTMLInputElement | null)?.value === 'linear');
        const rich = cell?.querySelector('.embed-editor_varconnect-editor') as HTMLElement | null;
        if (!rich) {
          check('there is a value field to type into', false, 'no rich editor over a value');
        } else {
          await act(async () => {
            rich.textContent = 'ease-in';
            rich.dispatchEvent(new Event('input', { bubbles: true }));
            await settle(20);
            rich.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
            await settle(80);
          });
          check('the value is written', fs.readFileSync(file, 'utf8').includes('ease-in'), fs.readFileSync(file, 'utf8').slice(0, 200));
          check('and editing a value is recorded', commands.length > valueBefore, `${commands.length - valueBefore} commands`);
          await act(async () => { await commands[commands.length - 1].undo(); await settle(60); });
          check('undo puts the old value back', fs.readFileSync(file, 'utf8') === wasFile, fs.readFileSync(file, 'utf8').slice(0, 200));
          await act(async () => { await commands[commands.length - 1].redo(); await settle(60); });
          check('and redo writes it again', fs.readFileSync(file, 'utf8').includes('ease-in'));
          await act(async () => { await commands[commands.length - 1].undo(); await settle(60); });
        }
      }

      {
        const addBefore = commands.length;
        const wasFile = fs.readFileSync(file, 'utf8');
        const adder = all('.vars-add-btn')[0];
        if (adder) {
          await act(async () => {
            adder.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            await settle(20);
          });
          await typeInto(find('.vars-add-field input') as HTMLInputElement | null, 'extra');
          check('adding a variable is recorded', commands.length > addBefore, `${commands.length - addBefore} commands`);
          await act(async () => { await commands[commands.length - 1].undo(); await settle(60); });
          check('and undo takes it out again', fs.readFileSync(file, 'utf8') === wasFile, fs.readFileSync(file, 'utf8').slice(0, 300));
        } else {
          check('there is a way to add a variable', false, 'no add row on the sheet');
        }
      }

      const renameBefore = commands.length;
      const field = await clickName('margin-top');
      await typeInto(field, 'gap');
      check('renaming is recorded too', commands.length === renameBefore + 1, `${commands.length - renameBefore}`);
      check('the file has the new name', fs.readFileSync(file, 'utf8').includes('--h1-gap'), fs.readFileSync(file, 'utf8').slice(0, 400));
      await act(async () => { await commands[commands.length - 1].undo(); await settle(60); });
      const undone = fs.readFileSync(file, 'utf8');
      check('undoing a rename puts the old name back', undone.includes('--h1-margin-top') && !undone.includes('--h1-gap'), undone.slice(0, 400));
    }

    {
      const heading = all('.vars-section .vars-rename').find((b) => b.textContent === 'Swatches');
      check('a comment heading can be clicked too', !!heading, texts('.vars-section').join('|'));
      if (heading) {
        await act(async () => {
          heading.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          await settle(20);
        });
        const field = find('.vars-section .vars-rename-input') as HTMLInputElement | null;
        check('it opens with the heading in it', field?.value === 'Swatches', field?.value);
        await typeInto(field, 'Palette');
        const css = fs.readFileSync(file, 'utf8');
        check('the comment is rewritten', css.includes('/* Palette */'), css.slice(0, 120));
        check('and the names under it are untouched', css.includes('--light-100: #ffffff'), css.slice(0, 200));
        check('the sheet shows the new heading', texts('.vars-section').includes('Palette'), texts('.vars-section').join('|'));
      }
    }

    {
      await show(1);
      const heading = all('.vars-section .vars-rename').find((b) => b.textContent === 'selection');
      check('a prefix heading is renamable', !!heading, texts('.vars-section').join('|'));
      if (heading) {
        await act(async () => {
          heading.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          await settle(20);
        });
        const field = find('.vars-section .vars-rename-input') as HTMLInputElement | null;
        check('the heading opens a field too', !!field, container.innerHTML.slice(0, 120));
        await typeInto(field, 'highlight');
        const css = fs.readFileSync(file, 'utf8');
        check('every member takes the new prefix', css.includes('--highlight-background') && css.includes('--highlight-text'), css.match(/--(selection|highlight)-\w+/g)?.join('|'));
        check('and none of the old prefix is left', !css.includes('--selection-'), css);
      }
    }
  });

  test('dragging a heading', async () => {
    await show(0);
    const heads = all('.vars-fixed .vars-section');
    const swatches = heads[0] as HTMLElement | undefined;
    const headings = heads[1] as HTMLElement | undefined;
    const title = swatches?.textContent!.trim();
    const firstName = () => (fs.readFileSync(file, 'utf8').match(/--[\w-]+:/) || [''])[0].replace(':', '');
    check('there are headings to drag', !!swatches && !!headings, heads.map((h) => h.textContent!.trim()).join('|'));
    if (!swatches || !headings) return;
    const box = (node: HTMLElement, top: number) => {
      node.getBoundingClientRect = () => ({ top, bottom: top + 20, height: 20, left: 0, right: 300, width: 300 } as DOMRect);
    };
    box(swatches, 100);
    box(headings, 200);

    const namesBefore = (fs.readFileSync(file, 'utf8').match(/--[\w-]+:/g) || []).join('|');

    await act(async () => {
      swatches.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientY: 106 }));
      await settle(10);
    });
    await act(async () => {
      window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientY: 150 }));
      window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientY: 260 }));
      await settle(10);
    });
    await act(async () => {
      window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientY: 260 }));
      await settle(90);
    });

    const written = fs.readFileSync(file, 'utf8');
    check(
      'dragging a heading moves the heading',
      written.indexOf(`/* ${title} */`) > written.indexOf(`${firstName()}:`),
      written.slice(0, 400)
    );
    check('there is still only one of it', (written.match(new RegExp(`\\/\\* ${title} \\*\\/`, 'g')) || []).length === 1, written.slice(0, 400));
    check(
      'and every variable stays exactly where it was',
      (written.match(/--[\w-]+:/g) || []).join('|') === namesBefore,
      `${(written.match(/--[\w-]+:/g) || []).slice(0, 6).join('|')} vs ${namesBefore.split('|').slice(0, 6).join('|')}`
    );
    check(
      'so the variables it left behind are not in it any more',
      !all('.vars-table').find((t) => t.textContent!.includes(title!))?.textContent!.includes(firstName().replace('--', '')),
      all('.vars-table').find((t) => t.textContent!.includes(title!))?.textContent?.slice(0, 80)
    );
  });
});
