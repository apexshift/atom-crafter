// A popup opened from inside a popover belongs to it.
// Ported from test/popup-layers.js — pure logic + jsdom+React sections.

import { vi } from 'vitest';

vi.mock('../../electron-renderer/features/style-panel/lib/embed-sources', () => ({
  streamProjectVariables: (_reader: unknown, onAdd: (v: Record<string, unknown>) => void) => {
    onAdd({ name: 'site-margin', collection: 'Sizes', group: '', value: '2rem', binding: 'var(--site-margin)', kind: 'Size' });
    return Promise.resolve([]);
  },
}));

import { registerPopupLayer, inOwnedPopup, hasOwnedPopup } from '../../electron-renderer/features/style-panel/lib/popup-layer.ts';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { SpacingEditor } from '../../electron-renderer/features/style-panel/SpacingBox.tsx';
import fs from 'fs';

type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent { if (typeof C !== 'function') throw new Error('expected component'); return C as LooseComponent; }
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
describe('popup-layers — ownership, chains, wiring', () => {
  describe('pure logic — the registry', () => {
    let popover: HTMLDivElement;
    let dot: HTMLSpanElement;
    let swatch: HTMLDivElement;
    let picker: HTMLDivElement;
    let colour: HTMLDivElement;
    let elsewhere: HTMLDivElement;

    beforeAll(() => {
      document.body.innerHTML = `
        <div id="popover"><span id="dot"></span><div id="swatch"></div></div>
        <div id="picker"><button id="option">brand</button></div>
        <div id="colour"><button id="hex">HEX</button></div>
        <div id="elsewhere"><button id="other">x</button></div>
      `;
      const popoverEl = document.getElementById('popover');
      const dotEl = document.getElementById('dot');
      const swatchEl = document.getElementById('swatch');
      const pickerEl = document.getElementById('picker');
      const colourEl = document.getElementById('colour');
      const elsewhereEl = document.getElementById('elsewhere');
      if (!popoverEl || !dotEl || !swatchEl || !pickerEl || !colourEl || !elsewhereEl) throw new Error('missing element');
      if (!(popoverEl instanceof HTMLDivElement)) throw new Error('expected HTMLDivElement');
      if (!(dotEl instanceof HTMLSpanElement)) throw new Error('expected HTMLSpanElement');
      if (!(swatchEl instanceof HTMLDivElement)) throw new Error('expected HTMLDivElement');
      if (!(pickerEl instanceof HTMLDivElement)) throw new Error('expected HTMLDivElement');
      if (!(colourEl instanceof HTMLDivElement)) throw new Error('expected HTMLDivElement');
      if (!(elsewhereEl instanceof HTMLDivElement)) throw new Error('expected HTMLDivElement');
      popover = popoverEl;
      dot = dotEl;
      swatch = swatchEl;
      picker = pickerEl;
      colour = colourEl;
      elsewhere = elsewhereEl;
    });

    afterAll(() => {
      document.body.innerHTML = '';
    });

    test('press in the variable picker is a press in the popover it opened from', () => {
      const offPicker = registerPopupLayer(picker, dot);
      const offColour = registerPopupLayer(colour, swatch);

      expect(inOwnedPopup(document.getElementById('option'), popover), 'a press in the variable picker is a press in the popover it opened from').toBe(true);

      const nested = document.createElement('div');
      document.body.appendChild(nested);
      const inner = document.createElement('button');
      inner.textContent = 'inner';
      nested.appendChild(inner);
      const offNested = registerPopupLayer(nested, document.getElementById('hex'));
      expect(inOwnedPopup(inner, popover), 'a popup opened from inside another still belongs to the popover').toBe(true);
      offNested();

      offPicker();
      offColour();
      expect(!inOwnedPopup(document.getElementById('option'), popover), 'a closed popup stops counting').toBe(true);
      expect(!hasOwnedPopup(popover), 'and stops being owned').toBe(true);
      nested.remove();
    });
  });

  describe('wiring checks', () => {
    test('popovers ask before closing on a press', () => {
      const files: Record<string, string> = {
        'LayerPopover.tsx': 'the layer editor',
        'SpacingBox.tsx': 'the spacing editor',
      };
      for (const [file, what] of Object.entries(files)) {
        const src = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'features', 'style-panel', file), 'utf8');
        expect(/inOwnedPopup\(/.test(src), [`${what} asks before closing on a press`, file].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      }
    });

    test('pickers say where they were opened from', () => {
      const pickers: Record<string, string> = {
        'components/ColorPicker.tsx': 'the colour picker',
        'VariableConnect.tsx': 'the variable picker',
      };
      for (const [file, what] of Object.entries(pickers)) {
        const src = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'features', 'style-panel', file), 'utf8');
        expect(/registerPopupLayer\(/.test(src), [`${what} says where it was opened from`, file].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      }
    });
  });

  describe('spacing editor stays open while picker is up', () => {
    let rootEl: HTMLDivElement;
    let reactRoot: ReturnType<typeof createRoot>;
    const writes: string[] = [];
    let closes = 0;

    const origConsoleError = console.error;

    beforeAll(async () => {
      console.error = (...args: unknown[]) => {
        if (typeof args[0] === 'string' && args[0].includes('flushSync was called from inside a lifecycle')) return;
        origConsoleError(...args);
      };

      rootEl = document.createElement('div');
      document.body.appendChild(rootEl);
      reactRoot = createRoot(rootEl);

      const value = 'calc(2rem + )';
      await act(async () => {
        reactRoot.render(
          React.createElement(asLoose(SpacingEditor), {
            prop: 'padding-bottom',
            side: 'bottom',
            placeholder: '0',
            read: (p: string) =>
              p === 'padding-bottom'
                ? { prop: p, source: 'selected' as const, selectedValue: { value, important: false }, winner: { value, selectorText: '.hero', important: false }, overridden: false, contributors: [] }
                : undefined,
            setProp: (p: string, v: string) => writes.push(`${p}: ${v}`),
            clearProp: () => {},
            liveSetProp: () => {},
            onSelectSelector: () => {},
            onClose: () => { closes += 1; },
            onSameLabelPress: () => {},
          })
        );
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 25)); });
    });

    afterAll(async () => {
      await act(async () => { reactRoot.unmount(); });
      rootEl.remove();
      console.error = origConsoleError;
    });

    const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 25)); });
    const popover = () => rootEl.querySelector('.embed-editor_spacing-popover');

    const press = (el: Element) => {
      el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
      el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    };

    test('the spacing editor opens', () => {
      expect(!!popover(), 'the spacing editor opens').toBe(true);
    });

    test('pressing the variable dot keeps the editor open', async () => {
      await act(async () => { press(popover()!.querySelector('.embed-editor_varconnect-dot')!); });
      await settle();
      expect(!!document.querySelector('.embed-editor_varpicker'), 'the dot opens the variable picker').toBe(true);
      expect(closes === 0, ['and the editor it opened from stays open', `${closes} closes`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('choosing a variable writes it', async () => {
      const row = [...document.querySelectorAll('button')].find((b) => /site-margin/.test(b.textContent || ''));
      expect(!!row, 'the picker lists a variable').toBe(true);
      if (row) {
        await act(async () => { press(row); });
        await settle();
        expect(writes.length === 1, ['choosing one writes it', JSON.stringify(writes)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      }
    });

    test('= opens the big editor without closing the spacing editor', async () => {
      const rich = popover()?.querySelector('.embed-editor_varconnect-editor');
      if (rich instanceof HTMLElement) {
        await act(async () => {
          rich.focus();
          rich.dispatchEvent(new KeyboardEvent('keydown', { key: '=', bubbles: true, cancelable: true }));
        });
        await settle();
        expect(!!document.querySelector('.var-custom'), '= opens the big value editor').toBe(true);
        expect(closes === 0, ['which does not close the editor under it', `${closes} closes`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      }
    });
  });
});
