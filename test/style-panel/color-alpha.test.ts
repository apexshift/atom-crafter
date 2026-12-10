// The first drag on a colour nobody has set yet.
// Ported from test/color-alpha.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import ColorPicker from '../../electron-renderer/features/style-panel/components/ColorPicker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SIZE = 240;

describe('color-alpha — the first drag on a colour nobody has set yet', () => {
  beforeAll(() => {
    Object.defineProperty(window.Element.prototype, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ x: 0, y: 0, top: 0, left: 0, right: SIZE, bottom: SIZE, width: SIZE, height: SIZE }),
    });
  });

  let host: HTMLDivElement;
  let emitted: Array<{ color: string; live: boolean }>;

  const open = async (value: string) => {
    emitted = [];
    host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    function asLoose(c: unknown): React.ComponentType<Record<string, unknown>> {
      if (typeof c !== 'function') throw new Error('expected component');
      return c as React.ComponentType<Record<string, unknown>>;
    }
    await act(async () => {
      root.render(
        React.createElement(asLoose(ColorPicker), {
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
    expect(alphaOf(last()) === 1, ['a drag on an unset colour comes out visible', last()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/^rgb/.test(last()) && !/, 0\)$/.test(last()), ['and picks the colour that was dragged to', last()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/^rgba?\(/.test(last()), ['a colour with nothing to follow is written as rgb()', last()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => { root.unmount(); });
  });

  test('so does a drag on the hue bar', async () => {
    const root = await open('');
    await dragOn('.u-color-slider', 0.5);
    expect(alphaOf(last()) === 1, ['so does a drag on the hue bar', last()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => { root.unmount(); });
  });

  test('dragging the alpha bar sets it, and a later hue drag keeps it', async () => {
    const root = await open('');
    await dragOn('.u-color-alpha', 0.4);
    const chosen = alphaOf(last());
    expect(chosen > 0.3 && chosen < 0.5, ['dragging the alpha bar sets the alpha it was dragged to', last()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await dragOn('.u-color-sb', 0.2, 0.2);
    expect(Math.abs(alphaOf(last()) - chosen) < 0.02, ['and a later drag keeps it', last()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => { root.unmount(); });
  });

  test('including when what was chosen is nothing', async () => {
    const root = await open('');
    await dragOn('.u-color-alpha', 0);
    expect(alphaOf(last()) === 0, ['including when what was chosen is nothing', last()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await dragOn('.u-color-sb', 0.6, 0.4);
    expect(alphaOf(last()) === 0, ['which a hue drag then leaves alone', last()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => { root.unmount(); });
  });

  test('an existing alpha is never touched', async () => {
    const root = await open('rgba(255, 0, 0, 0.5)');
    await dragOn('.u-color-sb', 0.5, 0.5);
    expect(Math.abs(alphaOf(last()) - 0.5) < 0.02, ['an existing alpha is never touched', last()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => { root.unmount(); });
  });

  test('an opaque colour stays opaque', async () => {
    const root = await open('#3366ff');
    await dragOn('.u-color-sb', 0.5, 0.5);
    expect(alphaOf(last()) === 1, ['an opaque colour stays opaque', last()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => { root.unmount(); });
  });

  test('an explicit transparent lifts the same way', async () => {
    const root = await open('transparent');
    await dragOn('.u-color-sb', 0.5, 0.5);
    expect(alphaOf(last()) === 1, ['an explicit `transparent` lifts the same way', last()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => { root.unmount(); });
  });

  test('and opens showing no opacity, not opaque black', async () => {
    const root = await open('transparent');
    const hexShown = document.querySelector<HTMLInputElement>('.u-color-field-input')?.value;
    expect(hexShown === '#00000000', ['and opens showing no opacity, not opaque black', String(hexShown)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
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

    expect(letters() === 'RGB' && !hexOn(), ['a colour written as rgb() opens on RGB', letters()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await pressHex();
    expect(/^#[0-9a-f]{6,8}$/i.test(last()), ['the HEX button writes a hex value', last()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(hexOn(), 'and lights').toBe(true);
    expect(letters() === 'RGB', ['while the numbers, which are still R/G/B, say what they are', letters()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await cycle();
    expect(/^rgba?\(/.test(last()), ['the pill comes back to the notation its letters show', last()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!hexOn(), 'with hex no longer lit').toBe(true);
    expect(letters() === 'RGB', ['and the letters unchanged', letters()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await cycle();
    expect(/^hsl\(/.test(last()), ['switching to HSL writes hsl()', last()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/^hsla?\(\s*0[,\s]/.test(last()), ['and keeps the colour it was', last()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(letters() === 'HSL' && !hexOn(), ['with the columns following', letters()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await cycle();
    expect(/^rgba?\(/.test(last()) && letters() === 'RGB', ['and back to rgb() — two states, not three', last()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await cycle();
    await pressHex();
    expect(/^#[0-9a-f]{6,8}$/i.test(last()), ['HEX from HSL still writes hex', last()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(letters() === 'HSL', ['and leaves the fields as they were', letters()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await cycle();
    expect(/^hsl\(/.test(last()), ['so the pill returns to hsl(), which is what it shows', last()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => { root.unmount(); });
  });

  test('the picker opens in the notation the value is already written in', async () => {
    let root = await open('hsl(0, 96%, 45%)');
    const letters = () =>
      [...document.querySelectorAll('.u-color-mode.is-channel span')].map((s) => s.textContent).join('');
    const hexOn = () => !!document.querySelector('.u-color-mode.is-hex.is-on');
    expect(letters() === 'HSL', ['an hsl value opens on HSL', letters()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => { root.unmount(); });
    host.remove();

    root = await open('#3366ff');
    expect(hexOn(), ['and a hex value opens on HEX', 'hex not marked'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await dragOn('.u-color-sb', 0.5, 0.5);
    expect(/^#[0-9a-f]{6,8}$/i.test(last()), ['so a drag on it stays hex', last()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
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
    expect(emitted.length === 0, ['an unset colour is left unset', JSON.stringify(emitted)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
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
    expect(/^hsla\(/.test(last()), ['a colour with alpha writes hsla()', last()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/0\.5\s*\)$/.test(last()), ['carrying the alpha it had', last()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => { root.unmount(); });
  });

  test('a committed write is not converted on its way out', () => {
    const editor = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-renderer', 'features', 'style-panel', 'useStyleWrites.ts'), 'utf8');
    const setPropAt = editor.indexOf('const setProp = (prop: string');
    expect(!/hslaToRgba/.test(editor.slice(setPropAt, setPropAt + 700)), ['a committed write is not converted on its way out', 'setProp still normalizes hsl away'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const liveAt = editor.indexOf('const liveSetProp = (prop: string');
    expect(!/value = hslaToRgba/.test(editor.slice(liveAt, liveAt + 700)), ['nor is a live one', 'liveSetProp still normalizes hsl away'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    // Native write path retired (#797) — no nativeSetOrFallback conversion seam.
    expect(!/nativeSetOrFallback/.test(editor), 'native write path stays retired (no hsla conversion seam)').toBe(true);
  });

  test('the hex field has room and the app paints no hover over it', () => {
    const css = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-renderer', 'features', 'style-panel', 'utilities.css'), 'utf8');
    const wide = css.slice(css.indexOf('.u-color-field.is-wide .u-color-field-input'));
    expect(/padding-inline: var\(--space-4\)/.test(wide.slice(0, wide.indexOf('}'))), ['the hex field has room at the edge its text starts from', wide.slice(0, wide.indexOf('}'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const app = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-renderer', 'app', 'styles.css'), 'utf8');
    const unscoped = app
      .split('\n')
      .filter((line) => /^\s*(input|select|textarea):hover[^{]*\{/.test(line))
      .filter((line) => !line.includes('style-panel-host'));
    expect(unscoped.length === 0, ['and the app paints no hover over the panel it does not dress', unscoped.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
