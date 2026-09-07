// The navigator's rows for a condition.
// Ported from test/navigator.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { thenBranch, elseBranch, rowChildren, rowHost } from '../src/branches.js';
import StructurePanel from '../src/panels/StructurePanel.jsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};
const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const el = (id: string, name: string, children: any[] = []) => ({
  id,
  kind: 'element',
  name,
  props: { class: id },
  children,
});
const branch = (id: string, name: string, children: any[]) => ({ id, kind: 'branch', name, children });

const AND = {
  id: 'if-and',
  kind: 'cond',
  op: '&&',
  test: 'command',
  children: [branch('and-then', 'then', [el('hero-command', 'div')])],
};
const TERNARY = {
  id: 'if-ternary',
  kind: 'cond',
  op: '?',
  test: 'user',
  children: [
    branch('t-then', 'then', [el('signed-in', 'a')]),
    branch('t-else', 'else', [el('signed-out', 'b')]),
  ],
};
const VALUE_ELSE = {
  id: 'if-value',
  kind: 'cond',
  op: '?',
  test: 'href',
  children: [
    branch('v-then', 'then', [el('card-link', 'a')]),
    branch('v-else', 'else', [{ id: 'v-heading', kind: 'expr', value: '{heading}' }]),
  ],
};
const WORDS = el('words', 'p', [{ id: 'w-text', kind: 'expr', value: '{heading}' }]);

const panelProps = (nodes: any[], extra: Record<string, unknown> = {}) => ({
  pageState: { editable: true, model: { nodes, imports: [] } },
  layouts: [],
  currentLayoutName: '',
  selectedId: null,
  onSelect: () => {},
  onDropComponent: () => {},
  onMoveNode: () => {},
  onRemoveNode: () => {},
  onCopyNode: () => {},
  onDuplicateNode: () => {},
  onPasteNode: () => {},
  onChangeLayout: () => {},
  onRawChange: () => {},
  onHoverNode: () => {},
  onOpenComponent: () => {},
  hasClipboard: false,
  ...extra,
});

describe('navigator — the rows for a condition', () => {
  test('the rule itself', () => {
    check('a then is the condition itself', thenBranch(AND)?.id === 'and-then');
    check('what is in it is what the condition holds', rowChildren(AND)[0]?.id === 'hero-command');
    check('and a drop on the condition lands in the branch', rowHost(AND).id === 'and-then');
    check('so does one with an else beside it', rowHost(TERNARY).id === 't-then');

    check(
      'a condition with an else shows its then inline',
      rowChildren(TERNARY)[0]?.id === 'signed-in',
      JSON.stringify(rowChildren(TERNARY).map((n: any) => n.id))
    );
    check(
      'and the else after it, as a row of its own',
      rowChildren(TERNARY)[1]?.id === 't-else',
      JSON.stringify(rowChildren(TERNARY).map((n: any) => n.id))
    );
    check('two rows, not three', rowChildren(TERNARY).length === 2, `${rowChildren(TERNARY).length}`);
    check('the else keeps its own children', rowChildren(elseBranch(TERNARY))[0]?.id === 'signed-out');
    check('and there is none to draw without one', elseBranch(AND) === null);

    check('a plain element is only ever itself', rowHost(el('x', 'div')).id === 'x');
    check(
      'a condition with nothing in it hides nothing',
      thenBranch({ kind: 'cond', children: [] }) === null &&
        rowChildren({ kind: 'cond', children: [] }).length === 0
    );
    check(
      'and one with only an else keeps that else',
      rowChildren({ kind: 'cond', children: [branch('e', 'else', [el('x', 'i')])] })[0]?.id === 'e',
      JSON.stringify(rowChildren({ kind: 'cond', children: [branch('e', 'else', [el('x', 'i')])] }))
    );
  });

  test('the rows, a drop, and the arrows', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const reactRoot = createRoot(container);
    const rows = () =>
      [...container.querySelectorAll('.structure-node')]
        .filter((r) => !r.classList.contains('frontmatter-node'))
        .map((r) => ({
          label: r.querySelector('.label')?.textContent || '',
          indent: parseInt((r as HTMLElement).style.paddingLeft, 10) || 0,
          node: r.getAttribute('data-node-id'),
        }));
    const rowFor = (id: string) => container.querySelector(`.structure-node[data-node-id="${id}"]`);
    const at = (id: string) => rows().find((r) => r.node === id);

    const selected: any[] = [];
    const dropped: any[] = [];
    const render = (nodes: any[], extra: Record<string, unknown> = {}) =>
      act(async () => {
        reactRoot.render(
          React.createElement(StructurePanel as any, panelProps(nodes, {
            onSelect: (id: string) => selected.push(id),
            onDropComponent: (name: string, target: any) => dropped.push({ name, ...target }),
            ...extra,
          }))
        );
        await settle(20);
      });
    const expandAll = async () =>
      act(async () => {
        (container.querySelector('.panel-header button') as HTMLElement).click();
        await settle(20);
      });

    await render([el('section', 'section', [AND, TERNARY, VALUE_ELSE, WORDS])]);
    await expandAll();

    const labels = rows().map((r) => r.label);
    check('the condition is a row', !!at('if-and'), labels.join(' | '));
    check('it says what it tests', at('if-and')!.label === 'if command', at('if-and')!.label);
    check('what is inside it is a row', !!at('hero-command'), labels.join(' | '));
    check('the branch it holds is not', !at('and-then'), labels.join(' | '));
    check(
      'so what is inside sits one level in, not two',
      at('hero-command')!.indent - at('if-and')!.indent === 16,
      `${at('hero-command')!.indent - at('if-and')!.indent}px`
    );

    check('a condition with an else names that else', !!at('t-else'), labels.join(' | '));
    check('and still nothing for the then', !at('t-then'), labels.join(' | '));
    check(
      'the markup it renders sits one level into the condition',
      at('signed-in')!.indent - at('if-ternary')!.indent === 16,
      `${at('signed-in')!.indent - at('if-ternary')!.indent}px`
    );
    check(
      'the else sits beside it, at the same level',
      at('t-else')!.indent === at('signed-in')!.indent,
      `${at('t-else')!.indent} vs ${at('signed-in')!.indent}`
    );
    check('with its own markup under it', at('signed-out')!.indent - at('t-else')!.indent === 16);
    check(
      'and no row anywhere says "then"',
      labels.filter((l) => l === 'then').length === 0,
      labels.join(' | ')
    );

    check('an else holding a value is not empty', !!at('v-heading'), labels.join(' | '));
    check(
      'the value sits under the else',
      !!(at('v-heading') && at('v-heading')!.indent - at('v-else')!.indent === 16),
      at('v-heading') ? `${at('v-heading')!.indent - at('v-else')!.indent}px` : 'no row for it'
    );
    check('an element with words in it still leaves them to the panel', !at('w-text'), labels.join(' | '));

    {
      const row = rowFor('if-and')!;
      const dataTransfer = {
        types: ['avb/component'],
        getData: (type: string) => (type === 'avb/component' ? 'Button' : ''),
        dropEffect: 'move',
        effectAllowed: 'move',
      };
      const fire = (type: string) => {
        const ev = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(ev, 'dataTransfer', { value: dataTransfer });
        row.dispatchEvent(ev);
      };
      await act(async () => {
        fire('dragover');
        fire('drop');
        await settle(20);
      });
      check('dropping on the condition is allowed', dropped.length === 1, JSON.stringify(dropped));
      check(
        'and lands in the branch, which is where the markup lives',
        dropped[0]?.parentId === 'and-then',
        JSON.stringify(dropped[0])
      );
    }

    {
      const press = async (key: string, from: string) => {
        selected.length = 0;
        await act(async () => {
          reactRoot.render(
            React.createElement(StructurePanel as any, panelProps(
              [el('section', 'section', [AND, TERNARY])],
              { selectedId: from, onSelect: (id: string) => selected.push(id) }
            ))
          );
          await settle(10);
        });
        await act(async () => {
          window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
          await settle(10);
        });
        return selected[0];
      };
      check('down from the condition reaches what is inside it', (await press('ArrowDown', 'if-and')) === 'hero-command');
      check('and up from there reaches the condition', (await press('ArrowUp', 'hero-command')) === 'if-and');
      check(
        'down from a condition with an else reaches its markup, not a branch row',
        (await press('ArrowDown', 'if-ternary')) === 'signed-in'
      );
      const leftOfElse = await press('ArrowLeft', 't-else');
      check('left from the else reaches the markup beside it', leftOfElse === 'signed-in', String(leftOfElse));
      const outOfElse = await press('ArrowUp', 't-else');
      check('and up from it goes out to the condition', outOfElse === 'if-ternary', String(outOfElse));
    }

    await act(async () => { reactRoot.unmount(); });
    container.remove();
  });

  test('a new condition is the one thing it is', () => {
    const app = fs.readFileSync(path.join(ROOT, 'src', 'App.jsx'), 'utf8');
    const insert = app.slice(app.indexOf("item.type === 'cond'"), app.indexOf("item.type === 'comment'"));
    check("a new condition is `test && (…)`", /op: '&&'/.test(insert), insert.slice(0, 400));
    check('with one branch in it', (insert.match(/kind: 'branch'/g) || []).length === 1, insert.slice(0, 400));
    check('and no else until one is asked for', !/name: 'else'/.test(insert));
  });

  test('a folded comment, on whatever row it belongs to', () => {
    const css = fs.readFileSync(path.join(ROOT, 'src', 'styles.css'), 'utf8');
    const rule = css.slice(css.indexOf('.node-note {'));
    const note = /color:\s*rgba\(([^)]+)\)/.exec(rule.slice(0, rule.indexOf('}')));
    check('the note is written as a colour with alpha', !!note, rule.slice(0, rule.indexOf('}')));
    const [r, g, b, a] = (note?.[1] ?? '0,0,0,1').split(',').map((n) => parseFloat(n));

    const over = (fg: number[], alpha: number, bg: number[]) => fg.map((f, i) => f * alpha + bg[i] * (1 - alpha));
    const lum = (c: number[]) => {
      const [rl, gl, bl] = c.map((v) => {
        const n = v / 255;
        return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * rl + 0.7152 * gl + 0.0722 * bl;
    };
    const ratio = (x: number[], y: number[]) => {
      const [hi, lo] = [lum(x), lum(y)].sort((p, q) => q - p);
      return (hi + 0.05) / (lo + 0.05);
    };
    const panel = [25, 25, 25];
    const greenRow = over([121, 224, 156], 0.16, panel);
    const on = (bg: number[]) => ratio(over([r, g, b], a, bg), bg);

    check('it reads on the panel', on(panel) > 4, on(panel).toFixed(2));
    check('and on a green component row', on(greenRow) > 3.5, on(greenRow).toFixed(2));
    check('while staying quieter than the label beside it', on(panel) < 8, on(panel).toFixed(2));
    const grey = (bg: number[]) => ratio(over([102, 102, 102], 1, bg), bg);
    check(
      'better on green than the flat grey it replaced',
      on(greenRow) > grey(greenRow),
      `${on(greenRow).toFixed(2)} vs ${grey(greenRow).toFixed(2)}`
    );
  });
});
