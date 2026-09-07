// Pressing Enter in a value field.
// Ported from test/enter-stays.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import SizeSection from '../src/style-panel/SizeSection.tsx';
import { commitInPlace } from '../src/style-panel/lib/commit-in-place.ts';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

describe('enter-stays — type, Enter, arrow, Enter', () => {
  let rootEl: HTMLDivElement;
  let reactRoot: ReturnType<typeof createRoot>;
  const committed: string[] = [];
  let field: HTMLInputElement | null;

  const origGetBoundingClientRect = Element.prototype.getBoundingClientRect;

  beforeAll(async () => {
    (window as any).avb = { listAssets: async () => ({ entries: [] }) };
    Element.prototype.getBoundingClientRect = function () {
      return { x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 20, width: 100, height: 20 } as DOMRect;
    };

    rootEl = document.createElement('div');
    document.body.appendChild(rootEl);
    reactRoot = createRoot(rootEl);

    const props = {
      read: () => undefined,
      busy: false,
      setProp: (prop: string, value: string) => committed.push(`${prop}=${value}`),
      clearProp: (prop: string) => committed.push(`${prop}=cleared`),
      liveSetProp: () => {},
      onProvenance: () => {},
      onSelectSelector: () => {},
    };

    await act(async () => { reactRoot.render(React.createElement(SizeSection, props)); });
    field = rootEl.querySelector('input[data-prop="max-width"]');
  });

  afterAll(async () => {
    await act(async () => { reactRoot.unmount(); });
    rootEl.remove();
    Element.prototype.getBoundingClientRect = origGetBoundingClientRect;
    delete (window as any).avb;
  });

  const type = async (text: string) => {
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(field, text);
      field!.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  const press = async (key: string, init: KeyboardEventInit = {}) => {
    await act(async () => {
      field!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
    });
  };

  test('the Max W field is there', () => {
    check('the Max W field is there', field != null);
  });

  test('Enter commits and leaves the field focused', async () => {
    await act(async () => { field!.focus(); });
    await type('20rem');
    await press('Enter');

    check('Enter commits the value', committed.includes('max-width=20rem'), committed.join(','));
    check('and leaves the field focused', document.activeElement === field, String(document.activeElement?.tagName));
    check('with the value still in it', field!.value === '20rem', field!.value);
    check('and the caret where it was', field!.selectionStart === '20rem'.length, `${field!.selectionStart}`);
  });

  test('arrow keys step the value after Enter', async () => {
    await press('ArrowUp');
    check('an arrow key then steps the value', field!.value === '21rem', field!.value);
    await press('ArrowDown', { shiftKey: true });
    check('shift snaps to the nearest ten', field!.value === '20rem', field!.value);
    await press('ArrowUp', { altKey: true });
    check('option nudges a rem by one pixel', field!.value === '20.0625rem', field!.value);
  });

  test('Enter commits what arrows made, and keeps focus', async () => {
    const before = committed.length;
    await press('Enter');
    check('Enter commits what the arrows made of it', committed.length === before + 1 && committed[committed.length - 1] === 'max-width=20.0625rem', committed[committed.length - 1]);
    check('and still does not throw the field away', document.activeElement === field);
  });

  test('blurring commits and leaves the field', async () => {
    await act(async () => { field!.blur(); });
    check('blurring commits as it always did', committed[committed.length - 1] === 'max-width=20.0625rem', committed[committed.length - 1]);
    check('and leaves the field', document.activeElement !== field, String(document.activeElement?.tagName));
  });

  test('commitInPlace handles a field with no caret', () => {
    const odd = document.createElement('input');
    odd.type = 'color';
    document.body.appendChild(odd);
    let threw = false;
    try { commitInPlace(odd); } catch { threw = true; }
    check('a field with no caret is handled', !threw);
    odd.remove();
  });
});
