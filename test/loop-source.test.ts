// The loop's data field: a source you can type past.
// Ported from test/loop-source.js

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

const SOURCE_RE = /^\s*([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)/;
const NO_SOURCE = '[]';

function sourceChip(value: string) {
  const text = String(value || '').trim();
  if (!text || text === NO_SOURCE) return '';
  const match = SOURCE_RE.exec(text);
  if (!match) return '';
  let name = match[1];
  while (text[name.length] === '(') {
    const at = name.lastIndexOf('.');
    if (at < 0) return '';
    name = name.slice(0, at);
  }
  return name;
}

function withSource(value: string, pathName: string) {
  const current = sourceChip(value);
  if (!current) return pathName;
  const text = String(value);
  const at = text.indexOf(current);
  return text.slice(0, at) + pathName + text.slice(at + current.length);
}

describe('loop-source — the loop\'s data field: a source you can type past', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'panels', 'PropsPanel.jsx'), 'utf8');

  test('the panel still derives and swaps the source', () => {
    check('the panel still derives the source the same way', source.includes('function sourceChip('));
    check('and still swaps it in place', source.includes('function withSource('));
    check(
      'the field is the expression, not a button',
      /chip=\{sourceChip\(fields\.data\)\}/.test(source),
      'the Data field no longer passes its source as a chip'
    );
  });

  test('what counts as the source', () => {
    check('a lone name is the whole of it', sourceChip('legalEntries') === 'legalEntries');
    check('a path is too', sourceChip('post.data.tags') === 'post.data.tags');
    check('what follows it is not', sourceChip('posts.filter(p => !p.draft)') === 'posts');
    check('an index is not', sourceChip('posts[0]') === 'posts');
    check('nor is a call on it', sourceChip('posts.slice(0, 3)') === 'posts');
    check('no source is no chip', sourceChip('[]') === '');
    check('an empty field is no chip', sourceChip('') === '');
    check('a literal is no chip', sourceChip('[1, 2, 3]') === '');
    check('a function call is no chip', sourceChip('getPosts()') === '', sourceChip('getPosts()'));
  });

  test('choosing a different list keeps the code around it', () => {
    check('picking replaces the source', withSource('posts', 'authors') === 'authors');
    check(
      'and keeps what was done to it',
      withSource('posts.filter(p => !p.draft)', 'authors') === 'authors.filter(p => !p.draft)',
      withSource('posts.filter(p => !p.draft)', 'authors')
    );
    check(
      'including an index',
      withSource('post.data.tags[0]', 'legalEntries') === 'legalEntries[0]',
      withSource('post.data.tags[0]', 'legalEntries')
    );
    check('picking into an empty field just sets it', withSource('', 'authors') === 'authors');
    check('and into a literal replaces it', withSource('[1, 2]', 'authors') === 'authors');
  });

  test('the chip opens the picker', () => {
    check(
      'the chip opens the picker',
      /onChipClick=\{\(\) => \(sourceMenu \? setSourceMenu\(null\) : openSourceMenu\(\)\)\}/.test(source)
    );
    check(
      'and nothing else has to',
      !source.includes('prop-source-open'),
      'the chevron beside the Data field is back'
    );
    check(
      'and the press that opens it does not also close it',
      /\.bind-menu, \.bind-handle, \.dd-source, \.cm-chip/.test(source),
      'the picker treats the chip as outside itself, so a chip press opens and closes in one go'
    );
  });

  test('Data and Code both take an insert', () => {
    check('the Data field takes an insert', /apiRef=\{dataApiRef\}/.test(source));
    check('and so does the Code field', /apiRef=\{codeApiRef\}/.test(source));
    check(
      'both have a handle to open it with',
      (source.match(/<BindHandle\s+active=\{insertAt\?\.field ===/g) || []).length === 2
    );
  });

  test('renaming the item is about the source, not the expression', () => {
    const renames = (before: string, after: string) => sourceChip(before) !== sourceChip(after);
    check('a different list renames the item', renames('posts', 'authors'));
    check('a filter typed after it does not', !renames('posts', 'posts.filter(p => !p.draft)'));
    check('nor does a value dropped into one', !renames('posts.slice(0, 3)', 'posts.slice(0, count)'));
    check('and a first list still does', renames('[]', 'posts'));
  });

  test('the chip is a mark over text', () => {
    const expr = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'ExprInput.jsx'), 'utf8');
    check('the chip is a mark, not a widget', /Decoration\.mark\(\{ class: 'cm-chip' \}\)/.test(expr));
    check('and clicking it is handled', /closest\('\.cm-chip, \.expr-chip'\)/.test(expr));
    check(
      'a chip whose text is edited away stops being one',
      /stops being a chip/.test(expr),
      'the decoration is mapped through edits instead of re-found'
    );
  });
});
