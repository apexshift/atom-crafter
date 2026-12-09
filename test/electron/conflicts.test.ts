// @vitest-environment node
// Reading a conflicted file, and putting it back together.
// Ported from test/conflicts.js

import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { install: installTsLoader, restore: restoreTsLoader }: {
  install: () => void;
  restore: () => void;
} = require('../loadElectronTs.cjs');
installTsLoader();
type ConflictPart = { kind: string; ours?: string; theirs?: string; text?: string; changedBy?: string; merged?: string };
type DiffRun = { common: string[]; ours?: undefined; theirs?: undefined } | { ours: string[]; theirs: string[]; common?: undefined; changedBy?: string };
function requireConflicts() {
  const _m = require('../../electron-main/parse/conflicts.ts');
  if (typeof _m !== 'object') throw new Error('expected module');
  if (_m === null) throw new Error('expected module');
  return _m as {
    parseConflict: (text: unknown) => ConflictPart[];
    renderResolved: (parts: ConflictPart[] | null | undefined, picks?: string[]) => string;
    clashCount: (parts: ConflictPart[]) => number;
    threeWay: (base: string[], ours: string[], theirs: string[]) => DiffRun[];
    mergeInline: (base: string | null, ours: string, theirs: string) => string | null;
  };
}
const { parseConflict, renderResolved, clashCount, threeWay, mergeInline } = requireConflicts();
restoreTsLoader();
const conflicted = [
  'top unchanged',
  '<<<<<<< HEAD',
  'HERO MAIN',
  '=======',
  'HERO FEATURE',
  '>>>>>>> feature',
  'middle unchanged',
  '<<<<<<< HEAD',
  'FOOTER MAIN',
  '=======',
  'FOOTER FEATURE',
  '>>>>>>> feature',
  'bottom unchanged',
].join('\n');

describe('conflicts — reading a conflicted file and putting it back together', () => {
  test('both disagreements are found and markers are not kept', () => {
    const parts = parseConflict(conflicted);
    expect(clashCount(parts) === 2, ['both disagreements are found', String(clashCount(parts))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const clashes = parts.filter((p) => p.kind === 'clash');
    expect(clashes[0].ours === 'HERO MAIN', ["this branch's side is read", clashes[0].ours].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(clashes[0].theirs === 'HERO FEATURE', ['and the incoming side', clashes[0].theirs].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(clashes[1].ours === 'FOOTER MAIN', ['the second one too', clashes[1].ours].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!parts.some((p) => JSON.stringify(p).includes('<<<<<<<') || JSON.stringify(p).includes('=======')), ['no marker text is kept as content', JSON.stringify(parts)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('putting it back: ours, theirs, mixed, both', () => {
    const parts = parseConflict(conflicted);
    const ours = renderResolved(parts, ['ours', 'ours']);
    expect(ours === 'top unchanged\nHERO MAIN\nmiddle unchanged\nFOOTER MAIN\nbottom unchanged', ["keeping this branch throughout gives this branch's file", JSON.stringify(ours)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const theirs = renderResolved(parts, ['theirs', 'theirs']);
    expect(theirs === 'top unchanged\nHERO FEATURE\nmiddle unchanged\nFOOTER FEATURE\nbottom unchanged', ['keeping the incoming one gives theirs', JSON.stringify(theirs)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const mixed = renderResolved(parts, ['theirs', 'ours']);
    expect(mixed === 'top unchanged\nHERO FEATURE\nmiddle unchanged\nFOOTER MAIN\nbottom unchanged', ['one from each branch is possible', JSON.stringify(mixed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const both = renderResolved(parts, ['both', 'ours']);
    expect(both === 'top unchanged\nHERO MAIN\nHERO FEATURE\nmiddle unchanged\nFOOTER MAIN\nbottom unchanged', ['keeping both puts them one after the other', JSON.stringify(both)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    for (const picks of [['ours', 'ours'], ['theirs', 'theirs'], ['theirs', 'ours'], ['both', 'both']]) {
      const out = renderResolved(parts, picks);
      expect(out.includes('top unchanged') && out.includes('middle unchanged') && out.includes('bottom unchanged'), [`agreed text survives ${picks.join('/')}`, out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
  });

  test('answers that are missing or wrong keep this branch', () => {
    const parts = parseConflict(conflicted);
    const none = renderResolved(parts, []);
    expect(none.includes('HERO MAIN') && !none.includes('HERO FEATURE'), ['no answer keeps your own work', none].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(renderResolved(parts, ['sideways', 'ours']).includes('HERO MAIN'), 'an unknown answer does the same').toBe(true);
    expect(renderResolved(parts).includes('HERO MAIN'), 'a missing picks argument does not throw').toBe(true);
    expect(renderResolved(undefined, ['ours']) === '', 'and neither does a missing file').toBe(true);
  });

  test('files that are not what we expect', () => {
    const plain = 'just a file\nwith two lines';
    const parts = parseConflict(plain);
    expect(clashCount(parts) === 0, 'a file with no conflict has nothing to choose').toBe(true);
    expect(renderResolved(parts, []) === plain, ['and rebuilds byte for byte', JSON.stringify(renderResolved(parts, []))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(renderResolved(parseConflict(''), []) === '', 'empty text is handled').toBe(true);
    expect(renderResolved(parseConflict(null), []) === '', 'null text is handled').toBe(true);

    const broken = 'before\n<<<<<<< HEAD\nsomething\nafter';
    const brokenParts = parseConflict(broken);
    expect(clashCount(brokenParts) === 0, ['an unclosed marker is not treated as a conflict', JSON.stringify(brokenParts)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(renderResolved(brokenParts, []) === broken, ['and no line is lost', JSON.stringify(renderResolved(brokenParts, []))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const added = 'a\n<<<<<<< HEAD\n=======\nnew from them\n>>>>>>> feature\nb';
    const addedParts = parseConflict(added);
    expect(clashCount(addedParts) === 1, 'a one-sided change is still a choice').toBe(true);
    expect(renderResolved(addedParts, ['theirs']) === 'a\nnew from them\nb', ['taking theirs adds the block', JSON.stringify(renderResolved(addedParts, ['theirs']))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(renderResolved(addedParts, ['ours']) === 'a\n\nb', ['taking ours leaves nothing behind', JSON.stringify(renderResolved(addedParts, ['ours']))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(renderResolved(addedParts, ['both']) === 'a\nnew from them\nb', ['both is just the one that exists', JSON.stringify(renderResolved(addedParts, ['both']))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('diff3 markers still give one disagreement and drop the ancestor', () => {
    const diff3 = [
      'a',
      '<<<<<<< HEAD',
      'mine',
      '||||||| base',
      'the original',
      '=======',
      'theirs',
      '>>>>>>> feature',
      'b',
    ].join('\n');
    const parts = parseConflict(diff3);
    expect(clashCount(parts) === 1, ['diff3 markers still give one disagreement', JSON.stringify(parts)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const clash = parts.find((p) => p.kind === 'clash');
    if (!clash) throw new Error('clash not found');
    expect(clash.ours === 'mine', ["with this branch's side", JSON.stringify(clash.ours)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(clash.theirs === 'theirs', ['and the incoming side', JSON.stringify(clash.theirs)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!JSON.stringify(clash).includes('the original'), ['and the ancestor offered as neither', JSON.stringify(clash)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(renderResolved(parts, ['ours']) === 'a\nmine\nb', ['rebuilding drops the ancestor', JSON.stringify(renderResolved(parts, ['ours']))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('two adjacent edits are two decisions', () => {
    const src = [
      '<<<<<<< HEAD',
      '  <h2>Heading 2</h2>',
      '  <p>Paragraph EDITED ON MAIN</p>',
      '||||||| base',
      '  <h2>Heading 2</h2>',
      '  <p>Paragraph original</p>',
      '=======',
      '  <h2>Heading 3</h2>',
      '  <p>Paragraph original</p>',
      '>>>>>>> new-branch',
    ].join('\n');
    const parts = parseConflict(src);
    expect(clashCount(parts) === 2, ['two adjacent edits are two decisions', JSON.stringify(parts)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const clashes = parts.filter((p) => p.kind === 'clash');
    expect(clashes[0].changedBy === 'theirs', ['the heading is credited to the incoming branch', JSON.stringify(clashes[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(clashes[1].changedBy === 'ours', ['the paragraph to this one', JSON.stringify(clashes[1])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const picks = clashes.map((c) => (c.changedBy === 'theirs' ? 'theirs' : 'ours'));
    const out = renderResolved(parts, picks);
    expect(out.includes('Heading 3'), ['the heading comes from the branch that changed it', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(out.includes('EDITED ON MAIN'), ['the paragraph from the branch that changed it', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!out.includes('Heading 2') && !out.includes('Paragraph original'), ['and nothing is duplicated', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(out.split('\n').filter((l) => l.trim()).length === 2, ['the file has just the two lines', JSON.stringify(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('edits that really do overlap stay one decision', () => {
    const src = [
      '<<<<<<< HEAD',
      'title from main',
      '||||||| base',
      'the original title',
      '=======',
      'title from feature',
      '>>>>>>> feature',
    ].join('\n');
    const parts = parseConflict(src);
    expect(clashCount(parts) === 1, ['one line both changed is one decision', JSON.stringify(parts)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const bothClash = parts.find((p) => p.kind === 'clash');
    if (!bothClash) throw new Error('clash not found');
    expect(bothClash.changedBy === 'both', 'and is marked as a real disagreement').toBe(true);
  });

  test('the ancestor is never offered as a version', () => {
    const parts = parseConflict(
      ['<<<<<<< HEAD', 'mine', '||||||| base', 'ORIGINAL', '=======', 'theirs', '>>>>>>> f'].join('\n')
    );
    const out = JSON.stringify(parts);
    expect(!out.includes('ORIGINAL'), ['the ancestor is not one of the choices', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!renderResolved(parts, ['both']).includes('ORIGINAL'), 'and never lands in the rebuilt file').toBe(true);
  });

  test('the splitter on its own', () => {
    const base = ['a', 'b', 'c', 'd'];
    const runs = threeWay(base, ['A', 'b', 'c', 'd'], ['a', 'b', 'c', 'D']);
    const clashes = runs.filter((r) => !r.common);
    expect(clashes.length === 2, ['separate edits split apart', JSON.stringify(runs)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(clashes[0].changedBy === 'ours' && clashes[1].changedBy === 'theirs', ['each credited to its own side', JSON.stringify(clashes)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(runs.some((r) => r.common && r.common.includes('b')), ['untouched lines are common', JSON.stringify(runs)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const none = threeWay(base, base, base).filter((r) => !r.common);
    expect(none.length === 0, ['an unchanged region asks nothing', JSON.stringify(none)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const del = threeWay(base, ['a', 'd'], base).filter((r) => !r.common);
    expect(del.length === 1, ['a deletion is one decision', JSON.stringify(del)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(del[0].changedBy === 'ours', ['credited to the side that deleted', JSON.stringify(del[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(del[0].theirs.join(',') === 'b,c', ['with the other side keeping the lines', JSON.stringify(del[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('inline merge of two edits that never touch', () => {
    expect(mergeInline('<h2>Hi</h2>', '<h2 class="a">Hi</h2>', '<h2>Hello</h2>') === '<h2 class="a">Hello</h2>', ['a class on one side and new words on the other combine', JSON.stringify(mergeInline('<h2>Hi</h2>', '<h2 class="a">Hi</h2>', '<h2>Hello</h2>'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(mergeInline('  <p>a</p>', '  <p class="x">a</p>', '  <p>b</p>') === '  <p class="x">b</p>', ['indentation is preserved exactly', JSON.stringify(mergeInline('  <p>a</p>', '  <p class="x">a</p>', '  <p>b</p>'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(mergeInline('<h2>Title</h2>', '<h2>From main</h2>', '<h2>From branch</h2>') === null, 'the same words rewritten twice is still a question').toBe(true);
    expect(mergeInline('<h2>Hi</h2>', '<h2 class="a">Hi</h2>', '<h2 id="b">Hi</h2>') === null, 'two attributes added at the same spot is still a question').toBe(true);
    expect(mergeInline(null, 'a', 'b') === null, 'with no ancestor it will not guess').toBe(true);
    expect(mergeInline('same', 'same', 'same') === null, 'and an unchanged line offers nothing').toBe(true);
  });

  test('the combined version, end to end', () => {
    const src = [
      '<<<<<<< HEAD',
      '  <h2 class="title">Heading 2</h2>',
      '||||||| base',
      '  <h2>Heading 2</h2>',
      '=======',
      '  <h2>Heading 3</h2>',
      '>>>>>>> new-branch',
    ].join('\n');
    const parts = parseConflict(src);
    const clash = parts.find((p) => p.kind === 'clash');
    if (!clash) throw new Error('clash not found');
    expect(clash.merged != null, ['a combinable clash carries the combined text', JSON.stringify(clash)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(clash.merged === '  <h2 class="title">Heading 3</h2>', ['holding both edits', JSON.stringify(clash.merged)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(clash.changedBy === 'both', 'and it is still marked as both having changed').toBe(true);
    expect(renderResolved(parts, ['merged']) === '  <h2 class="title">Heading 3</h2>', ['choosing it rebuilds the file with both', JSON.stringify(renderResolved(parts, ['merged']))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(renderResolved(parts, ['ours']).includes('Heading 2'), 'one side alone is still available').toBe(true);
    expect(renderResolved(parts, ['theirs']).includes('Heading 3'), 'and the other').toBe(true);

    const plain = parseConflict(
      ['<<<<<<< HEAD', 'aaa', '||||||| base', 'bbb', '=======', 'ccc', '>>>>>>> f'].join('\n')
    ).find((p) => p.kind === 'clash');
    if (!plain) throw new Error('plain clash not found');
    expect(plain.merged === undefined, ['an uncombinable clash has no combined version', JSON.stringify(plain)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(renderResolved([plain], ['merged']) === 'aaa', ['and asking for one falls back to your side', JSON.stringify(renderResolved([plain], ['merged']))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
