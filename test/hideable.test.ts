// Turning a layer off without throwing it away.
// Ported from test/hideable.js — helpers imported directly; browser probe skipped.

import { parseHideable, serializeHideable, allHidden } from '../src/style-panel/lib/hideable.js';
import { parseFilters, serializeFilters } from '../src/style-panel/lib/filter.js';
import { parseTransforms, serializeTransforms } from '../src/style-panel/lib/transform.js';
import { parseTransitions, serializeTransitions } from '../src/style-panel/lib/transition.js';
import { parseBoxShadows, serializeBoxShadows } from '../src/style-panel/lib/box-shadow.js';
import { parseShadows, serializeShadows } from '../src/style-panel/lib/text-shadow.js';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

const KINDS = {
  filter: { sep: ' ', parse: parseFilters, serialize: serializeFilters },
  transform: { sep: ' ', parse: parseTransforms, serialize: serializeTransforms },
  transition: { sep: ',', parse: parseTransitions, serialize: serializeTransitions },
  'box-shadow': { sep: ',', parse: parseBoxShadows, serialize: serializeBoxShadows },
  'text-shadow': { sep: ',', parse: parseShadows, serialize: serializeShadows },
} as const;

type Kind = keyof typeof KINDS;

const rowsOf = (kind: Kind, value: string) => parseHideable(value, KINDS[kind].sep, KINDS[kind].parse as any);
const textOf = (kind: Kind, rows: any[]) => serializeHideable(rows, KINDS[kind].sep, KINDS[kind].serialize as any);
const setHidden = (rows: any[], i: number, hidden: boolean) => rows.map((r, j) => (j === i ? { ...r, hidden } : r));

describe('hideable — turning a layer off without throwing it away', () => {
  test('hiding, and getting it back', () => {
    const start = 'blur(5px) invert(100%)';
    const rows = rowsOf('filter', start);
    check('both layers are read', rows.length === 2, JSON.stringify(rows));
    check('and neither starts hidden', rows.every((r) => !r.hidden), JSON.stringify(rows));

    const off = textOf('filter', setHidden(rows, 1, true));
    check('hiding one comments it out', off === 'blur(5px) /* invert(100%) */', JSON.stringify(off));
    check('and its text is still there', off.includes('invert(100%)'), off);

    const back = rowsOf('filter', off);
    check('reading it back finds both again', back.length === 2, JSON.stringify(back));
    check('with the second marked hidden', back[1].hidden === true, JSON.stringify(back));
    check('and the first not', back[0].hidden === false, JSON.stringify(back));
    const on = textOf('filter', setHidden(back, 1, false));
    check('turning it back on restores the value exactly', on === start, JSON.stringify(on));
  });

  test('hiding the only layer', () => {
    const rows = rowsOf('filter', 'blur(5px)');
    const off = textOf('filter', setHidden(rows, 0, true));
    check('hiding the only layer still writes a value', off.trim() !== '', JSON.stringify(off));
    check('a valid one', off.startsWith('none'), JSON.stringify(off));
    check('with the layer kept in a comment', off.includes('blur(5px)'), JSON.stringify(off));

    const back = rowsOf('filter', off);
    check('reading it back finds one layer, not two', back.length === 1, JSON.stringify(back));
    check('and it is the hidden one', back[0].hidden === true, JSON.stringify(back));
    check('restoring it drops the placeholder', textOf('filter', setHidden(back, 0, false)) === 'blur(5px)', textOf('filter', setHidden(back, 0, false)));
    check('allHidden agrees', allHidden(rows.map((r) => ({ ...r, hidden: true }))) === true);
    check('and says no when one is showing', allHidden(rows) === false);
  });

  test('separators inside a layer must not split it', () => {
    const value = 'drop-shadow(0 0 2px rgba(0, 0, 0, 0.5)) blur(2px)';
    const rows = rowsOf('filter', value);
    check('a filter with spaces and commas inside stays one layer', rows.length === 2, JSON.stringify(rows.map((r) => r.item)));
    const off = textOf('filter', setHidden(rows, 0, true));
    check('and survives being hidden', off.includes('rgba(0, 0, 0, 0.5)'), off);
    check('with the comment around the whole thing', /^\/\* drop-shadow\(.*\) \*\//.test(off), off);
    const back = rowsOf('filter', off);
    check('and reads back as one hidden layer plus one showing', back.length === 2 && back[0].hidden && !back[1].hidden, JSON.stringify(back));
  });

  test('a layer that is several CSS functions', () => {
    const rows = rowsOf('transform', 'translate3d(10px, 20px, 0px) rotateX(0deg) rotateY(0deg) rotateZ(45deg)');
    check('a rotate stays one layer', rows.length === 2, JSON.stringify(rows.map((r) => r.item.type)));
    check('a move and a rotate', rows.map((r) => r.item.type).join(',') === 'move,rotate', JSON.stringify(rows.map((r) => r.item.type)));

    const off = textOf('transform', setHidden(rows, 1, true));
    check('hiding it wraps all three functions in one comment', (off.match(/\/\*/g) || []).length === 1, off);
    const back = rowsOf('transform', off);
    check('and it reads back as one hidden layer', back.length === 2, JSON.stringify(back.map((r) => r.item.type)));
    check('still a rotate', back[1].item.type === 'rotate' && back[1].hidden === true, JSON.stringify(back[1]));
    check('with its angle intact', back[1].item.z === '45deg', JSON.stringify(back[1].item));
    check(
      'showing it again restores the value',
      textOf('transform', setHidden(back, 1, false)) === 'translate3d(10px, 20px, 0px) rotateX(0deg) rotateY(0deg) rotateZ(45deg)',
      textOf('transform', setHidden(back, 1, false))
    );
  });

  test('transform: space-separated', () => {
    const rows = rowsOf('transform', 'translate(10px, 20px) rotate(45deg)');
    check('two transforms are read', rows.length === 2, JSON.stringify(rows.map((r) => r.item)));
    const off = textOf('transform', setHidden(rows, 0, true));
    check('hiding the first comments only that one', /^\/\*/.test(off) && off.includes('rotate'), off);
    const back = rowsOf('transform', off);
    check('and it round-trips', back.length === 2 && back[0].hidden && !back[1].hidden, JSON.stringify(back));
  });

  test('transition: comma-separated', () => {
    const rows = rowsOf('transition', 'opacity 200ms ease, transform 300ms linear');
    check('two transitions are read', rows.length === 2, JSON.stringify(rows.map((r) => r.item)));
    const off = textOf('transition', setHidden(rows, 1, true));
    check('the hidden one is commented', off.includes('/*') && off.includes('transform'), off);
    check('and the list is still comma-separated', off.includes(', '), off);
    const back = rowsOf('transition', off);
    check('and it round-trips', back.length === 2 && !back[0].hidden && back[1].hidden, JSON.stringify(back));
  });

  test('nothing, and nonsense', () => {
    check('an empty value has no layers', rowsOf('filter', '').length === 0);
    check('and serializes back to empty', textOf('filter', []) === '');
    check('an unreadable layer is skipped', rowsOf('filter', 'blur(5px) wat(1)').length === 1, JSON.stringify(rowsOf('filter', 'blur(5px) wat(1)')));
    check('an unterminated comment does not crash', Array.isArray(rowsOf('filter', 'blur(5px) /* invert(1)')));
  });

  test('three layers to work with', () => {
    const STARTS: Record<Kind, string> = {
      transition: 'opacity 200ms ease, transform 300ms linear, color 1s',
      'box-shadow': '0 1px 2px red, 0 2px 4px blue, 0 3px 6px green',
      'text-shadow': '0 1px 2px red, 0 2px 4px blue, 0 3px 6px green',
      filter: 'blur(5px) invert(100%) grayscale(50%)',
      transform: 'translate3d(10px, 20px, 0px) rotateX(0deg) rotateY(0deg) rotateZ(45deg) scale3d(2, 2, 1)',
    };
    for (const [prop, start] of Object.entries(STARTS) as [Kind, string][]) {
      const rows = rowsOf(prop, start);
      check(`${prop}: three layers to work with`, rows.length === 3, JSON.stringify(rows.map((r) => r.item)));
    }
  });

  test.skip('browser probe — needs Electron; jsdom does not apply CSS comments the way Chromium does');
});
