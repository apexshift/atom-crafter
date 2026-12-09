// Two ways of writing the same grid.
// Ported from test/grid-tracks.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { trackForm, asRepeat, asTrackList, parseTrackList, canEditAsTracks } from '../../electron-renderer/features/style-panel/lib/grid-template.ts';
import GridSettings from '../../electron-renderer/features/style-panel/GridSettings.tsx';
import fs from 'fs';

function asLoose(c: unknown): React.ComponentType<Record<string, unknown>> {
  if (typeof c !== 'function') throw new Error('expected component');
  return c as React.ComponentType<Record<string, unknown>>;
}
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
describe('grid-tracks — two ways of writing the same grid', () => {
  test('which form is this written in', () => {
    expect(trackForm('repeat(2, minmax(0, 1fr))') === 'repeat', 'a repeat is a repeat').toBe(true);
    expect(trackForm('repeat(3, 1fr)') === 'repeat', 'so is one with plain tracks').toBe(true);
    expect(trackForm('minmax(0, 1fr) minmax(0, 1fr)') === 'list', 'tracks written out that match are a list').toBe(true);
    expect(trackForm('200px 1fr auto') === 'mixed', 'tracks that differ are neither').toBe(true);
    expect(asRepeat('200px 1fr auto') === '', 'and cannot be offered a repeat').toBe(true);
    expect(trackForm('1fr') === 'mixed', ['one track is nothing to collapse', trackForm('1fr')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(trackForm('') === 'none' && trackForm('none') === 'none', 'nothing is nothing').toBe(true);
    expect(trackForm('repeat(auto-fit, minmax(20rem, 1fr))') === 'mixed', ['an auto-fit repeat is left out of it', trackForm('repeat(auto-fit, minmax(20rem, 1fr))')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('saying it the other way', () => {
    expect(asTrackList('repeat(2, minmax(0, 1fr))') === 'minmax(0, 1fr) minmax(0, 1fr)', ['a repeat writes out', asTrackList('repeat(2, minmax(0, 1fr))')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(asRepeat('minmax(0, 1fr) minmax(0, 1fr)') === 'repeat(2, minmax(0, 1fr))', ['and the list collapses back to exactly what it was', asRepeat('minmax(0, 1fr) minmax(0, 1fr)')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(asTrackList('repeat(3, 1fr)') === '1fr 1fr 1fr', ['three of them too', asTrackList('repeat(3, 1fr)')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(asRepeat('1fr 1fr 1fr') === 'repeat(3, 1fr)', ['and back', asRepeat('1fr 1fr 1fr')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    for (const value of ['repeat(2, minmax(0, 1fr))', 'repeat(4, 1fr)', '1fr 1fr', 'minmax(0, 1fr) minmax(0, 1fr)']) {
      const there = asTrackList(value);
      const back = asRepeat(there) || there;
      expect(parseTrackList(there).join('|') === parseTrackList(back).join('|') &&
          parseTrackList(value).join('|') === parseTrackList(there).join('|'), [`${value} says the same tracks whichever way round`, `${value} → ${there} → ${back}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
  });

  test('the button, in the settings it belongs to', async () => {
    const written: [string, string, boolean][] = [];
    let columns = '';
    let important = false;
    const container = document.createElement('div');
    document.body.appendChild(container);
    let root = createRoot(container);
    const paint = () =>
      act(async () => {
        root.render(
          React.createElement(asLoose(GridSettings), {
            read: (prop: string) =>
              prop === 'grid-template-columns'
                ? {
                    source: 'selected',
                    selectedValue: { value: columns, important },
                    winner: { value: columns, important },
                    contributors: [],
                  }
                : undefined,
            busy: false,
            setProp: (prop: string, value: string, imp: boolean) => {
              written.push([prop, value, !!imp]);
              if (prop === 'grid-template-columns') { columns = value; important = !!imp; }
            },
            clearProp: () => {},
            onProvenance: () => {},
            onSelectSelector: () => {},
            onClose: () => {},
          })
        );
        await new Promise((r) => setTimeout(r, 20));
      });
    const show = async (value: string, imp = false) => {
      await act(async () => { root.unmount(); await new Promise((r) => setTimeout(r, 5)); });
      root = createRoot(container);
      columns = value;
      important = imp;
      await paint();
    };
    const press = async (label: string) => {
      await act(async () => { button(label)?.click(); await new Promise((r) => setTimeout(r, 10)); });
      await paint();
    };
    type ClickableEl = HTMLInputElement | HTMLButtonElement | HTMLTextAreaElement;
    const button = (label: string) => {
      const found = [...document.querySelectorAll<ClickableEl>('button, input, textarea')].find(
        (el) => (el.getAttribute('aria-label') || '') === label
      );
      return found;
    };

    const asInput = (el: ClickableEl | undefined) => (el instanceof HTMLInputElement ? el : undefined);
    await show('repeat(2, minmax(0, 1fr))');
    const sw = () => asInput(button('Use repeat() for columns'));
    expect(!!sw(), ['the switch is there', 'no repeat() switch in the grid settings'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(sw()?.checked === true, 'and it is on for a grid written as a repeat').toBe(true);
    expect(/repeat\(\)/.test(sw()?.closest('label')?.textContent || ''), ['with the words on it', sw()?.closest('label')?.textContent].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await press('Use repeat() for columns');
    expect(JSON.stringify(written[0]) === '["grid-template-columns","minmax(0, 1fr) minmax(0, 1fr)",false]', ['switching it off writes the tracks out', JSON.stringify(written[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    written.length = 0;
    await show('minmax(0, 1fr) minmax(0, 1fr)');
    expect(sw()?.checked === false, 'and it is off for a grid written out').toBe(true);
    await press('Use repeat() for columns');
    expect(JSON.stringify(written[0]) === '["grid-template-columns","repeat(2, minmax(0, 1fr))",false]', ['switching it on writes the repeat', JSON.stringify(written[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    written.length = 0;
    await show('repeat(2, minmax(0, 1fr))');
    expect(!!button('Add a Columns'), ['the settings can add a column', 'no add button'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await press('Add a Columns');
    expect(JSON.stringify(written[0]) === '["grid-template-columns","repeat(3, minmax(0, 1fr))",false]', ['adding a third writes repeat(3, …)', JSON.stringify(written[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    written.length = 0;
    await show('minmax(0, 1fr) minmax(0, 1fr)');
    await press('Add a Columns');
    expect(JSON.stringify(written[0]) ===
        '["grid-template-columns","minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr)",false]', ['and with the switch off the same edit writes them out', JSON.stringify(written[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    written.length = 0;
    await show('');
    expect(sw()?.checked === true, ['a grid with no tracks starts with it on', 'a new grid would be written out'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await press('Add a Columns');
    await press('Add a Columns');
    expect(JSON.stringify(written[1]) === '["grid-template-columns","repeat(2, minmax(0px, 1fr))",false]', ['so adding two writes a repeat', JSON.stringify(written)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await show('200px 1fr auto');
    expect(sw()?.disabled === true, ['tracks that differ cannot be a repeat', 'the switch was offered anyway'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(sw()?.checked === false, 'and it shows off').toBe(true);

    written.length = 0;
    await show('repeat(2, minmax(0, 1fr))');
    const braces = () => button('Edit columns as an expression');
    const field = () => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Columns expression"]');
    expect(!!braces(), ['the braces are offered', 'no expression toggle'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!field(), ['and the list is what shows first', 'the expression field was already open'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await press('Edit columns as an expression');
    expect(!!field(), ['pressing them opens one field for the whole value', 'no expression field'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(field()?.tagName === 'TEXTAREA', ['as the multi-line editor, not a slot', field()?.tagName].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!!field()?.closest('.embed-editor_varconnect.is-multiline'), ['with the value editor around it, so variables are chips', field()?.parentElement?.className].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/expanded/.test(fs.readFileSync(path.join(ROOT, 'electron-renderer', 'features', 'style-panel', 'GridSettings.tsx'), 'utf8')), ['and it says it is already the room a long value needs', 'a long value would open the popup over this field'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(field()?.value === 'repeat(2, minmax(0, 1fr))', ['holding what the property holds', field()?.value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(sw()?.disabled === true, 'the repeat switch is not offered while it is open').toBe(true);
    expect(!button('Add a Columns'), ['nor is adding a track', 'the + is still there'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await press('Edit columns as an expression');
    expect(!field(), ['pressing them again goes back to the tracks', 'still an expression field'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const type = async (text: string) => {
      await act(async () => {
        const el = field();
        const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
        setValue.call(el, text);
        el!.dispatchEvent(new Event('input', { bubbles: true }));
        el!.dispatchEvent(new Event('focusout', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 10));
      });
      await paint();
    };

    written.length = 0;
    await press('Edit columns as an expression');
    await type('var(--layout-columns)');
    expect(JSON.stringify(written[0]) === '["grid-template-columns","var(--layout-columns)",false]', ['typing an expression writes it as it was typed', JSON.stringify(written[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(braces()?.disabled === true, ['a value the tracks cannot hold locks the braces', 'the way back was still open'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(braces()?.getAttribute('aria-pressed') === 'true', 'which stay pressed').toBe(true);
    expect(field()?.value === 'var(--layout-columns)', ['with the field still showing it', field()?.value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    written.length = 0;
    await show('1fr 1fr');
    await press('Edit columns as an expression');
    await type('repeat(2, 1fr) !important');
    expect(JSON.stringify(written[0]) === '["grid-template-columns","repeat(2, 1fr)",true]', ['an !important is written as one', JSON.stringify(written[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(field()?.value === 'repeat(2, 1fr) !important', ['the field shows it back', field()?.value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(braces()?.disabled === true, ['and the tracks stay out of it', 'tracks offered to hold an !important'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    written.length = 0;
    await show('1fr 1fr');
    await press('Edit columns as an expression');
    await type('200px 1fr auto');
    expect(JSON.stringify(written[0]) === '["grid-template-columns","200px 1fr auto",false]', ['a track list typed by hand is still a track list', JSON.stringify(written[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(braces()?.disabled === false, ['so the braces let go again', 'locked into the field for a value tracks can hold'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await show('var(--layout-columns)');
    expect(!!field(), ['a variable opens as an expression', 'shown as a track called var(--layout-columns)'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(field()?.value === 'var(--layout-columns)', ['with the value in it', field()?.value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => { root.unmount(); });
    container.remove();
  });

  test('what the track controls can hold', () => {
    expect(canEditAsTracks('200px 1fr auto'), 'a plain list is tracks').toBe(true);
    expect(canEditAsTracks('repeat(3, 1fr)'), 'so is a repeat').toBe(true);
    expect(canEditAsTracks('repeat(auto-fit, minmax(12rem, 1fr))'), 'and an auto-fit one').toBe(true);
    expect(canEditAsTracks('minmax(0, var(--wide)) 1fr'), 'a variable inside a track is fine').toBe(true);
    expect(!canEditAsTracks('var(--layout-columns)'), 'a variable in place of the list is not').toBe(true);
    expect(!canEditAsTracks('repeat(2, 1fr) !important'), 'nor is an !important').toBe(true);
    expect(!canEditAsTracks('subgrid'), 'nor subgrid').toBe(true);
    expect(!canEditAsTracks('inherit'), 'nor a keyword the panel does not lay out').toBe(true);
    expect(canEditAsTracks('none'), 'none is nothing, which the tracks can hold').toBe(true);
    expect(canEditAsTracks(''), 'and so is nothing at all').toBe(true);
  });

  test('a field that is already big does not open a box over itself', () => {
    const vc = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'features', 'style-panel', 'VariableConnect.tsx'), 'utf8');
    expect(/expanded\?: boolean/.test(vc), ['a field can say it is already expanded', 'nothing stops the big editor opening over a big field'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/if \(disabled \|\| big \|\| expanded[^)]*\) return/.test(vc), 'the press that opens it respects that').toBe(true);
    expect(/e\.key === '=' && !disabled && !big && !expanded/.test(vc), "and so does the '=' shortcut").toBe(true);
  });

  test('the custom-value editor opens over the modal, not under it', () => {
    const css = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'panels', 'manager-views.css'), 'utf8');
    const block = css.slice(css.indexOf('.var-custom {'), css.indexOf('.var-custom-head'));
    const z = Number((block.match(/z-index:\s*(\d+)/) || [])[1]);
    expect(Number.isFinite(z), ['the custom value editor has a z-index', block.slice(0, 120)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(z > 1003, ['above the style panel modals it opens from', `z-index: ${z}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(z < 10000, ['and below the tooltip layer', `z-index: ${z}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the settings offer it', () => {
    const settings = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'features', 'style-panel', 'GridSettings.tsx'), 'utf8');
    expect(/function RepeatSwitch/.test(settings), 'the grid settings have the switch').toBe(true);
    expect(/<RepeatSwitch/.test(settings), 'on both track lists, since each is written its own way').toBe(true);
    expect(/const write = \(next: string\[\]\) => \{ const s = asWritten\(next\)/.test(settings), ['and every edit writes the form it is showing', 'an edit would write in its own form regardless of the switch'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
