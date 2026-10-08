// Pressing Enter in a value field.
// Ported from test/enter-stays.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import SizeSection from '../src/style-panel/SizeSection.tsx';
import { StylePanelContext } from '../src/style-panel/StylePanelContext.tsx';
import { commitInPlace } from '../src/style-panel/lib/commit-in-place.ts';
describe('enter-stays — type, Enter, arrow, Enter', () => {
  let rootEl: HTMLDivElement;
  let reactRoot: ReturnType<typeof createRoot>;
  const committed: string[] = [];
  let field: HTMLInputElement | null;

  const origGetBoundingClientRect = Element.prototype.getBoundingClientRect;

  beforeAll(async () => {
    vi.stubGlobal('bridge', { listAssets: async () => ({ entries: [] }) });
    Element.prototype.getBoundingClientRect = function () {
      return Object.assign(new DOMRect(), { x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 20, width: 100, height: 20 });
    };

    rootEl = document.createElement('div');
    document.body.appendChild(rootEl);
    reactRoot = createRoot(rootEl);

    const ctx = {
      read: () => undefined,
      busy: false,
      setProp: (prop: string, value: string): void => { committed.push(`${prop}=${value}`); },
      clearProp: (prop: string | string[]): void => { committed.push(`${prop}=cleared`); },
      liveSetProp: () => {},
      onProvenance: () => {},
      onSelectSelector: () => {},
      activeSelector: '',
      sourceSel: null,
      currentBreakpoint: 'xxl',
      effectiveSource: 'embed' as const,
      embedList: [],
    };

    await act(async () => {
      reactRoot.render(
        React.createElement(StylePanelContext.Provider, { value: ctx },
          React.createElement(SizeSection))
      );
    });
    field = rootEl.querySelector('input[data-prop="max-width"]');
  });

  afterAll(async () => {
    await act(async () => { reactRoot.unmount(); });
    rootEl.remove();
    Element.prototype.getBoundingClientRect = origGetBoundingClientRect;
    vi.unstubAllGlobals();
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
    expect(field != null, 'the Max W field is there').toBe(true);
  });

  test('Enter commits and leaves the field focused', async () => {
    await act(async () => { field!.focus(); });
    await type('20rem');
    await press('Enter');

    expect(committed.includes('max-width=20rem'), ['Enter commits the value', committed.join(',')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(document.activeElement === field, ['and leaves the field focused', String(document.activeElement?.tagName)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(field!.value === '20rem', ['with the value still in it', field!.value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(field!.selectionStart === '20rem'.length, ['and the caret where it was', `${field!.selectionStart}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('arrow keys step the value after Enter', async () => {
    await press('ArrowUp');
    expect(field!.value === '21rem', ['an arrow key then steps the value', field!.value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await press('ArrowDown', { shiftKey: true });
    expect(field!.value === '20rem', ['shift snaps to the nearest ten', field!.value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await press('ArrowUp', { altKey: true });
    expect(field!.value === '20.0625rem', ['option nudges a rem by one pixel', field!.value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('Enter commits what arrows made, and keeps focus', async () => {
    const before = committed.length;
    await press('Enter');
    expect(committed.length === before + 1 && committed[committed.length - 1] === 'max-width=20.0625rem', ['Enter commits what the arrows made of it', committed[committed.length - 1]].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(document.activeElement === field, 'and still does not throw the field away').toBe(true);
  });

  test('blurring commits and leaves the field', async () => {
    await act(async () => { field!.blur(); });
    expect(committed[committed.length - 1] === 'max-width=20.0625rem', ['blurring commits as it always did', committed[committed.length - 1]].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(document.activeElement !== field, ['and leaves the field', String(document.activeElement?.tagName)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('commitInPlace handles a field with no caret', () => {
    const odd = document.createElement('input');
    odd.type = 'color';
    document.body.appendChild(odd);
    let threw = false;
    try { commitInPlace(odd); } catch { threw = true; }
    expect(!threw, 'a field with no caret is handled').toBe(true);
    odd.remove();
  });
});
