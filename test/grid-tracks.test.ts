// Two ways of writing the same grid.
// Ported from test/grid-tracks.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { trackForm, asRepeat, asTrackList, parseTrackList, canEditAsTracks } from '../src/style-panel/lib/grid-template.ts';
import GridSettings from '../src/style-panel/GridSettings.tsx';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

describe('grid-tracks — two ways of writing the same grid', () => {
  test('which form is this written in', () => {
    check('a repeat is a repeat', trackForm('repeat(2, minmax(0, 1fr))') === 'repeat');
    check('so is one with plain tracks', trackForm('repeat(3, 1fr)') === 'repeat');
    check(
      'tracks written out that match are a list',
      trackForm('minmax(0, 1fr) minmax(0, 1fr)') === 'list'
    );
    check('tracks that differ are neither', trackForm('200px 1fr auto') === 'mixed');
    check('and cannot be offered a repeat', asRepeat('200px 1fr auto') === '');
    check('one track is nothing to collapse', trackForm('1fr') === 'mixed', trackForm('1fr'));
    check('nothing is nothing', trackForm('') === 'none' && trackForm('none') === 'none');
    check(
      'an auto-fit repeat is left out of it',
      trackForm('repeat(auto-fit, minmax(20rem, 1fr))') === 'mixed',
      trackForm('repeat(auto-fit, minmax(20rem, 1fr))')
    );
  });

  test('saying it the other way', () => {
    check(
      'a repeat writes out',
      asTrackList('repeat(2, minmax(0, 1fr))') === 'minmax(0, 1fr) minmax(0, 1fr)',
      asTrackList('repeat(2, minmax(0, 1fr))')
    );
    check(
      'and the list collapses back to exactly what it was',
      asRepeat('minmax(0, 1fr) minmax(0, 1fr)') === 'repeat(2, minmax(0, 1fr))',
      asRepeat('minmax(0, 1fr) minmax(0, 1fr)')
    );
    check('three of them too', asTrackList('repeat(3, 1fr)') === '1fr 1fr 1fr', asTrackList('repeat(3, 1fr)'));
    check('and back', asRepeat('1fr 1fr 1fr') === 'repeat(3, 1fr)', asRepeat('1fr 1fr 1fr'));

    for (const value of ['repeat(2, minmax(0, 1fr))', 'repeat(4, 1fr)', '1fr 1fr', 'minmax(0, 1fr) minmax(0, 1fr)']) {
      const there = asTrackList(value);
      const back = asRepeat(there) || there;
      check(
        `${value} says the same tracks whichever way round`,
        parseTrackList(there).join('|') === parseTrackList(back).join('|') &&
          parseTrackList(value).join('|') === parseTrackList(there).join('|'),
        `${value} → ${there} → ${back}`
      );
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
          React.createElement(GridSettings as any, {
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
    const button = (label: string) =>
      [...document.querySelectorAll('button, input, textarea')].find(
        (el) => (el.getAttribute('aria-label') || '') === label
      ) as HTMLInputElement | HTMLButtonElement | HTMLTextAreaElement | undefined;

    await show('repeat(2, minmax(0, 1fr))');
    const sw = () => button('Use repeat() for columns') as HTMLInputElement | undefined;
    check('the switch is there', !!sw(), 'no repeat() switch in the grid settings');
    check('and it is on for a grid written as a repeat', sw()?.checked === true);
    check(
      'with the words on it',
      /repeat\(\)/.test(sw()?.closest('label')?.textContent || ''),
      sw()?.closest('label')?.textContent
    );

    await press('Use repeat() for columns');
    check(
      'switching it off writes the tracks out',
      JSON.stringify(written[0]) === '["grid-template-columns","minmax(0, 1fr) minmax(0, 1fr)",false]',
      JSON.stringify(written[0])
    );

    written.length = 0;
    await show('minmax(0, 1fr) minmax(0, 1fr)');
    check('and it is off for a grid written out', sw()?.checked === false);
    await press('Use repeat() for columns');
    check(
      'switching it on writes the repeat',
      JSON.stringify(written[0]) === '["grid-template-columns","repeat(2, minmax(0, 1fr))",false]',
      JSON.stringify(written[0])
    );

    written.length = 0;
    await show('repeat(2, minmax(0, 1fr))');
    check('the settings can add a column', !!button('Add a Columns'), 'no add button');
    await press('Add a Columns');
    check(
      'adding a third writes repeat(3, …)',
      JSON.stringify(written[0]) === '["grid-template-columns","repeat(3, minmax(0, 1fr))",false]',
      JSON.stringify(written[0])
    );

    written.length = 0;
    await show('minmax(0, 1fr) minmax(0, 1fr)');
    await press('Add a Columns');
    check(
      'and with the switch off the same edit writes them out',
      JSON.stringify(written[0]) ===
        '["grid-template-columns","minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr)",false]',
      JSON.stringify(written[0])
    );

    written.length = 0;
    await show('');
    check('a grid with no tracks starts with it on', sw()?.checked === true, 'a new grid would be written out');
    await press('Add a Columns');
    await press('Add a Columns');
    check(
      'so adding two writes a repeat',
      JSON.stringify(written[1]) === '["grid-template-columns","repeat(2, minmax(0px, 1fr))",false]',
      JSON.stringify(written)
    );

    await show('200px 1fr auto');
    check('tracks that differ cannot be a repeat', sw()?.disabled === true, 'the switch was offered anyway');
    check('and it shows off', sw()?.checked === false);

    written.length = 0;
    await show('repeat(2, minmax(0, 1fr))');
    const braces = () => button('Edit columns as an expression') as HTMLButtonElement | undefined;
    const field = () => document.querySelector('textarea[aria-label="Columns expression"]') as HTMLTextAreaElement | null;
    check('the braces are offered', !!braces(), 'no expression toggle');
    check('and the list is what shows first', !field(), 'the expression field was already open');

    await press('Edit columns as an expression');
    check('pressing them opens one field for the whole value', !!field(), 'no expression field');
    check('as the multi-line editor, not a slot', field()?.tagName === 'TEXTAREA', field()?.tagName);
    check(
      'with the value editor around it, so variables are chips',
      !!field()?.closest('.embed-editor_varconnect.is-multiline'),
      field()?.parentElement?.className
    );
    check(
      'and it says it is already the room a long value needs',
      /expanded/.test(fs.readFileSync(path.join(ROOT, 'src', 'style-panel', 'GridSettings.tsx'), 'utf8')),
      'a long value would open the popup over this field'
    );
    check('holding what the property holds', field()?.value === 'repeat(2, minmax(0, 1fr))', field()?.value);
    check('the repeat switch is not offered while it is open', sw()?.disabled === true);
    check('nor is adding a track', !button('Add a Columns'), 'the + is still there');

    await press('Edit columns as an expression');
    check('pressing them again goes back to the tracks', !field(), 'still an expression field');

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
    check(
      'typing an expression writes it as it was typed',
      JSON.stringify(written[0]) === '["grid-template-columns","var(--layout-columns)",false]',
      JSON.stringify(written[0])
    );
    check('a value the tracks cannot hold locks the braces', braces()?.disabled === true, 'the way back was still open');
    check('which stay pressed', braces()?.getAttribute('aria-pressed') === 'true');
    check('with the field still showing it', field()?.value === 'var(--layout-columns)', field()?.value);

    written.length = 0;
    await show('1fr 1fr');
    await press('Edit columns as an expression');
    await type('repeat(2, 1fr) !important');
    check(
      'an !important is written as one',
      JSON.stringify(written[0]) === '["grid-template-columns","repeat(2, 1fr)",true]',
      JSON.stringify(written[0])
    );
    check('the field shows it back', field()?.value === 'repeat(2, 1fr) !important', field()?.value);
    check('and the tracks stay out of it', braces()?.disabled === true, 'tracks offered to hold an !important');

    written.length = 0;
    await show('1fr 1fr');
    await press('Edit columns as an expression');
    await type('200px 1fr auto');
    check(
      'a track list typed by hand is still a track list',
      JSON.stringify(written[0]) === '["grid-template-columns","200px 1fr auto",false]',
      JSON.stringify(written[0])
    );
    check('so the braces let go again', braces()?.disabled === false, 'locked into the field for a value tracks can hold');

    await show('var(--layout-columns)');
    check('a variable opens as an expression', !!field(), 'shown as a track called var(--layout-columns)');
    check('with the value in it', field()?.value === 'var(--layout-columns)', field()?.value);

    await act(async () => { root.unmount(); });
    container.remove();
  });

  test('what the track controls can hold', () => {
    check('a plain list is tracks', canEditAsTracks('200px 1fr auto'));
    check('so is a repeat', canEditAsTracks('repeat(3, 1fr)'));
    check('and an auto-fit one', canEditAsTracks('repeat(auto-fit, minmax(12rem, 1fr))'));
    check('a variable inside a track is fine', canEditAsTracks('minmax(0, var(--wide)) 1fr'));
    check('a variable in place of the list is not', !canEditAsTracks('var(--layout-columns)'));
    check('nor is an !important', !canEditAsTracks('repeat(2, 1fr) !important'));
    check('nor subgrid', !canEditAsTracks('subgrid'));
    check('nor a keyword the panel does not lay out', !canEditAsTracks('inherit'));
    check('none is nothing, which the tracks can hold', canEditAsTracks('none'));
    check('and so is nothing at all', canEditAsTracks(''));
  });

  test('a field that is already big does not open a box over itself', () => {
    const vc = fs.readFileSync(path.join(ROOT, 'src', 'style-panel', 'VariableConnect.tsx'), 'utf8');
    check(
      'a field can say it is already expanded',
      /expanded\?: boolean/.test(vc),
      'nothing stops the big editor opening over a big field'
    );
    check('the press that opens it respects that', /if \(disabled \|\| big \|\| expanded[^)]*\) return/.test(vc));
    check("and so does the '=' shortcut", /e\.key === '=' && !disabled && !big && !expanded/.test(vc));
  });

  test('the custom-value editor opens over the modal, not under it', () => {
    const css = fs.readFileSync(path.join(ROOT, 'src', 'styles.css'), 'utf8');
    const block = css.slice(css.indexOf('.var-custom {'), css.indexOf('.var-custom-head'));
    const z = Number((block.match(/z-index:\s*(\d+)/) || [])[1]);
    check('the custom value editor has a z-index', Number.isFinite(z), block.slice(0, 120));
    check('above the style panel modals it opens from', z > 1003, `z-index: ${z}`);
    check('and below the tooltip layer', z < 10000, `z-index: ${z}`);
  });

  test('the settings offer it', () => {
    const settings = fs.readFileSync(path.join(ROOT, 'src', 'style-panel', 'GridSettings.tsx'), 'utf8');
    check('the grid settings have the switch', /function RepeatSwitch/.test(settings));
    check('on both track lists, since each is written its own way', /<RepeatSwitch/.test(settings));
    check(
      'and every edit writes the form it is showing',
      /const write = \(next: string\[\]\) => \{ const s = asWritten\(next\)/.test(settings),
      'an edit would write in its own form regardless of the switch'
    );
  });
});
