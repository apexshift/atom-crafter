// A prop that takes a list, edited as a list.
// Ported from test/list-field.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import ListField from '../../electron-renderer/primitives/ListField.jsx';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const ROW = 30;

describe('list-field — a list of things, as a list of rows', () => {
  let rootEl: HTMLDivElement;
  const origGetBoundingClientRect = Element.prototype.getBoundingClientRect;

  beforeAll(() => {
    rootEl = document.createElement('div');
    document.body.appendChild(rootEl);
    Element.prototype.getBoundingClientRect = function (this: Element) {
      if (!this.classList?.contains('list-field-row')) {
        const r: DOMRect = { x: 0, y: 0, width: 200, height: 0, left: 0, top: 0, right: 200, bottom: 0, toJSON: () => ({}) };
        return r;
      }
      const rows = [...this.parentElement!.querySelectorAll('.list-field-row')];
      const top = rows.indexOf(this) * ROW;
      const r: DOMRect = { x: 0, y: top, width: 200, height: ROW, left: 0, top, right: 200, bottom: top + ROW, toJSON: () => ({}) };
      return r;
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
      const input = document.querySelectorAll<HTMLInputElement>('.list-item-editor input')[at];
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
      input: () => document.querySelector<HTMLInputElement>('.list-item-editor input'),
      done: async () => { await act(async () => { root.unmount(); }); host.remove(); },
    };
  };

  test('a list of rows', async () => {
    const m = await mount('["Designer", "Developer", "Producer"]');
    expect(m.rows().length === 3, ['one row per item', String(m.rows().length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(m.labels().join() === 'Designer,Developer,Producer', ['showing what is in it', m.labels().join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('clicking one to open it', async () => {
    const m = await mount('["Designer", "Developer"]');
    await m.press(m.host.querySelectorAll('.list-field-text')[1]);
    expect(!!m.popup(), ['a row opens a popup', m.host.innerHTML.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(m.fieldNames().join() === 'value', ['with one field, called what a word is', m.fieldNames().join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.typeInto('Engineer');
    expect(m.wrote[m.wrote.length - 1] === '["Designer", "Engineer"]', ['typing shows on the canvas as it goes', JSON.stringify(m.wrote)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(m.immediate[m.immediate.length - 1] === false, ['but not as the edit yet', JSON.stringify(m.immediate)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.clickAway();
    expect(m.immediate[m.immediate.length - 1] === true, ['closing it is the edit', JSON.stringify(m.immediate)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!m.popup(), 'and the popup is gone').toBe(true);
    await m.done();
  });

  test('an item with several fields', async () => {
    const m = await mount('[{ value: "us", label: "United States" }, { value: "ca", label: "Canada" }]');
    expect(m.rows().length === 2, ['a row per object', String(m.rows().length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(m.labels().join() === 'United States,Canada', ['named by the field a person reads', m.labels().join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.press(m.host.querySelectorAll('.list-field-text')[1]);
    expect(m.fieldNames().join() === 'value,label', ['and its fields are the object\'s own', m.fieldNames().join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.typeInto('mx', 0);
    await m.typeInto('Mexico', 1);
    expect(m.wrote[m.wrote.length - 1] === '[{ value: "us", label: "United States" }, { value: "mx", label: "Mexico" }]', ['each one writes its own key', JSON.stringify(m.wrote.slice(-2))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('an emptied word is written as one', async () => {
    const m = await mount('["Designer", "Developer"]');
    await m.press(m.host.querySelector('.list-field-text')!);
    await m.typeInto('');
    expect(m.wrote[m.wrote.length - 1] === '["", "Developer"]', ['an emptied word is written as one', JSON.stringify(m.wrote)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.clickAway();
    await m.done();
  });

  test('adding a row', async () => {
    const m = await mount('["Designer"]');
    await m.add();
    expect(!!m.popup(), ['the new item opens a popup', m.host.innerHTML.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(m.wrote.length === 0, ['and nothing is written yet', JSON.stringify(m.wrote)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.typeInto('Producer');
    expect(m.wrote.length === 0, ['still nothing while it is being typed', JSON.stringify(m.wrote)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.clickAway();
    expect(m.wrote[m.wrote.length - 1] === '["Designer", "Producer"]', ['the word is added when the popup closes', JSON.stringify(m.wrote)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('adding to an empty prop', async () => {
    const m = await mount('');
    expect(m.rows().length === 0, ['an unset prop is an empty list', String(m.rows().length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.add();
    await m.typeInto('First');
    await m.clickAway();
    expect(m.wrote[m.wrote.length - 1] === '["First"]', ['and the first item makes the array', JSON.stringify(m.wrote)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('a new item in a list of objects', async () => {
    const m = await mount('[{ value: "us", label: "United States" }]');
    await m.add();
    expect(m.fieldNames().join() === 'value,label', ['a new item is shaped like the list', m.fieldNames().join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.typeInto('ca', 0);
    await m.typeInto('Canada', 1);
    await m.clickAway();
    expect(m.wrote[m.wrote.length - 1] === '[{ value: "us", label: "United States" }, { value: "ca", label: "Canada" }]', ['and lands as an object', JSON.stringify(m.wrote)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('an empty new row writes nothing', async () => {
    const m = await mount('["Designer"]');
    await m.add();
    await m.clickAway();
    expect(m.wrote.length === 0, ['an empty new row writes nothing', JSON.stringify(m.wrote)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('dropping a row removes it', async () => {
    const m = await mount('["Designer", "Developer"]');
    await m.press(m.rows()[0].querySelector('.list-field-remove')!);
    expect(m.wrote[m.wrote.length - 1] === '["Developer"]', ['the bin takes the row out', JSON.stringify(m.wrote)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('dragging a row to the end', async () => {
    const m = await mount('["a", "b", "c"]');
    await m.dragTo(0, 2, 'bottom');
    expect(m.wrote[m.wrote.length - 1] === '["b", "c", "a"]', ['a row dragged to the end goes there', JSON.stringify(m.wrote)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('dragging a row to the front', async () => {
    const m = await mount('["a", "b", "c"]');
    await m.dragTo(2, 0, 'top');
    expect(m.wrote[m.wrote.length - 1] === '["c", "a", "b"]', ['and one dragged to the front', JSON.stringify(m.wrote)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('a drop where it already sits writes nothing', async () => {
    const m = await mount('["a", "b", "c"]');
    await m.dragTo(0, 0, 'bottom');
    expect(m.wrote.length === 0, ['a drop where it already sits writes nothing', JSON.stringify(m.wrote)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('a project that writes single quotes keeps them', async () => {
    const m = await mount("['a', 'b']");
    await m.add();
    await m.typeInto('c');
    await m.clickAway();
    expect(m.wrote[m.wrote.length - 1] === "['a', 'b', 'c']", ['a project that writes single quotes keeps them', JSON.stringify(m.wrote)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  describe('PropsPanel source checks', () => {
    test('array prop shows the list', () => {
      // PropsPanel.tsx was decomposed into single-responsibility modules (see
      // wayfinder #260 / #275); this rule now lives in PropField.tsx.
      const panel = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'features', 'props', 'PropField.tsx'), 'utf8');
      expect(/if \(type === 'code' && !showExpr && \(value === undefined \|\| arrayItems\(str\)\)\)/.test(panel), ['an array prop shows the list rather than a code field', 'the list is not reached'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/if \(field\.type === 'code'\) return arrayItems\(src\) === null;/.test(panel), ['a list is something the control can write, so `{}` is a toggle', 'an array would always open as an expression'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/if \(field\.type === 'code' && arrayItems\(src\)\) return \{ type: 'expr', value: src \};/.test(panel), ['and the way back keeps the value', 'coming back from the code editor would drop the prop'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/field\.type === 'code'\) return 'list'/.test(panel), 'the toggle calls it a list').toBe(true);
    });
  });
});
