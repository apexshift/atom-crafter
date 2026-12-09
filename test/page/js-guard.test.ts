// A statement goes into the file when you leave the field, and only if it parses.
// Ported from test/js-guard.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { BindField } from '../../electron-renderer/features/props/PropsPanel.tsx';

type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent { if (typeof C !== 'function') throw new Error('expected component'); return C as LooseComponent; }
import { checkStatement, type StatementCheck } from '../../electron-renderer/page/jsCheck.ts';
import { EditorView } from '@codemirror/view';
describe('js-guard — commit on leave, refuse broken, TS-safe', () => {
  beforeAll(() => {
    Range.prototype.getBoundingClientRect = () =>
      Object.assign(new DOMRect(), { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 });
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true,
      value(): DOMRectList {
        const result: unknown = { length: 0, item: () => null, [Symbol.iterator]: function* () {} };
        if (typeof result !== 'object') throw new Error('expected object');
        if (result === null) throw new Error('expected non-null');
        return result as DOMRectList;
      },
    });
  });

  test('the checker', () => {
    const ok = (code: string) => checkStatement(code).ok;
    expect(ok('const media = "x";'), 'a plain declaration passes').toBe(true);
    expect(ok('const media = a === "card" ? ["card"] : [a];'), 'a ternary passes').toBe(true);
    expect(ok('const media = `--_o: ${o}`;'), 'a template literal passes').toBe(true);
    expect(ok('const rows = await load();'), ['top-level await passes', JSON.stringify(checkStatement('const rows = await load();'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(ok('const media: string = "x";'), ['an annotated declaration passes', JSON.stringify(checkStatement('const media: string = "x";'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(ok('const rows: Array<string> = [];'), ['a generic passes', JSON.stringify(checkStatement('const rows: Array<string> = [];'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(ok('const p: Props["media"] = undefined;'), ['an interface-typed const passes', JSON.stringify(checkStatement('const p: Props["media"] = undefined;'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(ok(''), 'an empty statement passes').toBe(true);

    expect(!ok('const media = "x" ;; ='), 'a stray token fails').toBe(true);
    expect(!ok('const media = '), 'an unfinished statement fails').toBe(true);
    expect(!ok('const media = {'), 'an unclosed brace fails').toBe(true);
    expect(!ok('const media = "x'), ['an unclosed string fails', JSON.stringify(checkStatement('const media = "x'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const stray: StatementCheck = checkStatement('const media = "x" ;; =');
    expect(stray.message?.includes('='), ['a stray token is named', stray.message].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const short: StatementCheck = checkStatement('const media = ');
    expect(/unfinished|stops early/i.test(short.message ?? ''), ['an unfinished statement says so', short.message].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const line: StatementCheck = checkStatement('const a = 1;\nconst b = ;; =');
    expect(/line 2/.test(line.message ?? ''), ['and a multi-line mistake says which line', line.message].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the editor', async () => {
    const START = 'const media = "start";';
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const writes: string[] = [];
    await act(async () => {
      root.render(
        React.createElement(asLoose(BindField), {
          value: { type: 'expr', value: '`${media}`' },
          placeholder: '',
          bindCtx: {},
          dataCtx: {
            frontmatter: `${START}\n`,
            imports: '',
            onSetFrontmatter: (code: string) => writes.push(code),
          },
          onChange: () => {},
        })
      );
    });

    const chip = host.querySelector('.expr-chip');
    expect(!!chip, ['the binding drew a chip', host.innerHTML.slice(0, 160)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => { chip!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
    const editRow = [...document.querySelectorAll('.bind-menu .dp-foot')].find((r) => r.textContent?.includes('Edit media'));
    expect(!!editRow, ['the menu offers to edit it', [...document.querySelectorAll('.bind-menu .dp-foot')].map((r) => r.textContent).join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => { editRow!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    const box = document.querySelector('.var-src');
    expect(!!box, 'the source editor opens').toBe(true);

    const cm = () => box!.querySelector('.expr-input');
    const view = () => { const el = cm(); return el instanceof HTMLElement ? EditorView.findFromDOM(el) : null; };
    const type = async (text: string) => {
      const v = view();
      if (!v) return false;
      await act(async () => {
        v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: text } });
      });
      return true;
    };
    const leaveField = async () => {
      await act(async () => {
        document.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
      });
    };
    const isRed = () => !!cm()?.classList.contains('invalid');
    const message = () => box?.querySelector('.var-src-error')?.textContent?.trim() ?? '';

    expect(await type('const media = "half'), ['typing is possible at all', 'no CodeMirror view to type into'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(writes.length === 0, ['typing writes nothing to the file', JSON.stringify(writes)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!isRed(), ['and nothing is marked yet', 'red before it was ever committed'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await leaveField();
    expect(writes.length === 0, ['leaving a broken statement writes nothing', JSON.stringify(writes)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(isRed(), ['the field goes red', cm()?.className].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(message().length > 0, ['and says what to fix', JSON.stringify(message())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!!document.querySelector('.var-src'), ['the editor stays open to be fixed', 'it closed, taking the message with it'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await type('const media = "half";');
    expect(!isRed(), ['fixing it clears the mark', cm()?.className].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(message() === '', ['and the message goes', JSON.stringify(message())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(writes.length === 0, ['but still nothing is written until the field is left', JSON.stringify(writes)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await leaveField();
    expect(writes.length === 1, ['leaving a good statement writes it', JSON.stringify(writes)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(writes[0]?.includes('const media = "half";'), ['with the statement in it', JSON.stringify(writes[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!document.querySelector('.var-src'), ['and the editor closes', 'still open after a clean commit'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => { root.unmount(); });
    host.remove();
  });
});
