// A statement goes into the file when you leave the field, and only if it parses.
// Ported from test/js-guard.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { BindField } from '../src/panels/PropsPanel.jsx';
import { checkStatement } from '../src/jsCheck.js';
import { EditorView } from '@codemirror/view';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

describe('js-guard — commit on leave, refuse broken, TS-safe', () => {
  beforeAll(() => {
    Range.prototype.getBoundingClientRect = () =>
      ({ x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 } as DOMRect);
    Range.prototype.getClientRects = () =>
      ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} } as unknown as DOMRectList);
  });

  test('the checker', () => {
    const ok = (code: string) => checkStatement(code).ok;
    check('a plain declaration passes', ok('const media = "x";'));
    check('a ternary passes', ok('const media = a === "card" ? ["card"] : [a];'));
    check('a template literal passes', ok('const media = `--_o: ${o}`;'));
    check('top-level await passes', ok('const rows = await load();'), JSON.stringify(checkStatement('const rows = await load();')));
    check('an annotated declaration passes', ok('const media: string = "x";'), JSON.stringify(checkStatement('const media: string = "x";')));
    check('a generic passes', ok('const rows: Array<string> = [];'), JSON.stringify(checkStatement('const rows: Array<string> = [];')));
    check('an interface-typed const passes', ok('const p: Props["media"] = undefined;'), JSON.stringify(checkStatement('const p: Props["media"] = undefined;')));
    check('an empty statement passes', ok(''));

    check('a stray token fails', !ok('const media = "x" ;; ='));
    check('an unfinished statement fails', !ok('const media = '));
    check('an unclosed brace fails', !ok('const media = {'));
    check('an unclosed string fails', !ok('const media = "x'), JSON.stringify(checkStatement('const media = "x')));

    const stray = checkStatement('const media = "x" ;; =');
    check('a stray token is named', stray.message.includes('='), stray.message);
    const short = checkStatement('const media = ');
    check('an unfinished statement says so', /unfinished|stops early/i.test(short.message), short.message);
    const line = checkStatement('const a = 1;\nconst b = ;; =');
    check('and a multi-line mistake says which line', /line 2/.test(line.message), line.message);
  });

  test('the editor', async () => {
    const START = 'const media = "start";';
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const writes: string[] = [];
    await act(async () => {
      root.render(
        React.createElement(BindField as any, {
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
    check('the binding drew a chip', !!chip, host.innerHTML.slice(0, 160));
    await act(async () => { chip!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
    const editRow = [...document.querySelectorAll('.bind-menu .dp-foot')].find((r) => r.textContent?.includes('Edit media'));
    check('the menu offers to edit it', !!editRow, [...document.querySelectorAll('.bind-menu .dp-foot')].map((r) => r.textContent).join(' | '));
    await act(async () => { editRow!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    const box = document.querySelector('.var-src');
    check('the source editor opens', !!box);

    const cm = () => box!.querySelector('.expr-input');
    const view = () => { const el = cm(); return el ? EditorView.findFromDOM(el as HTMLElement) : null; };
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

    check('typing is possible at all', await type('const media = "half'), 'no CodeMirror view to type into');

    check('typing writes nothing to the file', writes.length === 0, JSON.stringify(writes));
    check('and nothing is marked yet', !isRed(), 'red before it was ever committed');

    await leaveField();
    check('leaving a broken statement writes nothing', writes.length === 0, JSON.stringify(writes));
    check('the field goes red', isRed(), cm()?.className);
    check('and says what to fix', message().length > 0, JSON.stringify(message()));
    check('the editor stays open to be fixed', !!document.querySelector('.var-src'), 'it closed, taking the message with it');

    await type('const media = "half";');
    check('fixing it clears the mark', !isRed(), cm()?.className);
    check('and the message goes', message() === '', JSON.stringify(message()));
    check('but still nothing is written until the field is left', writes.length === 0, JSON.stringify(writes));

    await leaveField();
    check('leaving a good statement writes it', writes.length === 1, JSON.stringify(writes));
    check('with the statement in it', writes[0]?.includes('const media = "half";'), JSON.stringify(writes[0]));
    check('and the editor closes', !document.querySelector('.var-src'), 'still open after a clean commit');

    await act(async () => { root.unmount(); });
    host.remove();
  });
});
