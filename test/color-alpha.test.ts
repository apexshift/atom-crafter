// The first drag on a colour nobody has set yet.
// Ported from test/color-alpha.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import ColorPicker from '../src/style-panel/components/ColorPicker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

const SIZE = 240;

describe('color-alpha — the first drag on a colour nobody has set yet', () => {
  beforeAll(() => {
    (window.Element.prototype as any).getBoundingClientRect = () => ({
      x: 0, y: 0, top: 0, left: 0, right: SIZE, bottom: SIZE, width: SIZE, height: SIZE,
    });
  });

  let host: HTMLDivElement;
  let emitted: Array<{ color: string; live: boolean }>;

  const open = async (value: string) => {
    emitted = [];
    host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(
        React.createElement(ColorPicker as any, {
          value,
          anchor: { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 },
          trigger: null,
          onChange: (color: string, live: boolean) => emitted.push({ color, live }),
          onClose: () => {},
        })
      );
    });
    await act(async () => {});
    return root;
  };

  const dragOn = async (selector: string, fx: number, fy = 0.5) => {
    const el = document.querySelector(selector);
    if (!el) throw new Error(`no ${selector}`);
    await act(async () => {
      const event = new MouseEvent('pointerdown', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clientX', { value: fx * SIZE });
      Object.defineProperty(event, 'clientY', { value: fy * SIZE });
      el.dispatchEvent(event);
    });
  };

  const last = () => emitted[emitted.length - 1]?.color ?? '';
  const alphaOf = (color: string) => {
    const m = color.match(/rgba?\(([^)]*)\)/);
    if (!m) return color.startsWith('#') && color.length === 9 ? parseInt(color.slice(7), 16) / 255 : 1;
    const parts = m[1].split(',').map((p) => parseFloat(p));
    return parts.length > 3 ? parts[3] : 1;
  };

  afterEach(() => {
    host?.remove();
  });

  test('a drag on an unset colour comes out visible', async () => {
    const root = await open('');
    await dragOn('.u-color-sb', 0.8, 0.3);
    check('a drag on an unset colour comes out visible', alphaOf(last()) === 1, last());
    check('and picks the colour that was dragged to', /^rgb/.test(last()) && !/, 0\)$/.test(last()), last());
    check('a colour with nothing to follow is written as rgb()', /^rgba?\(/.test(last()), last());
    await act(async () => { root.unmount(); });
  });

  test('so does a drag on the hue bar', async () => {
    const root = await open('');
    await dragOn('.u-color-slider', 0.5);
    check('so does a drag on the hue bar', alphaOf(last()) === 1, last());
    await act(async () => { root.unmount(); });
  });

  test('dragging the alpha bar sets it, and a later hue drag keeps it', async () => {
    const root = await open('');
    await dragOn('.u-color-alpha', 0.4);
    const chosen = alphaOf(last());
    check('dragging the alpha bar sets the alpha it was dragged to', chosen > 0.3 && chosen < 0.5, last());
    await dragOn('.u-color-sb', 0.2, 0.2);
    check('and a later drag keeps it', Math.abs(alphaOf(last()) - chosen) < 0.02, last());
    await act(async () => { root.unmount(); });
  });

  test('including when what was chosen is nothing', async () => {
    const root = await open('');
    await dragOn('.u-color-alpha', 0);
    check('including when what was chosen is nothing', alphaOf(last()) === 0, last());
    await dragOn('.u-color-sb', 0.6, 0.4);
    check('which a hue drag then leaves alone', alphaOf(last()) === 0, last());
    await act(async () => { root.unmount(); });
  });

  test('an existing alpha is never touched', async () => {
    const root = await open('rgba(255, 0, 0, 0.5)');
    await dragOn('.u-color-sb', 0.5, 0.5);
    check('an existing alpha is never touched', Math.abs(alphaOf(last()) - 0.5) < 0.02, last());
    await act(async () => { root.unmount(); });
  });

  test('an opaque colour stays opaque', async () => {
    const root = await open('#3366ff');
    await dragOn('.u-color-sb', 0.5, 0.5);
    check('an opaque colour stays opaque', alphaOf(last()) === 1, last());
    await act(async () => { root.unmount(); });
  });

  test('an explicit transparent lifts the same way', async () => {
    const root = await open('transparent');
    await dragOn('.u-color-sb', 0.5, 0.5);
    check('an explicit `transparent` lifts the same way', alphaOf(last()) === 1, last());
    await act(async () => { root.unmount(); });
  });

  test('and opens showing no opacity, not opaque black', async () => {
    const root = await open('transparent');
    const hexShown = (document.querySelector('.u-color-field-input') as HTMLInputElement | null)?.value;
    check('and opens showing no opacity, not opaque black', hexShown === '#00000000', String(hexShown));
    await act(async () => { root.unmount(); });
  });

  test('the notation toggle rewrites the value in the notation it shows', async () => {
    const root = await open('rgb(224, 4, 4)');
    const press = async (selector: string) => {
      const button = document.querySelector(selector);
      if (!button) throw new Error(`no ${selector}`);
      await act(async () => {
        button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      await act(async () => {});
    };
    const cycle = () => press('.u-color-mode.is-channel');
    const pressHex = () => press('.u-color-mode.is-hex');
    const letters = () =>
      [...document.querySelectorAll('.u-color-mode.is-channel span')].map((s) => s.textContent).join('');
    const hexOn = () => !!document.querySelector('.u-color-mode.is-hex.is-on');

    check('a colour written as rgb() opens on RGB', letters() === 'RGB' && !hexOn(), letters());
    await pressHex();
    check('the HEX button writes a hex value', /^#[0-9a-f]{6,8}$/i.test(last()), last());
    check('and lights', hexOn());
    check(
      'while the numbers, which are still R/G/B, say what they are',
      letters() === 'RGB',
      letters()
    );
    await cycle();
    check('the pill comes back to the notation its letters show', /^rgba?\(/.test(last()), last());
    check('with hex no longer lit', !hexOn());
    check('and the letters unchanged', letters() === 'RGB', letters());
    await cycle();
    check('switching to HSL writes hsl()', /^hsl\(/.test(last()), last());
    check('and keeps the colour it was', /^hsla?\(\s*0[,\s]/.test(last()), last());
    check('with the columns following', letters() === 'HSL' && !hexOn(), letters());
    await cycle();
    check('and back to rgb() — two states, not three', /^rgba?\(/.test(last()) && letters() === 'RGB', last());
    await cycle();
    await pressHex();
    check('HEX from HSL still writes hex', /^#[0-9a-f]{6,8}$/i.test(last()), last());
    check('and leaves the fields as they were', letters() === 'HSL', letters());
    await cycle();
    check('so the pill returns to hsl(), which is what it shows', /^hsl\(/.test(last()), last());
    await act(async () => { root.unmount(); });
  });

  test('the picker opens in the notation the value is already written in', async () => {
    let root = await open('hsl(0, 96%, 45%)');
    const letters = () =>
      [...document.querySelectorAll('.u-color-mode.is-channel span')].map((s) => s.textContent).join('');
    const hexOn = () => !!document.querySelector('.u-color-mode.is-hex.is-on');
    check('an hsl value opens on HSL', letters() === 'HSL', letters());
    await act(async () => { root.unmount(); });
    host.remove();

    root = await open('#3366ff');
    check('and a hex value opens on HEX', hexOn(), 'hex not marked');
    await dragOn('.u-color-sb', 0.5, 0.5);
    check('so a drag on it stays hex', /^#[0-9a-f]{6,8}$/i.test(last()), last());
    await act(async () => { root.unmount(); });
  });

  test('cycling the notation on an unset colour does not set one', async () => {
    const root = await open('');
    const cycle = async () => {
      const button = document.querySelector('.u-color-mode.is-channel');
      if (!button) throw new Error('no cycle');
      await act(async () => {
        button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
    };
    await cycle();
    check('an unset colour is left unset', emitted.length === 0, JSON.stringify(emitted));
    await act(async () => { root.unmount(); });
  });

  test('a colour with alpha writes hsla()', async () => {
    const root = await open('rgba(224, 4, 4, 0.5)');
    const cycle = async () => {
      const button = document.querySelector('.u-color-mode.is-channel');
      if (!button) throw new Error('no cycle');
      await act(async () => {
        button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      await act(async () => {});
    };
    await cycle();
    check('a colour with alpha writes hsla()', /^hsla\(/.test(last()), last());
    check('carrying the alpha it had', /0\.5\s*\)$/.test(last()), last());
    await act(async () => { root.unmount(); });
  });

  test('a committed write is not converted on its way out', () => {
    const editor = fs.readFileSync(path.join(__dirname, '..', 'src', 'style-panel', 'EmbedEditor.tsx'), 'utf8');
    const setPropAt = editor.indexOf('const setProp = (prop: string');
    check(
      'a committed write is not converted on its way out',
      !/hslaToRgba/.test(editor.slice(setPropAt, setPropAt + 700)),
      'setProp still normalizes hsl away'
    );
    const liveAt = editor.indexOf('const liveSetProp = (prop: string');
    check(
      'nor is a live one',
      !/value = hslaToRgba/.test(editor.slice(liveAt, liveAt + 700)),
      'liveSetProp still normalizes hsl away'
    );
    check(
      'but a native write still is, where the API demands it',
      /const nativeSetOrFallback[\s\S]{0,200}hslaToRgba/.test(editor)
    );
  });

  test('the hex field has room and the app paints no hover over it', () => {
    const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'style-panel', 'utilities.css'), 'utf8');
    const wide = css.slice(css.indexOf('.u-color-field.is-wide .u-color-field-input'));
    check(
      'the hex field has room at the edge its text starts from',
      /padding-inline: var\(--space-4\)/.test(wide.slice(0, wide.indexOf('}'))),
      wide.slice(0, wide.indexOf('}'))
    );
    const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'styles.css'), 'utf8');
    const unscoped = app
      .split('\n')
      .filter((line) => /^\s*(input|select|textarea):hover[^{]*\{/.test(line))
      .filter((line) => !line.includes('style-panel-host'));
    check(
      'and the app paints no hover over the panel it does not dress',
      unscoped.length === 0,
      unscoped.join(' | ')
    );
  });
});
