// Which press opens what, on a style-panel field.
// Ported from test/varconnect-open.js — uses Vitest jsdom + React + vi.mock.

import { beforeEach, vi } from 'vitest';

const { catalog } = vi.hoisted(() => {
  const catalog: Array<Record<string, unknown>> = [];
  return { catalog };
});

const BRAND = { name: 'brand', collection: 'Colors', group: '', value: '#f00', binding: 'var(--brand)', kind: 'Color' };

vi.mock('../../electron-renderer/features/style-panel/lib/embed-sources', () => ({
  streamProjectVariables: async (_reader: unknown, onAdd: (v: Record<string, unknown>) => void) => {
    for (const v of catalog) onAdd(v);
    return [];
  },
}));

import React from 'react';
import { resetSharedVarsCache } from '../../electron-renderer/features/style-panel/lib/shared-project-vars';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import VariableConnect from '../../electron-renderer/features/style-panel/VariableConnect.tsx';
type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent { if (typeof C !== 'function') throw new Error('expected component'); return C as LooseComponent; }
describe('varconnect-open — which press opens what, on a style-panel field', () => {
  beforeEach(() => {
    catalog.splice(0, catalog.length, BRAND);
    resetSharedVarsCache();
  });

  const setOverflow = (root: Element, over: boolean) => {
    for (const el of root.querySelectorAll('input, .embed-editor_varconnect-editor')) {
      Object.defineProperty(el, 'clientWidth', { value: 100, configurable: true });
      Object.defineProperty(el, 'scrollWidth', { value: over ? 400 : 100, configurable: true });
    }
  };

  const press = (el: EventTarget) => {
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  };
  const clickIt = (el: EventTarget) => {
    press(el);
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  };

  const mount = async (value: string, opts: Record<string, unknown> = {}) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const picked: string[] = [];
    await act(async () => {
      root.render(
        React.createElement(
          asLoose(VariableConnect),
          { onPick: (v: string) => picked.push(v), ariaLabel: 'Height', prop: 'height', ...opts },
          React.createElement('input', { className: 'u-input', value, onChange() {} })
        )
      );
    });
    const done = async () => {
      await act(async () => { root.unmount(); });
      host.remove();
    };
    return { host, picked, root, done };
  };

  const bigOpen = () => !!document.querySelector('.var-custom');

  test('pressing the dot, on a value too long for its field', async () => {
    const { host, done } = await mount('calc(2rem + )');
    setOverflow(host, true);
    const dot = host.querySelector('.embed-editor_varconnect-dot');
    expect(!!dot, 'the dot is there to press').toBe(true);
    await act(async () => { clickIt(dot!); });
    expect(!bigOpen(), ['pressing the dot does not open the value editor', 'the big editor swallowed the dot press'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const glyph = dot!.querySelector('svg *') || dot!.querySelector('svg');
    expect(!!glyph, 'the dot has a glyph inside it').toBe(true);
    await act(async () => { clickIt(glyph!); });
    expect(!bigOpen(), ['pressing the glyph inside the dot does not open it either', 'a press on the icon inside the dot was taken as a press on the field'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await done();
  });

  test('pressing the field itself', async () => {
    const { host, done } = await mount('calc(2rem + 100px)');
    setOverflow(host, true);
    const field = host.querySelector('.embed-editor_varconnect-editor') || host.querySelector('input');
    await act(async () => { press(field!); });
    expect(bigOpen(), 'pressing an overflowing field opens the value editor').toBe(true);
    await done();
  });

  test('a value that fits is edited in place', async () => {
    const { host, done } = await mount('2rem');
    setOverflow(host, false);
    const field = host.querySelector('.embed-editor_varconnect-editor') || host.querySelector('input');
    await act(async () => { press(field!); });
    expect(!bigOpen(), 'a value that fits is edited in place').toBe(true);
    await done();
  });

  test('= opens the value editor even when the value fits', async () => {
    const { host, done } = await mount('2rem');
    setOverflow(host, false);
    const field = host.querySelector('.embed-editor_varconnect-editor') || host.querySelector('input');
    await act(async () => {
      field!.dispatchEvent(new KeyboardEvent('keydown', { key: '=', bubbles: true, cancelable: true }));
    });
    expect(bigOpen(), '= opens the value editor even when the value fits').toBe(true);
    await done();
  });

  test('a press truly outside still closes the big editor', async () => {
    const { host, done } = await mount('calc(2rem + )');
    setOverflow(host, true);
    const field = host.querySelector('.embed-editor_varconnect-editor') || host.querySelector('input');
    await act(async () => { press(field!); });
    expect(bigOpen(), 'the big editor is open to start with').toBe(true);

    const outside = document.createElement('div');
    document.body.appendChild(outside);
    await act(async () => { press(outside); });
    expect(!bigOpen(), 'a press truly outside still closes it').toBe(true);
    outside.remove();
    await done();
  });

  test('pressing a variable in the picker leaves the editor open', async () => {
    const { host, done } = await mount('calc(2rem + )');
    setOverflow(host, true);
    const field = host.querySelector('.embed-editor_varconnect-editor') || host.querySelector('input');
    await act(async () => { press(field!); });
    expect(bigOpen(), 'the big editor opened').toBe(true);

    const picker = document.createElement('div');
    picker.className = 'embed-editor_varpicker';
    const row = document.createElement('button');
    picker.appendChild(row);
    document.body.appendChild(picker);
    await act(async () => { press(row); });
    expect(bigOpen(), ['pressing a variable in the picker leaves the editor open', 'the editor closed on its own picker — the pick would be thrown away'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    picker.remove();
    await done();
  });

  test('the caret survives the press on the dot', async () => {
    const { host, picked, done } = await mount('calc(2rem + 10px)');
    setOverflow(host, false);
    const input = host.querySelector<HTMLInputElement>('input')!;

    const at = 'calc(2rem + '.length;
    input.setSelectionRange(at, at);
    await act(async () => {
      input.dispatchEvent(new Event('select', { bubbles: true }));
    });

    const dot = host.querySelector('.embed-editor_varconnect-dot')!;
    input.focus();
    await act(async () => { press(dot); });
    const activeClass = document.activeElement instanceof HTMLElement ? document.activeElement.className : '';
    expect(document.activeElement === input, ['the press on the dot does not move focus off the field', `focus went to ${activeClass}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => {
      dot.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      dot.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const picker = document.querySelector('.embed-editor_varpicker');
    expect(!!picker, 'the picker opened').toBe(true);

    const option = picker && picker.querySelector('.embed-editor_varpicker-item');
    expect(!!option, ['the picker has a variable to press', picker ? picker.innerHTML.slice(0, 200) : 'no picker'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    if (option) {
      await act(async () => { clickIt(option); });
      expect(picked.length === 1, ['picking wrote a value', JSON.stringify(picked)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(picked[0] === 'calc(2rem + var(--brand)10px)', ['the variable landed where the caret was', JSON.stringify(picked[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(String(picked[0]).startsWith('calc('), ['and the expression survived', JSON.stringify(picked[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
    await done();
  });

  test('picking a variable from inside the big editor, end to end', async () => {
    const { host, done } = await mount('calc(2rem + )');
    setOverflow(host, true);
    const field = host.querySelector('.embed-editor_varconnect-editor') || host.querySelector('input');
    await act(async () => { press(field!); });
    expect(bigOpen(), 'the big editor opened on the long value').toBe(true);

    const box = document.querySelector('.var-custom');
    const inner = box && box.querySelector('.embed-editor_varconnect-dot');
    expect(!!inner, ['the big editor has its own dot', box ? 'no dot in the box' : 'no box'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    if (inner) {
      await act(async () => { clickIt(inner); });
      const picker = document.querySelector('.embed-editor_varpicker');
      expect(!!picker, 'its picker opens').toBe(true);
      const option = picker && picker.querySelector('.embed-editor_varpicker-item');
      expect(!!option, 'with a variable in it').toBe(true);
      if (option) {
        await act(async () => { clickIt(option); });
        const shown = box!.querySelector('.embed-editor_varconnect-editor');
        const text = shown ? shown.textContent : '';
        expect(text!.includes('calc('), ['the expression is not wiped', JSON.stringify(text)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
        expect(/brand/.test(text || ''), ['and the variable arrived', JSON.stringify(text)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      }
    }
    await done();
  });

  test('the field is ahead of the prop', async () => {
    const { host, picked, done } = await mount('70rem', { code: true });
    const richRaw = host.querySelector('.embed-editor_varconnect-editor');
    const rich = richRaw instanceof HTMLElement ? richRaw : null;
    expect(!!rich, 'the rich field is the one on screen').toBe(true);

    rich!.textContent = 'calc(2rem + )';
    await act(async () => {
      rich!.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const dot = host.querySelector('.embed-editor_varconnect-dot');
    await act(async () => { clickIt(dot!); });
    const option = document.querySelector('.embed-editor_varpicker .embed-editor_varpicker-item');
    expect(!!option, 'the picker opened over the edited field').toBe(true);
    if (option) {
      await act(async () => { clickIt(option); });
      expect(picked.length === 1, ['a value was written', JSON.stringify(picked)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(String(picked[0]).includes('calc('), ['the typed expression is not wiped', JSON.stringify(picked[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(String(picked[0]).includes('var(--brand)'), ['and the variable is in the result', JSON.stringify(picked[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(picked[0] === 'calc(2rem + )var(--brand)', ['the fallback appends rather than wiping', JSON.stringify(picked[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
    await done();
  });

  test('choosing a variable on a value that overflows its field', async () => {
    const { host, picked, done } = await mount('calc(2rem + 100px + 4vw + 12rem)', { code: true });
    setOverflow(host, true);
    await act(async () => { clickIt(host.querySelector('.embed-editor_varconnect-dot')!); });
    expect(!!document.querySelector('.embed-editor_varpicker'), 'the picker opens from the dot').toBe(true);
    const row = [...document.querySelectorAll('button')].find((b) => /brand/.test(b.textContent || ''));
    expect(!!row, 'it lists a variable').toBe(true);
    if (row) {
      await act(async () => { clickIt(row); });
      expect(picked.length === 1, ['choosing one applies it', JSON.stringify(picked)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!bigOpen(), ['and does not open the big editor instead', 'the value editor swallowed the pick'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
    await done();
  });

  test('where a picked variable lands', async () => {
    const { host, picked, done } = await mount('calc(2rem + )', { code: true });
    const fieldRaw = host.querySelector('.embed-editor_varconnect-editor');
    const field = fieldRaw instanceof HTMLElement ? fieldRaw : null;
    expect(!!field, 'the value edits in the rich field').toBe(true);
    const findParen = (n: Node): Text | null => {
      if (n instanceof Text && n.textContent?.includes(')')) return n;
      for (const c of n.childNodes) {
        const r = findParen(c);
        if (r) return r;
      }
      return null;
    };
    await act(async () => {
      field!.focus();
      const node = findParen(field!);
      const range = document.createRange();
      range.setStart(node!, node!.textContent!.indexOf(')'));
      range.collapse(true);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
      field!.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    await act(async () => {
      window.getSelection()?.removeAllRanges();
      const wrap = host.querySelector('.embed-editor_varconnect');
      wrap!.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      wrap!.dispatchEvent(new Event('select', { bubbles: true }));
    });
    await act(async () => {
      clickIt(host.querySelector('.embed-editor_varconnect-dot')!);
    });
    const row = [...document.querySelectorAll('button')].find((b) => /brand/.test(b.textContent || ''));
    expect(!!row, 'the picker lists a variable to choose').toBe(true);
    if (row) {
      await act(async () => { clickIt(row); });
      expect(picked[0] === 'calc(2rem + var(--brand))', ['the variable goes in at the caret, not on the end', JSON.stringify(picked)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
    await done();
  });

  const chooserCount = () => document.querySelectorAll('.embed-editor_varpicker').length;
  const offeredNames = () => [...document.querySelectorAll('.embed-editor_varpicker-item-name')].map((el) => el.textContent ?? '');

  function setCaret(field: HTMLElement, text: string) {
    field.textContent = text;
    const node = field.firstChild;
    if (!(node instanceof Text)) throw new Error('field has no text');
    const range = document.createRange();
    range.setStart(node, text.length);
    range.collapse(true);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }

  async function pressKey(field: EventTarget, key: string) {
    await act(async () => {
      field.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    });
  }

  async function pickNamed(name: string) {
    const row = [...document.querySelectorAll('button')].find((b) => (
      b.querySelector('.embed-editor_varpicker-item-name')?.textContent === name
    ));
    expect(row, `the chooser lists ${name}`).toBeTruthy();
    await act(async () => { clickIt(row!); });
  }

  let typed: Array<{ name: string; type: string }> = [];

  async function loadTypedCatalog() {
    const sources = await vi.importActual<typeof import('../../electron-renderer/features/style-panel/lib/embed-sources')>(
      '../../electron-renderer/features/style-panel/lib/embed-sources',
    );
    const row = (name: string, value: string) => ({
      name,
      collection: 'Tokens',
      group: '',
      value,
      binding: `var(--${name})`,
      type: sources.inferVariableType(name, value),
    });
    const vars = [
      row('ink', '#00f'),
      row('space', '12px'),
      row('label', 'inherit'),
      row('token', 'hello'),
      row('font-family', '"Inter", sans-serif'),
    ];
    typed = vars.map((v) => ({ name: v.name, type: v.type }));
    catalog.splice(0, catalog.length, ...vars);
    resetSharedVarsCache();
  }

  test('typing var( opens the chooser and the pick writes one value', async () => {
    const { host, picked, done } = await mount('calc(100% - )', { code: true });
    const field = host.querySelector<HTMLElement>('.embed-editor_varconnect-editor');
    expect(field, 'the value edits in the rich field').toBeTruthy();
    field!.focus();
    setCaret(field!, 'calc(100% - )var');
    await pressKey(field!, '(');
    expect(chooserCount(), 'typing var( opens the chooser').toBe(1);
    await pickNamed('brand');
    expect(picked).toEqual(['calc(100% - )var(--brand)']);
    expect(chooserCount(), 'the chooser closes after the pick').toBe(0);
    await done();
  });

  test('typing -- opens the chooser and the pick writes one value', async () => {
    const { host, picked, done } = await mount('calc(100% - )', { code: true });
    const field = host.querySelector<HTMLElement>('.embed-editor_varconnect-editor');
    expect(field, 'the value edits in the rich field').toBeTruthy();
    field!.focus();
    setCaret(field!, 'calc(100% - )-');
    await pressKey(field!, '-');
    expect(chooserCount(), 'typing -- opens the chooser').toBe(1);
    await pickNamed('brand');
    expect(picked).toEqual(['calc(100% - )var(--brand)']);
    expect(chooserCount(), 'the chooser closes after the pick').toBe(0);
    await done();
  });

  test('a parenthesis or one hyphen does not open the chooser', async () => {
    const { host, done } = await mount('16px', { code: true });
    const field = host.querySelector<HTMLElement>('.embed-editor_varconnect-editor')!;
    field.focus();
    setCaret(field, '16px');
    await pressKey(field, '(');
    expect(chooserCount(), 'a parenthesis without var does not open the chooser').toBe(0);
    setCaret(field, '16px');
    await pressKey(field, '-');
    expect(chooserCount(), 'one hyphen does not open the chooser').toBe(0);
    await done();
  });

  test('the chooser already open from the dot stays the only one', async () => {
    const { host, done } = await mount('16px', { code: true });
    await act(async () => { clickIt(host.querySelector('.embed-editor_varconnect-dot')!); });
    expect(chooserCount(), 'the dot opens the chooser').toBe(1);
    const field = host.querySelector<HTMLElement>('.embed-editor_varconnect-editor')!;
    field.focus();
    setCaret(field, '16pxvar');
    await pressKey(field, '(');
    expect(chooserCount(), 'typing var( does not open a second chooser').toBe(1);
    await done();
  });

  test('a plain value field opens the chooser from var(', async () => {
    const { host, done } = await mount('16px');
    const input = host.querySelector<HTMLInputElement>('input');
    expect(input, 'the plain field is the input').toBeTruthy();
    input!.focus();
    input!.value = '16pxvar';
    input!.setSelectionRange('16pxvar'.length, '16pxvar'.length);
    await pressKey(input!, '(');
    expect(chooserCount(), 'typing var( in a plain field opens the chooser').toBe(1);
    await done();
  });

  test('a color field offers an untyped custom property and hides a known type that does not fit', async () => {
    await loadTypedCatalog();
    const { host, picked, done } = await mount('#0af', { code: true, prop: 'background-color' });
    const field = host.querySelector<HTMLElement>('.embed-editor_varconnect-editor')!;
    field.focus();
    setCaret(field, '#0afvar');
    await pressKey(field, '(');
    expect(offeredNames().sort(), JSON.stringify(typed)).toEqual(['ink', 'token']);
    await pickNamed('token');
    expect(picked).toEqual(['var(--token)']);
    expect(chooserCount(), 'the chooser closes after the pick').toBe(0);
    await done();
  });

  test('a length field offers a size and an untyped custom property, and the dot still opens the chooser', async () => {
    await loadTypedCatalog();
    const { host, done } = await mount('16px', { code: true, prop: 'height' });
    await act(async () => { clickIt(host.querySelector('.embed-editor_varconnect-dot')!); });
    expect(chooserCount(), 'the dot opens the chooser').toBe(1);
    expect(offeredNames().sort(), JSON.stringify(typed)).toEqual(['label', 'space', 'token']);
    await done();
  });

  test('a font-family field offers a string, a font stack, and an untyped custom property', async () => {
    await loadTypedCatalog();
    const { host, done } = await mount('serif', { code: true, prop: 'font-family' });
    await act(async () => { clickIt(host.querySelector('.embed-editor_varconnect-dot')!); });
    expect(offeredNames().sort(), JSON.stringify(typed)).toEqual(['font-family', 'label', 'token']);
    await done();
  });
});
