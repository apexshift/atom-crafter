// @vitest-environment node
// Searching the insert palette.
// Ported from test/insert-search.js — ranks items without a DOM.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { rankInsertItems } from '../../electron-renderer/primitives/insertRank.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const comp = (name: string, folder: string) => ({ type: 'component', name, label: name, sub: folder, cat: 'components' });
const tag = (t: string) => ({ type: 'element', tag: t, label: `<${t}>`, search: t, cat: 'elements' });
const ITEMS = [
  comp('Form', 'Form'),
  comp('FormattedDate', 'Utility'),
  comp('Choice', 'Form'),
  comp('Fieldset', 'Form'),
  comp('Input', 'Form'),
  comp('Select', 'Form'),
  comp('Textarea', 'Form'),
  comp('Card', 'Media'),
  { type: 'astroAsset', name: 'Image', label: '<Image>', sub: 'astro:assets', search: 'Image astro assets optimised', cat: 'components' },
  tag('form'),
  tag('input'),
  tag('select'),
  tag('div'),
  tag('textarea'),
  { type: 'map', label: 'Loop', sub: 'items.map', cat: 'other' },
  { type: 'text', label: 'Text', cat: 'other' },
];

const names = (q: string) => rankInsertItems(ITEMS, q).map((i: { label: string }) => i.label);

describe('insert-search — words, and where they land', () => {
  test("a project's own things come first", () => {
    const list = names('form');
    expect(list[0] === 'Form', ['typing a word finds the component first', list.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const firstTag = list.findIndex((l) => l.startsWith('<') && l !== '<Image>');
    const lastComp = list.reduce((at, l, i) => (l.startsWith('<') && l !== '<Image>' ? at : i), -1);
    expect(firstTag === -1 || firstTag > lastComp, ['and no element sits above a component', list.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(list.includes('<form>'), ['the tag is still offered', list.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a finished word is a word', () => {
    const still = names('form');
    expect(still.includes('FormattedDate'), ['while it is being typed, a beginning is enough', still.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const done = names('form ');
    expect(!done.includes('FormattedDate'), ['a space finishes it', done.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(done.includes('Form') && done.includes('<form>'), ['and what IS called form stays', done.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(['Choice', 'Fieldset', 'Input', 'Select', 'Textarea'].every((n) => done.includes(n)), ['along with everything in the folder called Form', done.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!done.includes('Card'), ['but nothing from another folder', done.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a word finished by the next word', () => {
    const list = names('form input');
    expect(list[0] === 'Input', ['two words find the one thing they both land on', list.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!list.includes('<input>'), ['and not the other folders’ inputs', list.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!list.includes('FormattedDate'), ['nor the component whose name merely starts that way', list.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(list.length === 1, ['nothing else creeps in', list.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the same for another of them', () => {
    const list = names('form select');
    expect(list.join(' | ') === 'Select', ['the same for another of them', list.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('said the other way round it is the same thing', () => {
    expect(names('input form')[0] === 'Input', ['said the other way round it is the same thing', names('input form').join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the pieces of a name', () => {
    expect(names('date').includes('FormattedDate'), ['a camelCase name can be found by its second word', names('date').join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(names('formatted').includes('FormattedDate'), ['and by its first', names('formatted').join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(names('astro:assets').includes('<Image>'), ['a name with a colon in it reads as it is written', names('astro:assets').join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(names('assets').includes('<Image>'), ['or by the word after it', names('assets').join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('what must not change', () => {
    expect(rankInsertItems(ITEMS, '').length === ITEMS.length, 'an empty query is the list itself').toBe(true);
    expect(rankInsertItems(ITEMS, '')[0].label === 'Form', 'and keeps its order').toBe(true);
    expect(rankInsertItems(ITEMS, '   ').length === ITEMS.length, 'spaces alone are an empty query').toBe(true);
    expect(names('zzz').length === 0, ['a word nothing answers to finds nothing', names('zzz').join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(names('loop').includes('Loop'), ['the odds and ends are still findable', names('loop').join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const text = names('text');
    expect(text.includes('<textarea>') && text.includes('Text'), ['an element is offered before the odds and ends', text.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(text.indexOf('<textarea>') < text.indexOf('Text'), ['in that order', text.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(text.indexOf('Textarea') < text.indexOf('<textarea>'), ['and both below the components', text.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the palette asks for this', () => {
    const palette = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'primitives', 'ui', 'InsertSearch.tsx'), 'utf8');
    expect(/rankInsertItems\(items, query\)/.test(palette), ['the palette ranks through it', 'the palette scores its own way again'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!/query\.trim\(\)/.test(palette), ['and hands it the query untrimmed, because the space means something', 'a trimmed query cannot tell a finished word from an unfinished one'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
