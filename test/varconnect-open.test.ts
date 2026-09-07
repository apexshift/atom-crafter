// Which press opens what, on a style-panel field.
// Ported from test/varconnect-open.js — uses Vitest jsdom + React + vi.mock.

import { vi } from 'vitest';

vi.mock('../src/style-panel/lib/webflow', () => ({
  streamProjectVariables: async (onAdd: (v: any) => void) => {
    onAdd({ name: 'brand', collection: 'Colors', group: '', value: '#f00', binding: 'var(--brand)', kind: 'Color' });
    return [];
  },
}));

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import VariableConnect from '../src/style-panel/VariableConnect.tsx';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

describe('varconnect-open — which press opens what, on a style-panel field', () => {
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
          VariableConnect as any,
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
    check('the dot is there to press', !!dot);
    await act(async () => { clickIt(dot!); });
    check('pressing the dot does not open the value editor', !bigOpen(), 'the big editor swallowed the dot press');

    const glyph = dot!.querySelector('svg *') || dot!.querySelector('svg');
    check('the dot has a glyph inside it', !!glyph);
    await act(async () => { clickIt(glyph!); });
    check(
      'pressing the glyph inside the dot does not open it either',
      !bigOpen(),
      'a press on the icon inside the dot was taken as a press on the field'
    );
    await done();
  });

  test('pressing the field itself', async () => {
    const { host, done } = await mount('calc(2rem + 100px)');
    setOverflow(host, true);
    const field = host.querySelector('.embed-editor_varconnect-editor') || host.querySelector('input');
    await act(async () => { press(field!); });
    check('pressing an overflowing field opens the value editor', bigOpen());
    await done();
  });

  test('a value that fits is edited in place', async () => {
    const { host, done } = await mount('2rem');
    setOverflow(host, false);
    const field = host.querySelector('.embed-editor_varconnect-editor') || host.querySelector('input');
    await act(async () => { press(field!); });
    check('a value that fits is edited in place', !bigOpen());
    await done();
  });

  test('= opens the value editor even when the value fits', async () => {
    const { host, done } = await mount('2rem');
    setOverflow(host, false);
    const field = host.querySelector('.embed-editor_varconnect-editor') || host.querySelector('input');
    await act(async () => {
      field!.dispatchEvent(new KeyboardEvent('keydown', { key: '=', bubbles: true, cancelable: true }));
    });
    check('= opens the value editor even when the value fits', bigOpen());
    await done();
  });

  test('a press truly outside still closes the big editor', async () => {
    const { host, done } = await mount('calc(2rem + )');
    setOverflow(host, true);
    const field = host.querySelector('.embed-editor_varconnect-editor') || host.querySelector('input');
    await act(async () => { press(field!); });
    check('the big editor is open to start with', bigOpen());

    const outside = document.createElement('div');
    document.body.appendChild(outside);
    await act(async () => { press(outside); });
    check('a press truly outside still closes it', !bigOpen());
    outside.remove();
    await done();
  });

  test('pressing a variable in the picker leaves the editor open', async () => {
    const { host, done } = await mount('calc(2rem + )');
    setOverflow(host, true);
    const field = host.querySelector('.embed-editor_varconnect-editor') || host.querySelector('input');
    await act(async () => { press(field!); });
    check('the big editor opened', bigOpen());

    const picker = document.createElement('div');
    picker.className = 'embed-editor_varpicker';
    const row = document.createElement('button');
    picker.appendChild(row);
    document.body.appendChild(picker);
    await act(async () => { press(row); });
    check(
      'pressing a variable in the picker leaves the editor open',
      bigOpen(),
      'the editor closed on its own picker — the pick would be thrown away'
    );
    picker.remove();
    await done();
  });

  test('the caret survives the press on the dot', async () => {
    const { host, picked, done } = await mount('calc(2rem + 10px)');
    setOverflow(host, false);
    const input = host.querySelector('input') as HTMLInputElement;

    const at = 'calc(2rem + '.length;
    input.setSelectionRange(at, at);
    await act(async () => {
      input.dispatchEvent(new Event('select', { bubbles: true }));
    });

    const dot = host.querySelector('.embed-editor_varconnect-dot')!;
    input.focus();
    await act(async () => { press(dot); });
    check(
      'the press on the dot does not move focus off the field',
      document.activeElement === input,
      `focus went to ${(document.activeElement as HTMLElement | null)?.className}`
    );

    await act(async () => {
      dot.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      dot.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const picker = document.querySelector('.embed-editor_varpicker');
    check('the picker opened', !!picker);

    const option = picker && picker.querySelector('.embed-editor_varpicker-item');
    check('the picker has a variable to press', !!option, picker ? picker.innerHTML.slice(0, 200) : 'no picker');
    if (option) {
      await act(async () => { clickIt(option); });
      check('picking wrote a value', picked.length === 1, JSON.stringify(picked));
      check(
        'the variable landed where the caret was',
        picked[0] === 'calc(2rem + var(--brand)10px)',
        JSON.stringify(picked[0])
      );
      check('and the expression survived', String(picked[0]).startsWith('calc('), JSON.stringify(picked[0]));
    }
    await done();
  });

  test('picking a variable from inside the big editor, end to end', async () => {
    const { host, done } = await mount('calc(2rem + )');
    setOverflow(host, true);
    const field = host.querySelector('.embed-editor_varconnect-editor') || host.querySelector('input');
    await act(async () => { press(field!); });
    check('the big editor opened on the long value', bigOpen());

    const box = document.querySelector('.var-custom');
    const inner = box && box.querySelector('.embed-editor_varconnect-dot');
    check('the big editor has its own dot', !!inner, box ? 'no dot in the box' : 'no box');

    if (inner) {
      await act(async () => { clickIt(inner); });
      const picker = document.querySelector('.embed-editor_varpicker');
      check('its picker opens', !!picker);
      const option = picker && picker.querySelector('.embed-editor_varpicker-item');
      check('with a variable in it', !!option);
      if (option) {
        await act(async () => { clickIt(option); });
        const shown = box!.querySelector('.embed-editor_varconnect-editor');
        const text = shown ? shown.textContent : '';
        check('the expression is not wiped', text!.includes('calc('), JSON.stringify(text));
        check('and the variable arrived', /brand/.test(text || ''), JSON.stringify(text));
      }
    }
    await done();
  });

  test('the field is ahead of the prop', async () => {
    const { host, picked, done } = await mount('70rem', { code: true });
    const rich = host.querySelector('.embed-editor_varconnect-editor') as HTMLElement | null;
    check('the rich field is the one on screen', !!rich);

    rich!.textContent = 'calc(2rem + )';
    await act(async () => {
      rich!.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const dot = host.querySelector('.embed-editor_varconnect-dot');
    await act(async () => { clickIt(dot!); });
    const option = document.querySelector('.embed-editor_varpicker .embed-editor_varpicker-item');
    check('the picker opened over the edited field', !!option);
    if (option) {
      await act(async () => { clickIt(option); });
      check('a value was written', picked.length === 1, JSON.stringify(picked));
      check(
        'the typed expression is not wiped',
        String(picked[0]).includes('calc('),
        JSON.stringify(picked[0])
      );
      check('and the variable is in the result', String(picked[0]).includes('var(--brand)'), JSON.stringify(picked[0]));
      check(
        'the fallback appends rather than wiping',
        picked[0] === 'calc(2rem + )var(--brand)',
        JSON.stringify(picked[0])
      );
    }
    await done();
  });

  test('choosing a variable on a value that overflows its field', async () => {
    const { host, picked, done } = await mount('calc(2rem + 100px + 4vw + 12rem)', { code: true });
    setOverflow(host, true);
    await act(async () => { clickIt(host.querySelector('.embed-editor_varconnect-dot')!); });
    check('the picker opens from the dot', !!document.querySelector('.embed-editor_varpicker'));
    const row = [...document.querySelectorAll('button')].find((b) => /brand/.test(b.textContent || ''));
    check('it lists a variable', !!row);
    if (row) {
      await act(async () => { clickIt(row); });
      check('choosing one applies it', picked.length === 1, JSON.stringify(picked));
      check('and does not open the big editor instead', !bigOpen(), 'the value editor swallowed the pick');
    }
    await done();
  });

  test('where a picked variable lands', async () => {
    const { host, picked, done } = await mount('calc(2rem + )', { code: true });
    const field = host.querySelector('.embed-editor_varconnect-editor') as HTMLElement | null;
    check('the value edits in the rich field', !!field);
    const findParen = (n: Node): Text | null => {
      if (n.nodeType === 3 && n.textContent?.includes(')')) return n as Text;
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
    check('the picker lists a variable to choose', !!row);
    if (row) {
      await act(async () => { clickIt(row); });
      check(
        'the variable goes in at the caret, not on the end',
        picked[0] === 'calc(2rem + var(--brand))',
        JSON.stringify(picked)
      );
    }
    await done();
  });
});
