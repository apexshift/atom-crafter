// @vitest-environment node
// Reading a conflicted file, and putting it back together.
// Ported from test/conflicts.js

import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { parseConflict, renderResolved, clashCount, threeWay, mergeInline } = require('../electron/conflicts.js') as {
  parseConflict: (text: any) => any[];
  renderResolved: (parts: any, picks?: any[]) => string;
  clashCount: (parts: any[]) => number;
  threeWay: (base: string[], ours: string[], theirs: string[]) => any[];
  mergeInline: (base: string | null, ours: string, theirs: string) => string | null;
};

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? ` — ${detail}` : ''}`).toBe(true);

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
    check('both disagreements are found', clashCount(parts) === 2, String(clashCount(parts)));
    const clashes = parts.filter((p) => p.kind === 'clash');
    check("this branch's side is read", clashes[0].ours === 'HERO MAIN', clashes[0].ours);
    check('and the incoming side', clashes[0].theirs === 'HERO FEATURE', clashes[0].theirs);
    check('the second one too', clashes[1].ours === 'FOOTER MAIN', clashes[1].ours);
    check(
      'no marker text is kept as content',
      !parts.some((p) => JSON.stringify(p).includes('<<<<<<<') || JSON.stringify(p).includes('=======')),
      JSON.stringify(parts)
    );
  });

  test('putting it back: ours, theirs, mixed, both', () => {
    const parts = parseConflict(conflicted);
    const ours = renderResolved(parts, ['ours', 'ours']);
    check(
      "keeping this branch throughout gives this branch's file",
      ours === 'top unchanged\nHERO MAIN\nmiddle unchanged\nFOOTER MAIN\nbottom unchanged',
      JSON.stringify(ours)
    );
    const theirs = renderResolved(parts, ['theirs', 'theirs']);
    check(
      'keeping the incoming one gives theirs',
      theirs === 'top unchanged\nHERO FEATURE\nmiddle unchanged\nFOOTER FEATURE\nbottom unchanged',
      JSON.stringify(theirs)
    );
    const mixed = renderResolved(parts, ['theirs', 'ours']);
    check(
      'one from each branch is possible',
      mixed === 'top unchanged\nHERO FEATURE\nmiddle unchanged\nFOOTER MAIN\nbottom unchanged',
      JSON.stringify(mixed)
    );
    const both = renderResolved(parts, ['both', 'ours']);
    check(
      'keeping both puts them one after the other',
      both === 'top unchanged\nHERO MAIN\nHERO FEATURE\nmiddle unchanged\nFOOTER MAIN\nbottom unchanged',
      JSON.stringify(both)
    );
    for (const picks of [['ours', 'ours'], ['theirs', 'theirs'], ['theirs', 'ours'], ['both', 'both']]) {
      const out = renderResolved(parts, picks);
      check(
        `agreed text survives ${picks.join('/')}`,
        out.includes('top unchanged') && out.includes('middle unchanged') && out.includes('bottom unchanged'),
        out
      );
    }
  });

  test('answers that are missing or wrong keep this branch', () => {
    const parts = parseConflict(conflicted);
    const none = renderResolved(parts, []);
    check('no answer keeps your own work', none.includes('HERO MAIN') && !none.includes('HERO FEATURE'), none);
    check('an unknown answer does the same', renderResolved(parts, ['sideways', 'ours']).includes('HERO MAIN'));
    check('a missing picks argument does not throw', renderResolved(parts).includes('HERO MAIN'));
    check('and neither does a missing file', renderResolved(undefined, ['ours']) === '');
  });

  test('files that are not what we expect', () => {
    const plain = 'just a file\nwith two lines';
    const parts = parseConflict(plain);
    check('a file with no conflict has nothing to choose', clashCount(parts) === 0);
    check('and rebuilds byte for byte', renderResolved(parts, []) === plain, JSON.stringify(renderResolved(parts, [])));
    check('empty text is handled', renderResolved(parseConflict(''), []) === '');
    check('null text is handled', renderResolved(parseConflict(null), []) === '');

    const broken = 'before\n<<<<<<< HEAD\nsomething\nafter';
    const brokenParts = parseConflict(broken);
    check('an unclosed marker is not treated as a conflict', clashCount(brokenParts) === 0, JSON.stringify(brokenParts));
    check('and no line is lost', renderResolved(brokenParts, []) === broken, JSON.stringify(renderResolved(brokenParts, [])));

    const added = 'a\n<<<<<<< HEAD\n=======\nnew from them\n>>>>>>> feature\nb';
    const addedParts = parseConflict(added);
    check('a one-sided change is still a choice', clashCount(addedParts) === 1);
    check('taking theirs adds the block', renderResolved(addedParts, ['theirs']) === 'a\nnew from them\nb', JSON.stringify(renderResolved(addedParts, ['theirs'])));
    check('taking ours leaves nothing behind', renderResolved(addedParts, ['ours']) === 'a\n\nb', JSON.stringify(renderResolved(addedParts, ['ours'])));
    check('both is just the one that exists', renderResolved(addedParts, ['both']) === 'a\nnew from them\nb', JSON.stringify(renderResolved(addedParts, ['both'])));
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
    check('diff3 markers still give one disagreement', clashCount(parts) === 1, JSON.stringify(parts));
    const clash = parts.find((p) => p.kind === 'clash');
    check("with this branch's side", clash.ours === 'mine', JSON.stringify(clash.ours));
    check('and the incoming side', clash.theirs === 'theirs', JSON.stringify(clash.theirs));
    check('and the ancestor offered as neither', !JSON.stringify(clash).includes('the original'), JSON.stringify(clash));
    check('rebuilding drops the ancestor', renderResolved(parts, ['ours']) === 'a\nmine\nb', JSON.stringify(renderResolved(parts, ['ours'])));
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
    check('two adjacent edits are two decisions', clashCount(parts) === 2, JSON.stringify(parts));
    const clashes = parts.filter((p) => p.kind === 'clash');
    check('the heading is credited to the incoming branch', clashes[0].changedBy === 'theirs', JSON.stringify(clashes[0]));
    check('the paragraph to this one', clashes[1].changedBy === 'ours', JSON.stringify(clashes[1]));
    const picks = clashes.map((c) => (c.changedBy === 'theirs' ? 'theirs' : 'ours'));
    const out = renderResolved(parts, picks);
    check('the heading comes from the branch that changed it', out.includes('Heading 3'), out);
    check('the paragraph from the branch that changed it', out.includes('EDITED ON MAIN'), out);
    check('and nothing is duplicated', !out.includes('Heading 2') && !out.includes('Paragraph original'), out);
    check('the file has just the two lines', out.split('\n').filter((l) => l.trim()).length === 2, JSON.stringify(out));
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
    check('one line both changed is one decision', clashCount(parts) === 1, JSON.stringify(parts));
    check('and is marked as a real disagreement', parts.find((p) => p.kind === 'clash').changedBy === 'both');
  });

  test('the ancestor is never offered as a version', () => {
    const parts = parseConflict(
      ['<<<<<<< HEAD', 'mine', '||||||| base', 'ORIGINAL', '=======', 'theirs', '>>>>>>> f'].join('\n')
    );
    const out = JSON.stringify(parts);
    check('the ancestor is not one of the choices', !out.includes('ORIGINAL'), out);
    check('and never lands in the rebuilt file', !renderResolved(parts, ['both']).includes('ORIGINAL'));
  });

  test('the splitter on its own', () => {
    const base = ['a', 'b', 'c', 'd'];
    const runs = threeWay(base, ['A', 'b', 'c', 'd'], ['a', 'b', 'c', 'D']);
    const clashes = runs.filter((r) => !r.common);
    check('separate edits split apart', clashes.length === 2, JSON.stringify(runs));
    check('each credited to its own side', clashes[0].changedBy === 'ours' && clashes[1].changedBy === 'theirs', JSON.stringify(clashes));
    check('untouched lines are common', runs.some((r) => r.common && r.common.includes('b')), JSON.stringify(runs));

    const none = threeWay(base, base, base).filter((r) => !r.common);
    check('an unchanged region asks nothing', none.length === 0, JSON.stringify(none));

    const del = threeWay(base, ['a', 'd'], base).filter((r) => !r.common);
    check('a deletion is one decision', del.length === 1, JSON.stringify(del));
    check('credited to the side that deleted', del[0].changedBy === 'ours', JSON.stringify(del[0]));
    check('with the other side keeping the lines', del[0].theirs.join(',') === 'b,c', JSON.stringify(del[0]));
  });

  test('inline merge of two edits that never touch', () => {
    check(
      'a class on one side and new words on the other combine',
      mergeInline('<h2>Hi</h2>', '<h2 class="a">Hi</h2>', '<h2>Hello</h2>') === '<h2 class="a">Hello</h2>',
      JSON.stringify(mergeInline('<h2>Hi</h2>', '<h2 class="a">Hi</h2>', '<h2>Hello</h2>'))
    );
    check(
      'indentation is preserved exactly',
      mergeInline('  <p>a</p>', '  <p class="x">a</p>', '  <p>b</p>') === '  <p class="x">b</p>',
      JSON.stringify(mergeInline('  <p>a</p>', '  <p class="x">a</p>', '  <p>b</p>'))
    );
    check(
      'the same words rewritten twice is still a question',
      mergeInline('<h2>Title</h2>', '<h2>From main</h2>', '<h2>From branch</h2>') === null
    );
    check(
      'two attributes added at the same spot is still a question',
      mergeInline('<h2>Hi</h2>', '<h2 class="a">Hi</h2>', '<h2 id="b">Hi</h2>') === null
    );
    check('with no ancestor it will not guess', mergeInline(null, 'a', 'b') === null);
    check('and an unchanged line offers nothing', mergeInline('same', 'same', 'same') === null);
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
    check('a combinable clash carries the combined text', clash.merged != null, JSON.stringify(clash));
    check(
      'holding both edits',
      clash.merged === '  <h2 class="title">Heading 3</h2>',
      JSON.stringify(clash.merged)
    );
    check('and it is still marked as both having changed', clash.changedBy === 'both');
    check(
      'choosing it rebuilds the file with both',
      renderResolved(parts, ['merged']) === '  <h2 class="title">Heading 3</h2>',
      JSON.stringify(renderResolved(parts, ['merged']))
    );
    check('one side alone is still available', renderResolved(parts, ['ours']).includes('Heading 2'));
    check('and the other', renderResolved(parts, ['theirs']).includes('Heading 3'));

    const plain = parseConflict(
      ['<<<<<<< HEAD', 'aaa', '||||||| base', 'bbb', '=======', 'ccc', '>>>>>>> f'].join('\n')
    ).find((p) => p.kind === 'clash');
    check('an uncombinable clash has no combined version', plain.merged === undefined, JSON.stringify(plain));
    check(
      'and asking for one falls back to your side',
      renderResolved([plain], ['merged']) === 'aaa',
      JSON.stringify(renderResolved([plain], ['merged']))
    );
  });
});
