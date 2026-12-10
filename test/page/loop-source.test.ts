// @vitest-environment node
// The loop's data field: a source you can type past.
// Ported from test/loop-source.js

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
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
  // PropsPanel.tsx was decomposed into single-responsibility modules (see
  // wayfinder #260 / #275); the panel-wide behaviour these tests assert on
  // now spans that file plus the modules it imports from, so the source
  // checks below read all of them concatenated.
  const source = [
    'features/props/PropsPanel.tsx',
    'features/props/propBindings.tsx',
    'features/props/propNodeEditors.tsx',
  ]
    .map((rel) => fs.readFileSync(path.join(__dirname, '..', '..', 'electron-renderer', rel), 'utf8'))
    .join('\n');

  test('the panel still derives and swaps the source', () => {
    expect(source.includes('function sourceChip('), 'the panel still derives the source the same way').toBe(true);
    expect(source.includes('function withSource('), 'and still swaps it in place').toBe(true);
    expect(/chip=\{sourceChip\(fields\.data\)\}/.test(source), ['the field is the expression, not a button', 'the Data field no longer passes its source as a chip'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('what counts as the source', () => {
    expect(sourceChip('legalEntries') === 'legalEntries', 'a lone name is the whole of it').toBe(true);
    expect(sourceChip('post.data.tags') === 'post.data.tags', 'a path is too').toBe(true);
    expect(sourceChip('posts.filter(p => !p.draft)') === 'posts', 'what follows it is not').toBe(true);
    expect(sourceChip('posts[0]') === 'posts', 'an index is not').toBe(true);
    expect(sourceChip('posts.slice(0, 3)') === 'posts', 'nor is a call on it').toBe(true);
    expect(sourceChip('[]') === '', 'no source is no chip').toBe(true);
    expect(sourceChip('') === '', 'an empty field is no chip').toBe(true);
    expect(sourceChip('[1, 2, 3]') === '', 'a literal is no chip').toBe(true);
    expect(sourceChip('getPosts()') === '', ['a function call is no chip', sourceChip('getPosts()')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('choosing a different list keeps the code around it', () => {
    expect(withSource('posts', 'authors') === 'authors', 'picking replaces the source').toBe(true);
    expect(withSource('posts.filter(p => !p.draft)', 'authors') === 'authors.filter(p => !p.draft)', ['and keeps what was done to it', withSource('posts.filter(p => !p.draft)', 'authors')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(withSource('post.data.tags[0]', 'legalEntries') === 'legalEntries[0]', ['including an index', withSource('post.data.tags[0]', 'legalEntries')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(withSource('', 'authors') === 'authors', 'picking into an empty field just sets it').toBe(true);
    expect(withSource('[1, 2]', 'authors') === 'authors', 'and into a literal replaces it').toBe(true);
  });

  test('the chip opens the picker', () => {
    expect(/onChipClick=\{\(\) => \(sourceMenu \? setSourceMenu\(null\) : openSourceMenu\(\)\)\}/.test(source), 'the chip opens the picker').toBe(true);
    expect(!source.includes('prop-source-open'), ['and nothing else has to', 'the chevron beside the Data field is back'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/\.bind-menu, \.bind-handle, \.cm-chip/.test(source), ['and the press that opens it does not also close it', 'the picker treats the chip as outside itself, so a chip press opens and closes in one go'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('Data and Code both take an insert', () => {
    expect(/apiRef=\{dataApiRef\}/.test(source), 'the Data field takes an insert').toBe(true);
    expect(/apiRef=\{codeApiRef\}/.test(source), 'and so does the Code field').toBe(true);
    expect((source.match(/<BindHandle\s+active=\{insertAt\?\.field ===/g) || []).length === 2, 'both have a handle to open it with').toBe(true);
  });

  test('renaming the item is about the source, not the expression', () => {
    const renames = (before: string, after: string) => sourceChip(before) !== sourceChip(after);
    expect(renames('posts', 'authors'), 'a different list renames the item').toBe(true);
    expect(!renames('posts', 'posts.filter(p => !p.draft)'), 'a filter typed after it does not').toBe(true);
    expect(!renames('posts.slice(0, 3)', 'posts.slice(0, count)'), 'nor does a value dropped into one').toBe(true);
    expect(renames('[]', 'posts'), 'and a first list still does').toBe(true);
  });

  test('the chip is a mark over text', () => {
    const expr = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-renderer', 'primitives', 'ui', 'ExprInput.tsx'), 'utf8');
    expect(/Decoration\.mark\(\{ class: 'cm-chip' \}\)/.test(expr), 'the chip is a mark, not a widget').toBe(true);
    expect(/closest\('\.cm-chip, \.expr-chip'\)/.test(expr), 'and clicking it is handled').toBe(true);
    expect(/stops being a chip/.test(expr), ['a chip whose text is edited away stops being one', 'the decoration is mapped through edits instead of re-found'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
