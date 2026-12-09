// Turning a layer off without throwing it away.
// Ported from test/hideable.js — helpers imported directly; browser probe skipped.

import { parseHideable, serializeHideable, allHidden, type Hideable } from '../../electron-renderer/features/style-panel/lib/hideable.js';
import { parseFilters, serializeFilters, type Filter } from '../../electron-renderer/features/style-panel/lib/filter.js';
import { parseTransforms, serializeTransforms, type Transform } from '../../electron-renderer/features/style-panel/lib/transform.js';
import { parseTransitions, serializeTransitions, type Transition } from '../../electron-renderer/features/style-panel/lib/transition.js';
import { parseBoxShadows, serializeBoxShadows, type BoxShadow } from '../../electron-renderer/features/style-panel/lib/box-shadow.js';
import { parseShadows, serializeShadows, type Shadow } from '../../electron-renderer/features/style-panel/lib/text-shadow.js';

// Each kind has its own pair of rowsOf/textOf helpers that keep the item type
// within the closure — no cross-kind casts needed.
function makeKind<T>(
  sep: ' ' | ',',
  parse: (text: string) => T[],
  serialize: (list: T[]) => string
) {
  const rows = (value: string) => parseHideable(value, sep, parse);
  const text = (rs: Hideable<T>[]) => serializeHideable(rs, sep, serialize);
  return { rows, text };
}

const FILTER = makeKind(' ', parseFilters, serializeFilters);
const TRANSFORM = makeKind(' ', parseTransforms, serializeTransforms);
const TRANSITION = makeKind(',', parseTransitions, serializeTransitions);
const BOX_SHADOW = makeKind(',', parseBoxShadows, serializeBoxShadows);
const TEXT_SHADOW = makeKind(',', parseShadows, serializeShadows);

type Kind = 'filter' | 'transform' | 'transition' | 'box-shadow' | 'text-shadow';

type AnyItem = Filter | Transform | Transition | BoxShadow | Shadow;
type AnyRow = Hideable<AnyItem>;

function rowsOf(kind: Kind, value: string): AnyRow[] {
  if (kind === 'filter') return FILTER.rows(value);
  if (kind === 'transform') return TRANSFORM.rows(value);
  if (kind === 'transition') return TRANSITION.rows(value);
  if (kind === 'box-shadow') return BOX_SHADOW.rows(value);
  return TEXT_SHADOW.rows(value);
}
function textOf(kind: Kind, rows: AnyRow[]): string {
  if (!Array.isArray(rows)) return '';
  if (kind === 'filter') return FILTER.text(rows as Hideable<Filter>[]);
  if (kind === 'transform') return TRANSFORM.text(rows as Hideable<Transform>[]);
  if (kind === 'transition') return TRANSITION.text(rows as Hideable<Transition>[]);
  if (kind === 'box-shadow') return BOX_SHADOW.text(rows as Hideable<BoxShadow>[]);
  return TEXT_SHADOW.text(rows as Hideable<Shadow>[]);
}
const setHidden = (rows: AnyRow[], i: number, hidden: boolean): AnyRow[] => rows.map((r, j) => (j === i ? { ...r, hidden } : r));

describe('hideable — turning a layer off without throwing it away', () => {
  test('hiding, and getting it back', () => {
    const start = 'blur(5px) invert(100%)';
    const rows = rowsOf('filter', start);
    expect(rows.length === 2, ['both layers are read', JSON.stringify(rows)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(rows.every((r) => !r.hidden), ['and neither starts hidden', JSON.stringify(rows)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const off = textOf('filter', setHidden(rows, 1, true));
    expect(off === 'blur(5px) /* invert(100%) */', ['hiding one comments it out', JSON.stringify(off)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(off.includes('invert(100%)'), ['and its text is still there', off].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const back = rowsOf('filter', off);
    expect(back.length === 2, ['reading it back finds both again', JSON.stringify(back)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(back[1].hidden === true, ['with the second marked hidden', JSON.stringify(back)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(back[0].hidden === false, ['and the first not', JSON.stringify(back)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const on = textOf('filter', setHidden(back, 1, false));
    expect(on === start, ['turning it back on restores the value exactly', JSON.stringify(on)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('hiding the only layer', () => {
    const rows = rowsOf('filter', 'blur(5px)');
    const off = textOf('filter', setHidden(rows, 0, true));
    expect(off.trim() !== '', ['hiding the only layer still writes a value', JSON.stringify(off)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(off.startsWith('none'), ['a valid one', JSON.stringify(off)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(off.includes('blur(5px)'), ['with the layer kept in a comment', JSON.stringify(off)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const back = rowsOf('filter', off);
    expect(back.length === 1, ['reading it back finds one layer, not two', JSON.stringify(back)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(back[0].hidden === true, ['and it is the hidden one', JSON.stringify(back)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(textOf('filter', setHidden(back, 0, false)) === 'blur(5px)', ['restoring it drops the placeholder', textOf('filter', setHidden(back, 0, false))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(allHidden(rows.map((r) => ({ ...r, hidden: true }))) === true, 'allHidden agrees').toBe(true);
    expect(allHidden(rows) === false, 'and says no when one is showing').toBe(true);
  });

  test('separators inside a layer must not split it', () => {
    const value = 'drop-shadow(0 0 2px rgba(0, 0, 0, 0.5)) blur(2px)';
    const rows = rowsOf('filter', value);
    expect(rows.length === 2, ['a filter with spaces and commas inside stays one layer', JSON.stringify(rows.map((r) => r.item))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const off = textOf('filter', setHidden(rows, 0, true));
    expect(off.includes('rgba(0, 0, 0, 0.5)'), ['and survives being hidden', off].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/^\/\* drop-shadow\(.*\) \*\//.test(off), ['with the comment around the whole thing', off].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const back = rowsOf('filter', off);
    expect(back.length === 2 && back[0].hidden && !back[1].hidden, ['and reads back as one hidden layer plus one showing', JSON.stringify(back)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a layer that is several CSS functions', () => {
    const rawRows = rowsOf('transform', 'translate3d(10px, 20px, 0px) rotateX(0deg) rotateY(0deg) rotateZ(45deg)');
    if (!Array.isArray(rawRows)) throw new Error('rowsOf must return an array');
    const rows = rawRows as Hideable<Transform>[];
    expect(rows.length === 2, ['a rotate stays one layer', JSON.stringify(rows.map((r) => r.item.type))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(rows.map((r) => r.item.type).join(',') === 'move,rotate', ['a move and a rotate', JSON.stringify(rows.map((r) => r.item.type))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const off = textOf('transform', setHidden(rows, 1, true));
    expect((off.match(/\/\*/g) || []).length === 1, ['hiding it wraps all three functions in one comment', off].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const rawBack = rowsOf('transform', off);
    if (!Array.isArray(rawBack)) throw new Error('rowsOf must return an array');
    const back = rawBack as Hideable<Transform>[];
    expect(back.length === 2, ['and it reads back as one hidden layer', JSON.stringify(back.map((r) => r.item.type))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(back[1].item.type === 'rotate' && back[1].hidden === true, ['still a rotate', JSON.stringify(back[1])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(back[1].item.z === '45deg', ['with its angle intact', JSON.stringify(back[1].item)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(textOf('transform', setHidden(back, 1, false)) === 'translate3d(10px, 20px, 0px) rotateX(0deg) rotateY(0deg) rotateZ(45deg)', ['showing it again restores the value', textOf('transform', setHidden(back, 1, false))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('transform: space-separated', () => {
    const rows = rowsOf('transform', 'translate(10px, 20px) rotate(45deg)');
    expect(rows.length === 2, ['two transforms are read', JSON.stringify(rows.map((r) => r.item))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const off = textOf('transform', setHidden(rows, 0, true));
    expect(/^\/\*/.test(off) && off.includes('rotate'), ['hiding the first comments only that one', off].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const back = rowsOf('transform', off);
    expect(back.length === 2 && back[0].hidden && !back[1].hidden, ['and it round-trips', JSON.stringify(back)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('transition: comma-separated', () => {
    const rows = rowsOf('transition', 'opacity 200ms ease, transform 300ms linear');
    expect(rows.length === 2, ['two transitions are read', JSON.stringify(rows.map((r) => r.item))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const off = textOf('transition', setHidden(rows, 1, true));
    expect(off.includes('/*') && off.includes('transform'), ['the hidden one is commented', off].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(off.includes(', '), ['and the list is still comma-separated', off].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const back = rowsOf('transition', off);
    expect(back.length === 2 && !back[0].hidden && back[1].hidden, ['and it round-trips', JSON.stringify(back)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('nothing, and nonsense', () => {
    expect(rowsOf('filter', '').length === 0, 'an empty value has no layers').toBe(true);
    expect(textOf('filter', []) === '', 'and serializes back to empty').toBe(true);
    expect(rowsOf('filter', 'blur(5px) wat(1)').length === 1, ['an unreadable layer is skipped', JSON.stringify(rowsOf('filter', 'blur(5px) wat(1)'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(Array.isArray(rowsOf('filter', 'blur(5px) /* invert(1)')), 'an unterminated comment does not crash').toBe(true);
  });

  test('three layers to work with', () => {
    const STARTS: Record<Kind, string> = {
      transition: 'opacity 200ms ease, transform 300ms linear, color 1s',
      'box-shadow': '0 1px 2px red, 0 2px 4px blue, 0 3px 6px green',
      'text-shadow': '0 1px 2px red, 0 2px 4px blue, 0 3px 6px green',
      filter: 'blur(5px) invert(100%) grayscale(50%)',
      transform: 'translate3d(10px, 20px, 0px) rotateX(0deg) rotateY(0deg) rotateZ(45deg) scale3d(2, 2, 1)',
    };
    const kinds: Kind[] = ['filter', 'transform', 'transition', 'box-shadow', 'text-shadow'];
    for (const prop of kinds) {
      const start = STARTS[prop];
      const rows = rowsOf(prop, start);
      expect(rows.length === 3, [`${prop}: three layers to work with`, JSON.stringify(rows.map((r) => r.item))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
  });

  test.skip('browser probe — needs Electron; jsdom does not apply CSS comments the way Chromium does');
});
