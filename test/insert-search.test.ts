// Searching the insert palette.
// Ported from test/insert-search.js — ranks items without a DOM.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { rankInsertItems } from '../src/insertRank.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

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
    check('typing a word finds the component first', list[0] === 'Form', list.join(' | '));
    const firstTag = list.findIndex((l) => l.startsWith('<') && l !== '<Image>');
    const lastComp = list.reduce((at, l, i) => (l.startsWith('<') && l !== '<Image>' ? at : i), -1);
    check(
      'and no element sits above a component',
      firstTag === -1 || firstTag > lastComp,
      list.join(' | ')
    );
    check('the tag is still offered', list.includes('<form>'), list.join(' | '));
  });

  test('a finished word is a word', () => {
    const still = names('form');
    check('while it is being typed, a beginning is enough', still.includes('FormattedDate'), still.join(' | '));

    const done = names('form ');
    check('a space finishes it', !done.includes('FormattedDate'), done.join(' | '));
    check('and what IS called form stays', done.includes('Form') && done.includes('<form>'), done.join(' | '));
    check(
      'along with everything in the folder called Form',
      ['Choice', 'Fieldset', 'Input', 'Select', 'Textarea'].every((n) => done.includes(n)),
      done.join(' | ')
    );
    check('but nothing from another folder', !done.includes('Card'), done.join(' | '));
  });

  test('a word finished by the next word', () => {
    const list = names('form input');
    check('two words find the one thing they both land on', list[0] === 'Input', list.join(' | '));
    check('and not the other folders’ inputs', !list.includes('<input>'), list.join(' | '));
    check('nor the component whose name merely starts that way', !list.includes('FormattedDate'), list.join(' | '));
    check('nothing else creeps in', list.length === 1, list.join(' | '));
  });

  test('the same for another of them', () => {
    const list = names('form select');
    check('the same for another of them', list.join(' | ') === 'Select', list.join(' | '));
  });

  test('said the other way round it is the same thing', () => {
    check('said the other way round it is the same thing', names('input form')[0] === 'Input', names('input form').join(' | '));
  });

  test('the pieces of a name', () => {
    check('a camelCase name can be found by its second word', names('date').includes('FormattedDate'), names('date').join(' | '));
    check('and by its first', names('formatted').includes('FormattedDate'), names('formatted').join(' | '));
    check(
      'a name with a colon in it reads as it is written',
      names('astro:assets').includes('<Image>'),
      names('astro:assets').join(' | ')
    );
    check('or by the word after it', names('assets').includes('<Image>'), names('assets').join(' | '));
  });

  test('what must not change', () => {
    check('an empty query is the list itself', rankInsertItems(ITEMS, '').length === ITEMS.length);
    check('and keeps its order', rankInsertItems(ITEMS, '')[0].label === 'Form');
    check('spaces alone are an empty query', rankInsertItems(ITEMS, '   ').length === ITEMS.length);
    check('a word nothing answers to finds nothing', names('zzz').length === 0, names('zzz').join(' | '));
    check('the odds and ends are still findable', names('loop').includes('Loop'), names('loop').join(' | '));
    const text = names('text');
    check('an element is offered before the odds and ends', text.includes('<textarea>') && text.includes('Text'), text.join(' | '));
    check('in that order', text.indexOf('<textarea>') < text.indexOf('Text'), text.join(' | '));
    check('and both below the components', text.indexOf('Textarea') < text.indexOf('<textarea>'), text.join(' | '));
  });

  test('the palette asks for this', () => {
    const palette = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'InsertSearch.jsx'), 'utf8');
    check('the palette ranks through it', /rankInsertItems\(items, query\)/.test(palette), 'the palette scores its own way again');
    check(
      'and hands it the query untrimmed, because the space means something',
      !/query\.trim\(\)/.test(palette),
      'a trimmed query cannot tell a finished word from an unfinished one'
    );
  });
});
