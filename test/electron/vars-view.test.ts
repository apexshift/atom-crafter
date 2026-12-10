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
import { vi } from 'vitest';
import VariablesView from '../../electron-renderer/features/variables/VariablesView.jsx';
import { variablesStyleParts } from '../../electron-renderer/app/variablesStyle.tsx';

type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent { if (C == null) throw new Error('expected component'); if (typeof C !== 'function' && typeof C !== 'object') throw new Error('expected component'); return C as LooseComponent; }

const require = createRequire(fileURLToPath(import.meta.url));
const { install: installTsLoader, restore: restoreTsLoader }: {
  install: () => void;
  restore: () => void;
} = require('../loadElectronTs.cjs');
installTsLoader();
const cssVars = require('../../electron-main/style/cssVars.ts');
restoreTsLoader();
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
  interface UndoCmd { undo(): void | Promise<void>; redo(): void | Promise<void>; label?: string }
  const commands: UndoCmd[] = [];

  const all = (selector: string) => [...container.querySelectorAll(selector)];
  const find = <T extends Element = Element>(selector: string) => container.querySelector<T>(selector);
  const texts = (selector: string) => all(selector).map((n) => n.textContent);
  const rowNames = () => all('.vars-name-text').map((n) => n.textContent);

  const show = async (index: number) =>
    act(async () => {
      reactRoot.render(
        React.createElement(asLoose(VariablesView), {
          project: { path: dir },
          selected: { file: 'src/styles/tokens.css', index },
          hidden: false,
          onClose: () => {},
          showToast: (m: string) => toasts.push(m),
          onRecordUndo: (cmd: UndoCmd) => commands.push(cmd),
          styleParts: variablesStyleParts,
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
    return find<HTMLInputElement>('.vars-name .vars-rename-input') ?? null;
  };
  const typeInto = async (input: HTMLInputElement | null, text: string, key = 'Enter') => {
    if (!input) { expect(false, `there is a field to type "${text}" into`).toBe(true); return; }
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await settle(60);
    });
  };

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-vars-'));
    fs.mkdirSync(path.join(dir, 'src', 'styles'), { recursive: true });
    file = path.join(dir, 'src', 'styles', 'tokens.css');
    fs.writeFileSync(file, STYLESHEET);

    vi.stubGlobal('bridge', {
      cssVariables: async () => cssVars.readVariables(dir),
      addCssVariables: async ({ adds }: { adds: unknown[] }) => {
        let last: { ok: boolean } = { ok: true };
        for (const a of adds) last = cssVars.addVariable(dir, a);
        return last;
      },
      setCssVariable: async ({ projectPath: _pp, ...edit }: Record<string, unknown>) => cssVars.setVariable(dir, edit),
      moveCssVariables: async ({ moves }: { moves: Array<{ names?: unknown }> }) => {
        let last: { ok: boolean } = { ok: true };
        for (const move of moves) {
          last = move.names ? cssVars.moveSection(dir, move) : cssVars.moveVariable(dir, move);
        }
        return last;
      },
      renameCssVariables: async ({ renames }: { renames: unknown }) => cssVars.renameVariables(dir, { renames }),
      setCssSectionTitle: async ({ projectPath: _pp, ...edit }: Record<string, unknown>) => cssVars.setSectionTitle(dir, edit),
      removeCssSection: async ({ projectPath: _pp, ...edit }: Record<string, unknown>) => cssVars.removeSection(dir, edit),
      addCssSection: async ({ projectPath: _pp, ...edit }: Record<string, unknown>) => cssVars.addSection(dir, edit),
      moveCssHeading: async ({ projectPath: _pp, ...edit }: Record<string, unknown>) => cssVars.moveHeading(dir, edit),
      writeStyleFile: async ({ filePath, css }: { filePath: unknown; css: unknown }) => { fs.writeFileSync(String(filePath), String(css)); return { ok: true }; },
      onCssChanged: () => () => {},
      listStyleFiles: async () => ({ files: [{ path: file, rel: 'src/styles/tokens.css', name: 'tokens.css' }] }),
      listAstroStyleFiles: async () => ({ files: [] }),
      readStyleFile: async (p: unknown) => ({ css: fs.readFileSync(typeof p === 'string' ? p : file, 'utf8') }),
    });

    container = document.createElement('div');
    document.body.appendChild(container);
    reactRoot = createRoot(container);
    await show(0);
  });

  afterAll(async () => {
    await act(async () => { reactRoot.unmount(); });
    container.remove();
    fs.rmSync(dir, { recursive: true, force: true });
    vi.unstubAllGlobals();
  });

  test('the :root group: a comment section and a family table', () => {
    expect(!!find('.vars-table'), ['the sheet renders', container.innerHTML.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(texts('.vars-section').includes('Swatches'), ['a comment becomes a heading', texts('.vars-section').join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(rowNames().includes('light-100'), ['swatch names are rows', rowNames().join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(all('.u-color-swatch').length >= 3, ['a colour gets a swatch', `${all('.u-color-swatch').length}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(all('.u-color-swatch-fill').some((n) => /255, 255, 255|#ffffff/.test(n.getAttribute('style') || '')), ['the swatch is the colour it resolves to', all('.u-color-swatch-fill').map((n) => n.getAttribute('style')).join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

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
    expect(!!fill, ['a colour written as a mix gets a swatch', rowNames().join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/color-mix\(/.test(painted) && !/transparent/.test(painted), ['and the swatch is the mix, not a chequerboard', painted].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/#c6fb50|198,\s*251,\s*80/i.test(painted), ['with the variable it mixes already substituted', painted].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(all('.var-cell').every((cell) => !cell.querySelector('input .u-color-swatch')), 'the swatch is beside the field, not inside it').toBe(true);
    expect(all('input.var-input').length > 0 && all('.var-token').length === 0, ['a value is a field, not a button', `${all('input.var-input').length} fields`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(all('.vars-name svg[aria-label]').some((n) => n.getAttribute('aria-label') === 'Colour'), ['a colour row carries the colour glyph', all('.vars-name svg[aria-label]').map((n) => n.getAttribute('aria-label')).join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(all('.vars-name svg[aria-label]').some((n) => n.getAttribute('aria-label') === 'Number'), ['a unitless number carries the number glyph', all('.vars-name svg[aria-label]').map((n) => n.getAttribute('aria-label')).join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const headingTable = all('.vars-table').find((t) => t.textContent!.includes('Heading styles'));
    expect(!!headingTable, 'a family becomes a table').toBe(true);
    expect(!!(headingTable && /h1/.test(headingTable.textContent!) && /h2/.test(headingTable.textContent!)), 'with a column per heading').toBe(true);
    expect(!!(headingTable && ['value', 'line-height', 'margin-top'].every((r) => headingTable.textContent!.includes(r))), ['and the shared properties as rows', headingTable?.textContent ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('fluid values a reader cannot enlarge', async () => {
    const badgeFor = (name: string) => {
      const row = all('.vars-fixed .vars-name-text').findIndex((n) => n.textContent === name);
      if (row < 0) return null;
      const table = all('.vars-fixed .vars-name-text')[row].closest('.vars-table')!;
      const at = [...table.querySelectorAll('.vars-fixed .vars-name-text')].findIndex((n) => n.textContent === name);
      const valueRows = table.querySelectorAll('.vars-scroll .vars-row:not(.is-head):not(.vars-section)');
      return valueRows[at]?.querySelector<HTMLElement>('.fluid-badge') ?? null;
    };

    const steep = badgeFor('too-steep');
    expect(!!steep, ['a scale steeper than 2.5x is flagged', 'no badge'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!!steep?.classList.contains('is-error'), ['as an error', steep?.className].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/does not reach 2x of its original size at a 500% zoom/i.test(steep?.getAttribute('aria-label') || ''), ['saying what is wrong, in the words the rule uses', steep?.getAttribute('aria-label') ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => {
      steep!.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }));
      steep!.dispatchEvent(new MouseEvent('pointerenter', { bubbles: false }));
      await settle(20);
    });
    const tip = document.querySelector('body > .tooltip');
    expect(!!tip, ['and showing it outside the scroller', 'the message is inside the column'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/reduce difference between max and min variable size/i.test(tip?.textContent || ''), ['with the whole message in it', tip?.textContent ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/read why/i.test(tip?.textContent || ''), 'and a way to read why').toBe(true);
    await act(async () => {
      steep!.dispatchEvent(new MouseEvent('pointerleave', { bubbles: false }));
      await settle(250);
    });
    expect(!document.querySelector('body > .tooltip'), 'it goes away again').toBe(true);
    expect(!!steep?.getAttribute('href')?.includes('smashingmagazine.com'), ['and linking to why', steep?.getAttribute('href') ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const flat = badgeFor('no-rem');
    expect(!!flat, 'a value with no rem part is flagged').toBe(true);
    expect(!!flat?.classList.contains('is-warning'), ['as a warning', flat?.className].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/shrinks when increasing zoom/i.test(flat?.getAttribute('aria-label') || ''), ['with its own words', flat?.getAttribute('aria-label') ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect('onfocus' in (flat ?? {}), 'shown on focus too, not only hover').toBe(true);
    expect(flat?.getAttribute('tabindex') === '0', 'and reachable from the keyboard').toBe(true);

    expect(!badgeFor('fine'), 'a value that passes gets nothing').toBe(true);
    expect(!badgeFor('light-100'), 'and neither does a plain value').toBe(true);

    const table = all('.vars-fixed .vars-name-text')
      .find((n) => n.textContent === 'too-steep')!
      .closest('.vars-table')!;
    const minInput = [...table.querySelectorAll<HTMLInputElement>('input.var-input')].find((n) => n.value === '16');
    expect(!!minInput, ['the value it depends on is in the same table', 'no field holding the minimum'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const rich = minInput!.closest('.var-cell')!.querySelector<HTMLElement>('.embed-editor_varconnect-editor');
    expect(!!rich, ['the field being typed into is the rich one', 'no editor over the input'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const before = fs.readFileSync(file, 'utf8');
    const type = async (text: string) =>
      act(async () => {
        rich!.textContent = text;
        rich!.dispatchEvent(new Event('input', { bubbles: true }));
        await settle(30);
      });

    await type('40');
    expect(!badgeFor('too-steep'), ['raising it clears the error as it is typed', 'the badge is still there'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(fs.readFileSync(file, 'utf8') === before, 'and nothing has been written yet').toBe(true);

    await type('16');
    expect(!!badgeFor('too-steep'), 'typing it back brings the error back').toBe(true);
  });

  test('a value too long for its column opens in the bigger editor', async () => {
    await act(async () => settle(400));
    const allInputs = [...container.querySelectorAll<HTMLInputElement>('input.var-input')];
    const long = allInputs.find((n) => n.value.includes('var(--h1-min)'));
    expect(!!long, ['the long value is in the sheet', allInputs.map((n) => n.value).join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const cell = long!.closest('.var-cell')!;
    expect(!!cell.querySelector('[data-chip]'), ['and it is drawn as a chip, with the field behind it', cell.innerHTML.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!document.querySelector('.var-custom'), 'nothing is open yet').toBe(true);

    await act(async () => {
      cell.querySelector('[data-chip]')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      await settle(40);
    });
    expect(!!document.querySelector('.var-custom'), 'pressing its chip opens the value').toBe(true);
    expect(!document.querySelector('.embed-editor_varpicker'), 'and not the variable picker as well').toBe(true);
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle(40);
    });
    expect(!document.querySelector('.var-custom'), 'closed again').toBe(true);
    await act(async () => {
      const editor = cell.querySelector('.embed-editor_varconnect-editor') || long!;
      editor.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await settle(40);
    });
    const box = document.querySelector('.var-custom');
    expect(!!box, 'pressing it opens the custom value editor').toBe(true);
    expect(!!box?.textContent?.includes('Custom value'), 'titled as such').toBe(true);
    expect(!!box?.textContent?.includes('--h1'), ['naming the variable', box?.textContent ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const area = box?.querySelector<HTMLTextAreaElement>('.var-custom-input') ?? null;
    expect(area?.value === long!.value, ['with the whole value in it', area?.value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => settle(300));
    const chips = [...box!.querySelectorAll('[data-chip]')];
    expect(chips.length === 3, ['every reference in it is a chip', `${chips.length} chips`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(chips.map((c) => c.textContent!.trim()).join(',') === 'h1-min,h1-min,h1-max', ['each named after the variable it stands for', chips.map((c) => c.textContent!.trim()).join(',')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(chips.map((c) => (c instanceof HTMLElement ? c.dataset.binding : '')).join(',') === 'var(--h1-min),var(--h1-min),var(--h1-max)', ['and each remembers its own', chips.map((c) => (c instanceof HTMLElement ? c.dataset.binding : '')).join(',')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
      setter.call(area, 'clamp(2rem, 5vw, 5rem)');
      area!.dispatchEvent(new Event('input', { bubbles: true }));
      area!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle(80);
    });
    expect(fs.readFileSync(file, 'utf8').includes('--h1: clamp(2rem, 5vw, 5rem);'), ['Enter saves it', fs.readFileSync(file, 'utf8').slice(200, 420)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!document.querySelector('.var-custom'), 'and closes the editor').toBe(true);

    const short = [...container.querySelectorAll<HTMLInputElement>('input.var-input')].find((n) => n.value === '1')!;
    await act(async () => {
      short.dispatchEvent(new KeyboardEvent('keydown', { key: '=', bubbles: true }));
      await settle(40);
    });
    expect(!!document.querySelector('.var-custom'), 'pressing = opens it on a short value too').toBe(true);
    const opened = document.querySelector('.var-custom');
    await act(async () => settle(40));
    expect(!!opened?.contains(document.activeElement), ['and it arrives focused', document.activeElement?.className].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!!document.activeElement?.classList.contains('embed-editor_varconnect-editor'), ['in the field, not the value carrier behind it', document.activeElement?.className].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    {
      const outside = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 120 });
      find('.vars-body')!.dispatchEvent(outside);
      expect(outside.defaultPrevented, 'a scroll behind the box is refused').toBe(true);
      const inside = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 120 });
      document.querySelector('.var-custom .embed-editor_varconnect-editor')!.dispatchEvent(inside);
      expect(!inside.defaultPrevented, 'and a scroll inside it is not').toBe(true);
    }

    {
      const other = all('.var-cell').filter((c) => c.querySelector('.embed-editor_varconnect-editor')).pop()!;
      await act(async () => {
        other.querySelector('.embed-editor_varconnect-editor')!
          .dispatchEvent(new KeyboardEvent('keydown', { key: '=', bubbles: true }));
        await settle(60);
      });
      expect(document.querySelectorAll('.var-custom').length === 1, ['opening another leaves only one open', `${document.querySelectorAll('.var-custom').length} boxes`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await settle(40);
      });
    }
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle(40);
    });
    expect(!document.querySelector('.var-custom'), 'and Escape closes it without writing').toBe(true);
    expect(fs.readFileSync(file, 'utf8').includes('--h1-line-height: 1;'), 'leaving the value alone').toBe(true);

    const editing = all('.var-cell').find((c) => c.querySelector('.embed-editor_varconnect-editor'));
    const field = editing?.querySelector<HTMLElement>('.embed-editor_varconnect-editor') ?? undefined;
    expect(!!field, 'the cells are fields that can be measured').toBe(true);
    if (field) {
      Object.defineProperty(field, 'clientWidth', { value: 120, configurable: true });
      Object.defineProperty(field, 'scrollWidth', { value: 260, configurable: true });
      await act(async () => {
        field.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        await settle(40);
      });
      expect(!!document.querySelector('.var-custom'), 'a value wider than its field opens, however short its text').toBe(true);
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await settle(40);
      });
      Object.defineProperty(field, 'scrollWidth', { value: 100, configurable: true });
      await act(async () => {
        field.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        await settle(40);
      });
      expect(!document.querySelector('.var-custom'), 'a value that fits is edited in place').toBe(true);
    }
  });

  test('focus belongs to the field you can see', async () => {
    const cell = all('.var-cell').find((c) => c.querySelector('.embed-editor_varconnect-editor'));
    const editor = cell?.querySelector<HTMLElement>('.embed-editor_varconnect-editor') ?? undefined;
    expect(!!editor, 'a cell is a rich field').toBe(true);
    await act(async () => {
      editor!.focus();
      await settle(40);
    });
    expect(document.activeElement === editor, ['focusing it leaves the focus there', document.activeElement?.className].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('an easing value opens the curve editor', async () => {
    const cellShowing = (text: string) => all('.var-cell').find((c) => c.textContent!.trim() === text) || null;
    const easeCell = cellShowing('cubic-bezier(0.16, 1, 0.3, 1)');
    expect(!!easeCell?.querySelector('.var-ease'), ['a curve value offers the editor', easeCell?.innerHTML.slice(0, 120)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!!cellShowing('linear')?.querySelector('.var-ease'), 'a keyword curve does too').toBe(true);
    expect(!cellShowing('260ms')?.querySelector('.var-ease'), 'a duration beside it does not').toBe(true);
    const glyph = (cell: Element | null) => cell?.querySelector('.var-ease svg path')?.getAttribute('d');
    expect(!!glyph(easeCell), ['the button draws the value\'s curve', glyph(easeCell) ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(glyph(easeCell) !== glyph(cellShowing('linear')), ['and a different curve draws differently', `${glyph(easeCell)} vs ${glyph(cellShowing('linear'))}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const sheetEl = find<HTMLElement>('.vars-view') ?? container.querySelector<HTMLElement>('.cms-view');
    if (!sheetEl) throw new Error('no sheet element');
    const sheet = sheetEl;
    sheet.getBoundingClientRect = () => { const r: DOMRect = { x: 100, y: 0, width: 800, height: 600, left: 100, top: 0, right: 900, bottom: 600, toJSON: () => ({}) }; return r; };
    await act(async () => {
      easeCell!.querySelector('.var-ease')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(60);
    });
    const modal = document.querySelector<HTMLElement>('.embed-editor_ease-modal');
    expect(!!modal, 'pressing it opens the editor').toBe(true);
    expect(!!modal?.classList.contains('is-framed'), ['placed over the sheet', modal?.className].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(modal?.style.width === '480px', ['sized as a dialog', `${modal?.style.left} / ${modal?.style.width}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(modal?.style.left === '260px', ['centred over the sheet it came from', `${modal?.style.left} / ${modal?.style.width}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(Number.parseFloat(modal!.style.width) + Number.parseFloat(modal!.style.left) <= window.innerWidth, ['and never wider than the window', `${modal!.style.left} + ${modal!.style.width} in ${window.innerWidth}px`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!!modal?.textContent?.includes('cubic-bezier(0.16, 1, 0.3, 1)'), ['on this value', modal?.textContent?.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!!modal?.textContent?.includes('Ease Out Expo'), ['naming the curve it recognises', modal?.textContent?.slice(0, 120)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const valueField = modal?.querySelector<HTMLElement>('.embed-editor_varconnect-editor') ?? null;
    expect(!!valueField, ['the value is an editable field', modal?.querySelector('.embed-editor_ease-value')?.innerHTML.slice(0, 160)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((valueField?.querySelectorAll('span').length || 0) > 1, ['with the value coloured in it', valueField?.innerHTML.slice(0, 160)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => {
      valueField!.textContent = 'ease-in-out';
      valueField!.dispatchEvent(new Event('input', { bubbles: true }));
      valueField!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle(80);
    });
    expect(!!modal?.textContent?.includes('Ease In Out'), ['typing a curve moves the editor to it', modal?.textContent?.slice(0, 120)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const before = fs.readFileSync(file, 'utf8');
    const preset = [...modal!.querySelectorAll('button')].find((b) => (b.getAttribute('title') || '') === 'Ease In Back');
    expect(!!preset, ['the presets are there', [...modal!.querySelectorAll('button')].map((b) => b.getAttribute('title')).join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => {
      preset!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(60);
    });
    expect(fs.readFileSync(file, 'utf8') === before, 'picking one leaves the file alone for now').toBe(true);
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle(80);
    });
    expect(/--ease-out-expo: cubic-bezier\(0\.36, 0, 0\.66, -0\.56\)/.test(fs.readFileSync(file, 'utf8')), ['closing it writes the new curve', fs.readFileSync(file, 'utf8').slice(0, 300)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!document.querySelector('.embed-editor_ease-modal'), 'and the editor is gone').toBe(true);

    sheet.getBoundingClientRect = () => { const r: DOMRect = { x: 900, y: 0, width: 1600, height: 600, left: 900, top: 0, right: 2500, bottom: 600, toJSON: () => ({}) }; return r; };
    await act(async () => {
      cellShowing('linear')?.querySelector('.var-ease')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(60);
    });
    {
      const box = document.querySelector<HTMLElement>('.embed-editor_ease-modal')!;
      const left = Number.parseFloat(box.style.left);
      const width = Number.parseFloat(box.style.width);
      expect(left >= 0 && left + width <= window.innerWidth, ['an oversized box is brought back inside the window', `${left} + ${width} in ${window.innerWidth}px`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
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
    expect(document.querySelectorAll('.embed-editor_ease-modal').length === 1, ['opening another curve leaves only one open', `${document.querySelectorAll('.embed-editor_ease-modal').length} editors`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!!document.querySelector('.embed-editor_ease-modal')?.textContent?.includes('Linear'), ['and it is the one just opened', document.querySelector('.embed-editor_ease-modal')?.textContent?.slice(0, 120)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle(60);
    });
  });

  test('editing a cell writes the file', async () => {
    const before = fs.readFileSync(file, 'utf8');
    const input = [...container.querySelectorAll<HTMLInputElement>('input.var-input')].find((n) => n.value === '#c6fb50');
    expect(!!input, 'the value is in a field, ready to type in').toBe(true);
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input, '#00ff00');
      input!.dispatchEvent(new Event('input', { bubbles: true }));
      input!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      input!.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      await settle(80);
    });
    const after = fs.readFileSync(file, 'utf8');
    expect(after.includes('--brand-500: #00ff00;'), ['the file has the new value', after.slice(0, 300)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(before.split('\n').filter((line, i) => line !== after.split('\n')[i]).length === 1, 'and one line changed').toBe(true);
    expect(toasts.length === 0, ['nothing was reported to the user', toasts.join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('dragging a row moves the declaration', async () => {
    const rows = all('.vars-fixed .vars-row:not(.is-head):not(.vars-section):not(.vars-add)');
    expect(rows.length > 3, ['rows are elements, so a row can be hovered as one', `${rows.length}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(rows.every((row) => row.querySelector('.vars-grip')), ['each has a grip to drag it by', `${rows.length} rows`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const swatchRows = [...all('.vars-table')]
      .find((t) => t.textContent!.includes('Swatches'))!
      .querySelectorAll('.vars-fixed .vars-row:not(.is-head):not(.vars-section):not(.vars-add)');
    const grip = swatchRows[2];
    if (!(grip instanceof HTMLElement)) throw new Error('grip is not an HTMLElement');
    const box = (node: Element, top: number) => {
      if (!(node instanceof HTMLElement)) return;
      node.getBoundingClientRect = () => { const r: DOMRect = { x: 0, y: top, width: 300, height: 24, left: 0, top, right: 300, bottom: top + 24, toJSON: () => ({}) }; return r; };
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
    expect(order[0] === '--brand-500', ['dragging a row to the top moves its line in the file', order.join(' ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(order.length === 3, ['and takes nothing else with it', order.join(' ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('dragging a group moves everything under its heading', () => {
    const heads = all('.vars-fixed .vars-section');
    expect(heads.every((h) => !!h.querySelector('.vars-grip')), 'group headings are rows with a grip').toBe(true);
    const tables = all('.vars-table').filter((t) => t.querySelector('.vars-scroll .vars-section'));
    expect(tables.length > 0 &&
        tables.every((table) => {
          const section = table.querySelector<HTMLElement>('.vars-scroll .vars-section');
          const head = table.querySelector<HTMLElement>('.vars-scroll .vars-row.is-head');
          return !head || section?.style.gridTemplateColumns === head.style.gridTemplateColumns;
        }), ['the heading rule runs as wide as the columns do', tables
        .map((t) => {
          const s2 = t.querySelector<HTMLElement>('.vars-scroll .vars-section')?.style.gridTemplateColumns;
          const h = t.querySelector<HTMLElement>('.vars-scroll .vars-row.is-head')?.style.gridTemplateColumns;
          return `${s2} vs ${h}`;
        })
        .join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(heads.every((h) => !!h.querySelector('.vars-section-text')), ['and their text starts where the variable names do', heads.map((h) => h.textContent).join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('adding a variable to a group', async () => {
    const swatchTable = all('.vars-table').find((t) => t.textContent!.includes('Swatches'))!;
    const addRow = swatchTable.querySelector('.vars-fixed .vars-add')!;
    expect(!!addRow, ['every group ends with a way to add one', swatchTable.innerHTML.slice(-200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(addRow.classList.contains('vars-row'), 'and it reads as a row').toBe(true);
    expect(!swatchTable.querySelector('.vars-scroll .vars-add'), ['the value side leaves that line to the scrollbar', 'a counterpart row there pushes the scrollbar a line below the button'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(addRow.querySelector('.vars-add-btn')?.previousElementSibling?.tagName === 'SPAN', ['it starts where the names do, not in the middle of the column', 'the button is not in the name track'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => {
      const addBtn = addRow.querySelector<HTMLElement>('.vars-add-btn');
      if (!addBtn) throw new Error('no .vars-add-btn');
      addBtn.click();
      await settle(30);
    });
    const input = swatchTable.querySelector<HTMLInputElement>('.vars-add-field input');
    expect(!!input, 'clicking it asks for a name').toBe(true);

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input, 'mid-500');
      input!.dispatchEvent(new Event('input', { bubbles: true }));
      input!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle(80);
    });

    const written = fs.readFileSync(file, 'utf8');
    expect(written.includes('--mid-500:'), ['the variable is written', written.slice(0, 300)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const lines = written.split('\n').map((l) => l.trim());
    const at = lines.findIndex((l) => l.startsWith('--mid-500'));
    expect(/^--(light|dark|brand)/.test(lines[at - 1] || ''), ['under the group it was added to, not at the end of the rule', `after: ${lines[at - 1]}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(rowNames().includes('mid-500'), ['and it shows up in the sheet', rowNames().join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/--mid-500:\s*;/.test(written), ['with an empty value ready to fill in', written.slice(0, 300)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the theme group: modes as columns', async () => {
    await show(1);
    expect(texts('.vars-head').slice(0, 3).join('|') === 'Name|Theme light|Theme dark', ['the modes are columns', texts('.vars-head').join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(texts('.vars-head').filter((t) => t === 'Name').length === 1, ['and the heading is written once, not per section', texts('.vars-head').join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(rowNames().includes('background'), ['a name is one row across them', rowNames().join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const modeInputs = [...container.querySelectorAll<HTMLInputElement>('input.var-input')];
    expect(modeInputs.filter((n) => /light-100|dark-900/.test(n.value)).length >= 2, ['each mode has its own value', modeInputs.map((n) => n.value).join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(texts('.vars-section').includes('selection'), ['a shared prefix becomes a section', texts('.vars-section').join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => { await settle(400); });
    expect(all('.embed-editor_varconnect-token').length > 0, ['a reference becomes a purple chip inside the field', container.querySelector('.embed-editor_varconnect')?.outerHTML?.slice(0, 300)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(all('.embed-editor_varconnect-token-name').some((n) => n.textContent === 'light-100'), ['the chip is named after the variable it points at', all('.embed-editor_varconnect-token-name').map((n) => n.textContent).join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('search', async () => {
    await act(async () => {
      const search = find<HTMLInputElement>('.vars-search')!;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(search, 'selection');
      search.dispatchEvent(new Event('input', { bubbles: true }));
      await settle(30);
    });
    expect(rowNames().join('|') === 'background|text', ['search narrows to matching rows', rowNames().join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('renaming', async () => {
    await act(async () => {
      const search = find<HTMLInputElement>('.vars-search')!;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(search, '');
      search.dispatchEvent(new Event('input', { bubbles: true }));
      await settle(30);
    });
    await show(0);

    {
      const field = await clickName('line-height');
      expect(!!field, ['clicking a name opens a field', container.innerHTML.includes('vars-rename-input') ? 'somewhere else' : 'no field'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(field?.value === 'line-height', ['with the name in it', field?.value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      await typeInto(field, 'leading');
      const css = fs.readFileSync(file, 'utf8');
      expect(css.includes('--h1-leading: 1;'), ['the file takes the new name', css.match(/--h1-[a-z-]+: 1;/)?.[0]].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(css.includes('--h2-leading: 1.1;'), ['every column of the row is renamed', css.match(/--h2-[a-z-]+: 1.1;/)?.[0]].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(rowNames().includes('leading'), ['and the sheet shows it', rowNames().join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!css.includes('--h1-line-height'), ['the old name is gone', css].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }

    {
      const before = fs.readFileSync(file, 'utf8');
      const field = await clickName('margin-top');
      await typeInto(field, 'leading');
      expect(toasts.some((t) => /already exists/i.test(t)), ['a name already in use is refused', toasts.join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(fs.readFileSync(file, 'utf8') === before, 'and the file is untouched').toBe(true);
      expect(rowNames().includes('margin-top'), ['and the sheet still shows the old name', rowNames().join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }

    {
      const before = fs.readFileSync(file, 'utf8');
      const field = await clickName('leading');
      await typeInto(field, 'nope', 'Escape');
      expect(!find('.vars-name .vars-rename-input'), 'escape closes the field').toBe(true);
      expect(fs.readFileSync(file, 'utf8') === before, 'and renames nothing').toBe(true);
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
        if (!items?.[at]) { expect(false, [`the menu offers ${what}`, JSON.stringify(items?.map((i) => i.textContent))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true); return false; }
        await act(async () => {
          items[at].dispatchEvent(new MouseEvent('click', { bubbles: true }));
          await settle(80);
        });
        return true;
      };
      const items = await openMenu('Heading styles');
      expect(!!items, ['a heading has a menu', container.innerHTML.includes('vars-section-menu') ? 'no menu opened' : 'no button'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(items?.map((i) => i.textContent!.trim()).join('|') === 'Rename|Duplicate|Delete', ['offering rename, duplicate and delete', items?.map((i) => i.textContent!.trim()).join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      await clickItem(items, 0, 'rename');
      const field = find<HTMLInputElement>('.vars-section .vars-rename-input') ?? null;
      expect(field?.value === 'Heading styles', ['rename opens the heading field', field?.value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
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
      expect(css.includes('/* Swatches copy */'), ['duplicate writes another heading', css.slice(0, 300)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(headings().length === before + 1, ['and the sheet grows a group', `${before} → ${headings().length}: ${headings().join('|')}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(headings().includes('Swatches copy'), ['named after the one it came from', headings().join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(headings().indexOf('Swatches copy') === headings().indexOf('Swatches') - 1, ['sitting above that group', headings().join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const newTable = all('.vars-table').find((t) => t.textContent!.includes('Swatches copy'));
      expect(newTable?.querySelectorAll('.vars-name').length === 0, ['with no variables in it', `${newTable?.querySelectorAll('.vars-name').length} rows`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!!newTable?.querySelector('.vars-add-btn'), ['but a way to add one', newTable?.textContent?.slice(0, 60)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const originalTable = all('.vars-table').find((t) => t !== newTable && t.textContent!.includes('Swatches'));
      expect((originalTable?.querySelectorAll('.vars-name').length ?? 0) > 0, ['and the group it came from keeps its own', `${originalTable?.querySelectorAll('.vars-name').length} rows in ${originalTable?.textContent?.slice(0, 40)}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const delItems = await openMenu('Swatches copy');
      await clickItem(delItems, 2, 'delete');
      const after = fs.readFileSync(file, 'utf8');
      expect(!after.includes('/* Swatches copy */'), ['delete takes the comment away', after.slice(0, 300)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(after.includes('--light-100: #ffffff'), ['and leaves the variables alone', after.slice(0, 600)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(headings().length === before, ['the sheet is back to what it was', `${headings().join('|')} vs ${before}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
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
      expect((items?.length ?? 0) >= 3, ['the group menu has rows in it', `${items?.length ?? 0} rows`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      if (items && items.length >= 3) {
        await act(async () => {
          items[2].dispatchEvent(new MouseEvent('click', { bubbles: true }));
          await settle(80);
        });
      }
      expect(commands.length === before + 1, ['deleting a group is recorded', `${commands.length - before} commands`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/group/i.test(commands[commands.length - 1]?.label || ''), ['and it says what it was', commands[commands.length - 1]?.label].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!fs.readFileSync(file, 'utf8').includes('/* Curves */'), ['the heading is gone', fs.readFileSync(file, 'utf8').slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      await act(async () => { await commands[commands.length - 1].undo(); await settle(60); });
      expect(fs.readFileSync(file, 'utf8') === was, ['undo brings the group back', fs.readFileSync(file, 'utf8').slice(0, 300)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(texts('.vars-section').includes('Curves'), ['and the sheet shows it again', texts('.vars-section').join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      await act(async () => { await commands[commands.length - 1].redo(); await settle(60); });
      expect(!fs.readFileSync(file, 'utf8').includes('/* Curves */'), ['redo takes it away again', fs.readFileSync(file, 'utf8').slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await act(async () => { await commands[commands.length - 1].undo(); await settle(60); });
      expect(fs.readFileSync(file, 'utf8') === was, 'and undo puts it back once more').toBe(true);

      {
        const valueBefore = commands.length;
        const wasFile = fs.readFileSync(file, 'utf8');
        const cell = all('.var-cell').find((c) => c.querySelector<HTMLInputElement>('input.var-input')?.value === 'linear');
        const rich = cell?.querySelector<HTMLElement>('.embed-editor_varconnect-editor') ?? null;
        if (!rich) {
          expect(false, ['there is a value field to type into', 'no rich editor over a value'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
        } else {
          await act(async () => {
            rich.textContent = 'ease-in';
            rich.dispatchEvent(new Event('input', { bubbles: true }));
            await settle(20);
            rich.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
            await settle(80);
          });
          expect(fs.readFileSync(file, 'utf8').includes('ease-in'), ['the value is written', fs.readFileSync(file, 'utf8').slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
          expect(commands.length > valueBefore, ['and editing a value is recorded', `${commands.length - valueBefore} commands`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
          await act(async () => { await commands[commands.length - 1].undo(); await settle(60); });
          expect(fs.readFileSync(file, 'utf8') === wasFile, ['undo puts the old value back', fs.readFileSync(file, 'utf8').slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
          await act(async () => { await commands[commands.length - 1].redo(); await settle(60); });
          expect(fs.readFileSync(file, 'utf8').includes('ease-in'), 'and redo writes it again').toBe(true);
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
          await typeInto(find<HTMLInputElement>('.vars-add-field input') ?? null, 'extra');
          expect(commands.length > addBefore, ['adding a variable is recorded', `${commands.length - addBefore} commands`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
          await act(async () => { await commands[commands.length - 1].undo(); await settle(60); });
          expect(fs.readFileSync(file, 'utf8') === wasFile, ['and undo takes it out again', fs.readFileSync(file, 'utf8').slice(0, 300)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
        } else {
          expect(false, ['there is a way to add a variable', 'no add row on the sheet'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
        }
      }

      const renameBefore = commands.length;
      const field = await clickName('margin-top');
      await typeInto(field, 'gap');
      expect(commands.length === renameBefore + 1, ['renaming is recorded too', `${commands.length - renameBefore}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(fs.readFileSync(file, 'utf8').includes('--h1-gap'), ['the file has the new name', fs.readFileSync(file, 'utf8').slice(0, 400)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await act(async () => { await commands[commands.length - 1].undo(); await settle(60); });
      const undone = fs.readFileSync(file, 'utf8');
      expect(undone.includes('--h1-margin-top') && !undone.includes('--h1-gap'), ['undoing a rename puts the old name back', undone.slice(0, 400)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }

    {
      const heading = all('.vars-section .vars-rename').find((b) => b.textContent === 'Swatches');
      expect(!!heading, ['a comment heading can be clicked too', texts('.vars-section').join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      if (heading) {
        await act(async () => {
          heading.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          await settle(20);
        });
        const field = find<HTMLInputElement>('.vars-section .vars-rename-input') ?? null;
        expect(field?.value === 'Swatches', ['it opens with the heading in it', field?.value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
        await typeInto(field, 'Palette');
        const css = fs.readFileSync(file, 'utf8');
        expect(css.includes('/* Palette */'), ['the comment is rewritten', css.slice(0, 120)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
        expect(css.includes('--light-100: #ffffff'), ['and the names under it are untouched', css.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
        expect(texts('.vars-section').includes('Palette'), ['the sheet shows the new heading', texts('.vars-section').join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      }
    }

    {
      await show(1);
      const heading = all('.vars-section .vars-rename').find((b) => b.textContent === 'selection');
      expect(!!heading, ['a prefix heading is renamable', texts('.vars-section').join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      if (heading) {
        await act(async () => {
          heading.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          await settle(20);
        });
        const field = find<HTMLInputElement>('.vars-section .vars-rename-input') ?? null;
        expect(!!field, ['the heading opens a field too', container.innerHTML.slice(0, 120)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
        await typeInto(field, 'highlight');
        const css = fs.readFileSync(file, 'utf8');
        expect(css.includes('--highlight-background') && css.includes('--highlight-text'), ['every member takes the new prefix', css.match(/--(selection|highlight)-\w+/g)?.join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
        expect(!css.includes('--selection-'), ['and none of the old prefix is left', css].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      }
    }
  });

  test('dragging a heading', async () => {
    await show(0);
    const heads = all('.vars-fixed .vars-section');
    const swatches = heads[0] instanceof HTMLElement ? heads[0] : undefined;
    const headings = heads[1] instanceof HTMLElement ? heads[1] : undefined;
    const title = swatches?.textContent!.trim();
    const firstName = () => (fs.readFileSync(file, 'utf8').match(/--[\w-]+:/) || [''])[0].replace(':', '');
    expect(!!swatches && !!headings, ['there are headings to drag', heads.map((h) => h.textContent!.trim()).join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    if (!swatches || !headings) return;
    const box = (node: HTMLElement, top: number) => {
      node.getBoundingClientRect = () => { const r: DOMRect = { x: 0, y: top, width: 300, height: 20, left: 0, top, right: 300, bottom: top + 20, toJSON: () => ({}) }; return r; };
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
    expect(written.indexOf(`/* ${title} */`) > written.indexOf(`${firstName()}:`), ['dragging a heading moves the heading', written.slice(0, 400)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((written.match(new RegExp(`\\/\\* ${title} \\*\\/`, 'g')) || []).length === 1, ['there is still only one of it', written.slice(0, 400)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((written.match(/--[\w-]+:/g) || []).join('|') === namesBefore, ['and every variable stays exactly where it was', `${(written.match(/--[\w-]+:/g) || []).slice(0, 6).join('|')} vs ${namesBefore.split('|').slice(0, 6).join('|')}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!all('.vars-table').find((t) => t.textContent!.includes(title!))?.textContent!.includes(firstName().replace('--', '')), ['so the variables it left behind are not in it any more', all('.vars-table').find((t) => t.textContent!.includes(title!))?.textContent?.slice(0, 80)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
