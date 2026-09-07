// A prop that takes a list, edited as a list.
// Ported from test/list-field.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import ListField from '../src/panels/ListField.jsx';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

const ROW = 30;

describe('list-field — a list of things, as a list of rows', () => {
  let rootEl: HTMLDivElement;
  const origGetBoundingClientRect = Element.prototype.getBoundingClientRect;

  beforeAll(() => {
    rootEl = document.createElement('div');
    document.body.appendChild(rootEl);
    Element.prototype.getBoundingClientRect = function () {
      if (!(this as Element).classList?.contains('list-field-row')) {
        return { x: 0, y: 0, width: 200, height: 0, top: 0, left: 0, right: 200, bottom: 0 } as DOMRect;
      }
      const rows = [...(this as Element).parentElement!.querySelectorAll('.list-field-row')];
      const top = rows.indexOf(this as Element) * ROW;
      return { x: 0, y: top, width: 200, height: ROW, top, left: 0, right: 200, bottom: top + ROW } as DOMRect;
    };
  });

  afterAll(() => {
    rootEl.remove();
    Element.prototype.getBoundingClientRect = origGetBoundingClientRect;
  });

  const mount = async (value: string) => {
    const host = document.createElement('div');
    rootEl.appendChild(host);
    const root = createRoot(host);
    const wrote: string[] = [];
    const immediate: boolean[] = [];
    let current = value;

    const render = async () => {
      await act(async () => {
        root.render(
          React.createElement(ListField, {
            value: current,
            placeholder: '',
            onChange: (text: string, now: boolean) => { wrote.push(text); immediate.push(now); current = text; },
          })
        );
      });
    };
    await render();

    const rows = () => [...host.querySelectorAll('.list-field-row')];
    const labels = () => [...host.querySelectorAll('.list-field-text')].map((b) => b.textContent);
    const press = async (el: Element) => {
      await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
      await render();
    };
    const popup = () => document.querySelector('.list-item-editor');
    const fieldNames = () => [...document.querySelectorAll('.list-item-field > span')].map((s) => s.textContent);
    const typeInto = async (text: string, at = 0) => {
      const input = document.querySelectorAll('.list-item-editor input')[at] as HTMLInputElement;
      if (!input) return false;
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        setter.call(input, text);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await render();
      return true;
    };
    const clickAway = async () => {
      await act(async () => { document.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); });
      await render();
    };
    const dragTo = async (from: number, to: number, half: 'top' | 'bottom') => {
      const dt = { effectAllowed: '', setData() {}, getData: () => '' };
      const at = rows()[to].getBoundingClientRect();
      const clientY = at.top + (half === 'top' ? 4 : ROW - 4);
      await act(async () => {
        rows()[from].dispatchEvent(Object.assign(new Event('dragstart', { bubbles: true }), { dataTransfer: dt }));
      });
      await act(async () => {
        rows()[to].dispatchEvent(Object.assign(new Event('dragover', { bubbles: true }), { dataTransfer: dt, clientY }));
      });
      await act(async () => {
        rows()[to].dispatchEvent(Object.assign(new Event('drop', { bubbles: true }), { dataTransfer: dt, clientY }));
      });
    };
    return {
      host, wrote, immediate, rows, labels, render, press, typeInto, popup, fieldNames, clickAway, dragTo,
      add: () => press(host.querySelector('.list-field-add')!),
      input: () => document.querySelector('.list-item-editor input') as HTMLInputElement | null,
      done: async () => { await act(async () => { root.unmount(); }); host.remove(); },
    };
  };

  test('a list of rows', async () => {
    const m = await mount('["Designer", "Developer", "Producer"]');
    check('one row per item', m.rows().length === 3, String(m.rows().length));
    check('showing what is in it', m.labels().join() === 'Designer,Developer,Producer', m.labels().join());
    await m.done();
  });

  test('clicking one to open it', async () => {
    const m = await mount('["Designer", "Developer"]');
    await m.press(m.host.querySelectorAll('.list-field-text')[1]);
    check('a row opens a popup', !!m.popup(), m.host.innerHTML.slice(0, 200));
    check('with one field, called what a word is', m.fieldNames().join() === 'value', m.fieldNames().join());
    await m.typeInto('Engineer');
    check('typing shows on the canvas as it goes', m.wrote[m.wrote.length - 1] === '["Designer", "Engineer"]', JSON.stringify(m.wrote));
    check('but not as the edit yet', m.immediate[m.immediate.length - 1] === false, JSON.stringify(m.immediate));
    await m.clickAway();
    check('closing it is the edit', m.immediate[m.immediate.length - 1] === true, JSON.stringify(m.immediate));
    check('and the popup is gone', !m.popup());
    await m.done();
  });

  test('an item with several fields', async () => {
    const m = await mount('[{ value: "us", label: "United States" }, { value: "ca", label: "Canada" }]');
    check('a row per object', m.rows().length === 2, String(m.rows().length));
    check('named by the field a person reads', m.labels().join() === 'United States,Canada', m.labels().join());
    await m.press(m.host.querySelectorAll('.list-field-text')[1]);
    check('and its fields are the object\'s own', m.fieldNames().join() === 'value,label', m.fieldNames().join());
    await m.typeInto('mx', 0);
    await m.typeInto('Mexico', 1);
    check('each one writes its own key', m.wrote[m.wrote.length - 1] === '[{ value: "us", label: "United States" }, { value: "mx", label: "Mexico" }]', JSON.stringify(m.wrote.slice(-2)));
    await m.done();
  });

  test('an emptied word is written as one', async () => {
    const m = await mount('["Designer", "Developer"]');
    await m.press(m.host.querySelector('.list-field-text')!);
    await m.typeInto('');
    check('an emptied word is written as one', m.wrote[m.wrote.length - 1] === '["", "Developer"]', JSON.stringify(m.wrote));
    await m.clickAway();
    await m.done();
  });

  test('adding a row', async () => {
    const m = await mount('["Designer"]');
    await m.add();
    check('the new item opens a popup', !!m.popup(), m.host.innerHTML.slice(0, 200));
    check('and nothing is written yet', m.wrote.length === 0, JSON.stringify(m.wrote));
    await m.typeInto('Producer');
    check('still nothing while it is being typed', m.wrote.length === 0, JSON.stringify(m.wrote));
    await m.clickAway();
    check('the word is added when the popup closes', m.wrote[m.wrote.length - 1] === '["Designer", "Producer"]', JSON.stringify(m.wrote));
    await m.done();
  });

  test('adding to an empty prop', async () => {
    const m = await mount('');
    check('an unset prop is an empty list', m.rows().length === 0, String(m.rows().length));
    await m.add();
    await m.typeInto('First');
    await m.clickAway();
    check('and the first item makes the array', m.wrote[m.wrote.length - 1] === '["First"]', JSON.stringify(m.wrote));
    await m.done();
  });

  test('a new item in a list of objects', async () => {
    const m = await mount('[{ value: "us", label: "United States" }]');
    await m.add();
    check('a new item is shaped like the list', m.fieldNames().join() === 'value,label', m.fieldNames().join());
    await m.typeInto('ca', 0);
    await m.typeInto('Canada', 1);
    await m.clickAway();
    check('and lands as an object', m.wrote[m.wrote.length - 1] === '[{ value: "us", label: "United States" }, { value: "ca", label: "Canada" }]', JSON.stringify(m.wrote));
    await m.done();
  });

  test('an empty new row writes nothing', async () => {
    const m = await mount('["Designer"]');
    await m.add();
    await m.clickAway();
    check('an empty new row writes nothing', m.wrote.length === 0, JSON.stringify(m.wrote));
    await m.done();
  });

  test('dropping a row removes it', async () => {
    const m = await mount('["Designer", "Developer"]');
    await m.press(m.rows()[0].querySelector('.list-field-remove')!);
    check('the bin takes the row out', m.wrote[m.wrote.length - 1] === '["Developer"]', JSON.stringify(m.wrote));
    await m.done();
  });

  test('dragging a row to the end', async () => {
    const m = await mount('["a", "b", "c"]');
    await m.dragTo(0, 2, 'bottom');
    check('a row dragged to the end goes there', m.wrote[m.wrote.length - 1] === '["b", "c", "a"]', JSON.stringify(m.wrote));
    await m.done();
  });

  test('dragging a row to the front', async () => {
    const m = await mount('["a", "b", "c"]');
    await m.dragTo(2, 0, 'top');
    check('and one dragged to the front', m.wrote[m.wrote.length - 1] === '["c", "a", "b"]', JSON.stringify(m.wrote));
    await m.done();
  });

  test('a drop where it already sits writes nothing', async () => {
    const m = await mount('["a", "b", "c"]');
    await m.dragTo(0, 0, 'bottom');
    check('a drop where it already sits writes nothing', m.wrote.length === 0, JSON.stringify(m.wrote));
    await m.done();
  });

  test('a project that writes single quotes keeps them', async () => {
    const m = await mount("['a', 'b']");
    await m.add();
    await m.typeInto('c');
    await m.clickAway();
    check('a project that writes single quotes keeps them', m.wrote[m.wrote.length - 1] === "['a', 'b', 'c']", JSON.stringify(m.wrote));
    await m.done();
  });

  describe('PropsPanel source checks', () => {
    test('array prop shows the list', () => {
      const panel = fs.readFileSync(path.join(ROOT, 'src', 'panels', 'PropsPanel.jsx'), 'utf8');
      check('an array prop shows the list rather than a code field', /if \(type === 'code' && !showExpr && \(value === undefined \|\| arrayItems\(str\)\)\)/.test(panel), 'the list is not reached');
      check('a list is something the control can write, so `{}` is a toggle', /if \(field\.type === 'code'\) return arrayItems\(src\) === null;/.test(panel), 'an array would always open as an expression');
      check('and the way back keeps the value', /if \(field\.type === 'code' && arrayItems\(src\)\) return \{ type: 'expr', value: src \};/.test(panel), 'coming back from the code editor would drop the prop');
      check('the toggle calls it a list', /field\.type === 'code'\) return 'list'/.test(panel));
    });
  });
});
