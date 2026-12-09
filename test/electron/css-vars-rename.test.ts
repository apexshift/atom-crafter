// @vitest-environment node
// Renaming a variable, and everything that reads it.
// Ported from test/css-vars-rename.js

import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { install: installTsLoader, restore: restoreTsLoader }: {
  install: () => void;
  restore: () => void;
} = require('../loadElectronTs.cjs');

type RenameResult = { ok: boolean; files?: number; occurrences?: number; error?: string };
type MutateResult = { ok: boolean; stale?: boolean; error?: string };
type CssRow = { name: string };
type CssBlock = { title?: string | null; titleStart?: number; titleEnd?: number; rows: CssRow[] };
type CssGroup = { blocks: CssBlock[] };
type CssFile = { groups: CssGroup[] };
type ReadVariablesResult = { files: CssFile[] };

function requireCssVars() {
  const _m = require('../../electron-main/style/cssVars.ts');
  if (typeof _m !== 'object') throw new Error('expected module');
  if (_m === null) throw new Error('expected module');
  return _m as {
    renameVariables: (dir: string, opts: { renames: { from: string; to: string }[] }) => RenameResult;
    setSectionTitle: (dir: string, opts: { file: string; start: number; end: number; expect: string; title: string }) => MutateResult;
    removeSection: (dir: string, opts: { file: string; start: number; end: number; expect: string }) => MutateResult;
    addSection: (dir: string, opts: { file: string; selector: string; title: string; before?: string | null; at?: number }) => MutateResult;
    moveHeading: (dir: string, opts: { file: string; selector: string; start: number; end: number; expect: string; before: string | null }) => MutateResult;
    readVariables: (dir: string) => ReadVariablesResult;
  };
}

installTsLoader();
const { renameVariables, setSectionTitle, removeSection, addSection, moveHeading, readVariables } = requireCssVars();
restoreTsLoader();
const FILES = {
  'src/styles/base.css': `:root {
  --max-width-small: 50rem;
  --max-width-main: calc(var(--site-viewport-max) * 1rem);
  --max-width-full: 100%;
  --max-width: 60rem;
  --radius-main: 1rem;
}
.theme-dark {
  --max-width-main: 70rem;
}
`,
  'src/styles/layout.css': `.container {
  max-width: var(--max-width-main);
  width: min(var(--max-width-main), 100%);
  padding: var(--max-width-small, 40rem);
}
.wide { max-width: var(--max-width-full); }
/* --max-width-main is the one the container uses */
`,
  'src/components/Card.astro': `<div class="card" style="--max-width-main: 30rem">card</div>
<style>
  .card { max-width: var(--max-width-main); border-radius: var(--radius-main); }
</style>
`,
  'tailwind.config.js': `export default { theme: { maxWidth: { main: 'var(--max-width-main)' } } }\n`,
  'src/lib/theme.ts': `export const wide = { maxWidth: 'var(--max-width-main)' }\n`,
  'app/legacy/old.css': `.legacy { max-width: var(--max-width-main); }\n`,
  'node_modules/some-dep/dep.css': `.dep { max-width: var(--max-width-main); }\n`,
  'dist/build.css': `.built { max-width: var(--max-width-main); }\n`,
};

const dirs: string[] = [];
const write = (dir: string, files: Record<string, string>) => {
  for (const [rel, text] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text);
  }
};
const project = (files: Record<string, string> = FILES) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-rename-'));
  dirs.push(dir);
  write(dir, files);
  return dir;
};
const read = (dir: string, rel: string) => fs.readFileSync(path.join(dir, rel), 'utf8');

afterAll(() => {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe('css-vars-rename — names, groups, headings', () => {
  describe('one variable', () => {
    let dir: string;
    let out: RenameResult;
    let base: string;
    let layout: string;
    let card: string;

    beforeAll(() => {
      dir = project();
      out = renameVariables(dir, { renames: [{ from: '--max-width-main', to: '--max-width-wide' }] });
      base = read(dir, 'src/styles/base.css');
      layout = read(dir, 'src/styles/layout.css');
      card = read(dir, 'src/components/Card.astro');
    });

    test('the rename reports success', () => {
      expect(out.ok === true, ['the rename reports success', JSON.stringify(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('and says how much it touched', () => {
      expect(out.files === 6 && out.occurrences === 10, ['and says how much it touched', JSON.stringify(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('the declaration is renamed', () => {
      expect(base.includes('--max-width-wide: calc('), ['the declaration is renamed', base].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('and so is the one in the other mode', () => {
      expect(/\.theme-dark \{\n  --max-width-wide: 70rem;/.test(base), ['and so is the one in the other mode', base].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('its siblings are left alone', () => {
      expect(base.includes('--max-width-small: 50rem') && base.includes('--max-width-full: 100%'), ['its siblings are left alone', base].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('every reference follows it', () => {
      expect(!layout.includes('--max-width-main'), ['every reference follows it', layout].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('including one inside a function', () => {
      expect(layout.includes('min(var(--max-width-wide), 100%)'), ['including one inside a function', layout].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('a reference with a fallback keeps the fallback', () => {
      expect(layout.includes('var(--max-width-small, 40rem)'), ['a reference with a fallback keeps the fallback', layout].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('a comment that names it is renamed too', () => {
      expect(layout.includes('/* --max-width-wide is the one'), ['a comment that names it is renamed too', layout].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test("a component's own <style> follows too", () => {
      expect(card.includes('var(--max-width-wide)'), ["a component's own <style> follows too", card].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('and so does a style attribute in its markup', () => {
      expect(card.includes('style="--max-width-wide: 30rem"'), ['and so does a style attribute in its markup', card].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('everywhere else it is written', () => {
    let dir: string;

    beforeAll(() => {
      dir = project();
      renameVariables(dir, { renames: [{ from: '--max-width-main', to: '--max-width-wide' }] });
    });

    test('a config at the project root follows', () => {
      expect(read(dir, 'tailwind.config.js').includes('var(--max-width-wide)'), ['a config at the project root follows', read(dir, 'tailwind.config.js')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('so does a TypeScript module', () => {
      expect(read(dir, 'src/lib/theme.ts').includes('var(--max-width-wide)'), ['so does a TypeScript module', read(dir, 'src/lib/theme.ts')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('and a stylesheet in a folder of its own', () => {
      expect(read(dir, 'app/legacy/old.css').includes('var(--max-width-wide)'), ['and a stylesheet in a folder of its own', read(dir, 'app/legacy/old.css')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('a dependency is left alone', () => {
      expect(read(dir, 'node_modules/some-dep/dep.css').includes('var(--max-width-main)'), 'a dependency is left alone').toBe(true);
    });

    test('and so is build output', () => {
      expect(read(dir, 'dist/build.css').includes('var(--max-width-main)'), 'and so is build output').toBe(true);
    });
  });

  describe('the name, and things that merely contain it', () => {
    test('a shorter name does not eat the longer ones', () => {
      const dir = project();
      const out = renameVariables(dir, { renames: [{ from: '--max-width', to: '--measure' }] });
      const base = read(dir, 'src/styles/base.css');
      expect(out.ok && base.includes('--measure: 60rem'), ['a shorter name does not eat the longer ones', base].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(base.includes('--max-width-small') && base.includes('--max-width-main'), ['which keep their own names', base].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(read(dir, 'src/styles/layout.css').includes('var(--max-width-main)'), 'and their references').toBe(true);
    });
  });

  describe('a whole group', () => {
    test('the group renames as one', () => {
      const dir = project();
      const out = renameVariables(dir, {
        renames: [
          { from: '--max-width-small', to: '--container-small' },
          { from: '--max-width-main', to: '--container-main' },
          { from: '--max-width-full', to: '--container-full' },
        ],
      });
      const base = read(dir, 'src/styles/base.css');
      const layout = read(dir, 'src/styles/layout.css');
      expect(out.ok === true, ['the group renames as one', JSON.stringify(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/--container-small:/.test(base) && /--container-main:/.test(base) && /--container-full:/.test(base), ['each member takes the new prefix', base].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(base.includes('--max-width: 60rem'), ['the name that only looked like a member stays', base].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(layout.includes('var(--container-main)') && layout.includes('var(--container-full)'), ['and the references moved with them', layout].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('a swap', () => {
    test('a swap is allowed', () => {
      const dir = project();
      const out = renameVariables(dir, {
        renames: [
          { from: '--max-width-small', to: '--max-width-full' },
          { from: '--max-width-full', to: '--max-width-small' },
        ],
      });
      const base = read(dir, 'src/styles/base.css');
      expect(out.ok === true, ['a swap is allowed', JSON.stringify(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(base.includes('--max-width-full: 50rem') && base.includes('--max-width-small: 100%'), ['and both names survive it', base].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('what is refused', () => {
    test('a name already in use is refused', () => {
      const dir = project();
      const taken = renameVariables(dir, { renames: [{ from: '--max-width-small', to: '--radius-main' }] });
      expect(taken.ok === false && /already exists/.test(taken.error || ''), ['a name already in use is refused', JSON.stringify(taken)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(read(dir, 'src/styles/base.css').includes('--max-width-small: 50rem'), 'and nothing is written').toBe(true);

      const empty = renameVariables(dir, { renames: [{ from: '--max-width-small', to: '--' }] });
      expect(empty.ok === false, ['a name that is not a name is refused', JSON.stringify(empty)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const spaced = renameVariables(dir, { renames: [{ from: '--max-width-small', to: '--two words' }] });
      expect(spaced.ok === false, ['and so is one with a space in it', JSON.stringify(spaced)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/cannot be a variable name/.test(spaced.error || ''), ['the error says what was wrong with it', spaced.error].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const clash = renameVariables(dir, {
        renames: [
          { from: '--max-width-small', to: '--size' },
          { from: '--max-width-main', to: '--size' },
        ],
      });
      expect(clash.ok === false && /both be called/.test(clash.error || ''), ['two renames onto one name are refused', JSON.stringify(clash)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(read(dir, 'src/styles/base.css').includes('--max-width-main: calc('), 'and that batch writes nothing either').toBe(true);
    });
  });

  describe('a heading that is a comment', () => {
    const TOKENS = `:root {
  /* Swatches */
  --light-100: #ffffff;
  --dark-900: #1f1d1e;

  /* Radius */
  --radius-small: 0.5rem;
  --radius-main: 1rem;
}
`;

    test('renaming it rewrites the comment', () => {
      const dir = project({ 'src/styles/tokens.css': TOKENS });
      const blockFor = (title: string) =>
        readVariables(dir).files[0].groups[0].blocks.find((b: CssBlock) => b.title === title);

      const swatches = blockFor('Swatches');
      if (!swatches) throw new Error('swatches block not found');
      if (swatches.titleStart === undefined || swatches.titleEnd === undefined) throw new Error('swatches titleStart/titleEnd missing');
      expect(typeof swatches.titleStart === 'number', ['the heading knows where it is written', JSON.stringify(swatches.titleStart)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const out = setSectionTitle(dir, {
        file: 'src/styles/tokens.css',
        start: swatches.titleStart,
        end: swatches.titleEnd,
        expect: 'Swatches',
        title: 'Palette',
      });
      const css = read(dir, 'src/styles/tokens.css');
      expect(out.ok && css.includes('/* Palette */'), ['renaming it rewrites the comment', css].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(css.includes('/* Palette */\n  --light-100'), ['and leaves the comment a comment', css].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(css.includes('--light-100: #ffffff'), ['the variables under it are untouched', css].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(css.includes('/* Radius */'), ['and the other heading is left alone', css].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!!blockFor('Palette'), ['the panel reads the new heading back', readVariables(dir).files[0].groups[0].blocks.map((b: CssBlock) => b.title).join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const radius = blockFor('Radius');
      if (!radius) throw new Error('radius block not found');
      if (radius.titleStart === undefined || radius.titleEnd === undefined) throw new Error('radius titleStart/titleEnd missing');
      const broken = setSectionTitle(dir, {
        file: 'src/styles/tokens.css',
        start: radius.titleStart,
        end: radius.titleEnd,
        expect: 'Radius',
        title: 'Radius */ .evil {',
      });
      expect(broken.ok === false, ['a heading that would close the comment is refused', JSON.stringify(broken)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(setSectionTitle(dir, { file: 'src/styles/tokens.css', start: radius.titleStart, end: radius.titleEnd, expect: 'Radius', title: '   ' }).ok === false, 'an empty heading is refused too').toBe(true);
      expect(read(dir, 'src/styles/tokens.css').includes('/* Radius */'), 'and the file still says Radius').toBe(true);

      const stale = setSectionTitle(dir, {
        file: 'src/styles/tokens.css',
        start: radius.titleStart,
        end: radius.titleEnd,
        expect: 'Something else',
        title: 'Corners',
      });
      expect(stale.ok === false && stale.stale === true, ['a heading that moved under us is refused', JSON.stringify(stale)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('a heading is a line between runs', () => {
    const SHEET = `:root {
  /* Swatches */
  --light-100: #ffffff;
  --dark-900: #1f1d1e;

  /* Radius */
  --radius-small: 0.5rem;
  --radius-main: 1rem;
  --radius-round: 100vw;
}
`;
    const titles = (dir: string) => readVariables(dir).files[0].groups[0].blocks.map((b: CssBlock) => b.title);
    const blockFor = (dir: string, title: string) => readVariables(dir).files[0].groups[0].blocks.find((b: CssBlock) => b.title === title);

    test('deleting a heading takes the comment', () => {
      const dir = project({ 'src/styles/tokens.css': SHEET });
      const radius = blockFor(dir, 'Radius');
      if (!radius) throw new Error('radius block not found');
      if (radius.titleStart === undefined || radius.titleEnd === undefined) throw new Error('radius titleStart/titleEnd missing');
      const out = removeSection(dir, { file: 'src/styles/tokens.css', start: radius.titleStart, end: radius.titleEnd, expect: 'Radius' });
      const css = read(dir, 'src/styles/tokens.css');
      expect(out.ok && !css.includes('/* Radius */'), ['deleting a heading takes the comment', css].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!/^[ \t]+$/m.test(css), ['and the line it was on', JSON.stringify(css)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(css.includes('--radius-small: 0.5rem') && css.includes('--radius-round: 100vw'), ['its variables stay where they were', css].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(titles(dir).join('|') === 'Swatches', ['and join the group above', titles(dir).join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(css.includes('/* Swatches */'), ['the other heading is untouched', css].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('the first heading can go too', () => {
      const dir = project({ 'src/styles/tokens.css': SHEET });
      const swatches = blockFor(dir, 'Swatches');
      if (!swatches) throw new Error('swatches block not found');
      if (swatches.titleStart === undefined || swatches.titleEnd === undefined) throw new Error('swatches titleStart/titleEnd missing');
      removeSection(dir, { file: 'src/styles/tokens.css', start: swatches.titleStart, end: swatches.titleEnd, expect: 'Swatches' });
      const after = titles(dir);
      expect(after[0] == null && after[1] === 'Radius', ['the first heading can go too', JSON.stringify(after)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(read(dir, 'src/styles/tokens.css').includes('--light-100: #ffffff'), ['and nothing else moves', read(dir, 'src/styles/tokens.css')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('duplicating writes a second heading', () => {
      const dir = project({ 'src/styles/tokens.css': SHEET });
      const out = addSection(dir, { file: 'src/styles/tokens.css', selector: ':root', title: 'Radius copy', before: '--radius-round' });
      const css = read(dir, 'src/styles/tokens.css');
      expect(out.ok && css.includes('/* Radius copy */'), ['duplicating writes a second heading', css].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/\/\* Radius copy \*\/\n\s*--radius-round/.test(css), ['above the variable it was given', css].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/\n  \/\* Radius copy \*\//.test(css), ['indented like the line under it', JSON.stringify(css.slice(css.indexOf('Radius copy') - 8, css.indexOf('Radius copy') + 4))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(titles(dir).join('|') === 'Swatches|Radius|Radius copy', ['and the sheet reads it as a group of its own', titles(dir).join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const radiusCopy = blockFor(dir, 'Radius copy');
      if (!radiusCopy) throw new Error('radius copy block not found');
      expect(radiusCopy.rows.map((r: CssRow) => r.name).join() === '--radius-round', ['with the variable under it', JSON.stringify(radiusCopy.rows.map((r: CssRow) => r.name))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const radiusBlock = blockFor(dir, 'Radius');
      if (!radiusBlock) throw new Error('radius block not found');
      expect(radiusBlock.rows.map((r: CssRow) => r.name).join() === '--radius-small,--radius-main', ['and the rest left in the first', JSON.stringify(radiusBlock.rows.map((r: CssRow) => r.name))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('an empty heading can be written above another', () => {
      const dir = project({ 'src/styles/tokens.css': SHEET });
      const radius = blockFor(dir, 'Radius');
      if (!radius) throw new Error('radius block not found');
      if (radius.titleStart === undefined) throw new Error('radius titleStart missing');
      const out = addSection(dir, { file: 'src/styles/tokens.css', selector: ':root', title: 'Radius copy', at: radius.titleStart });
      const css = read(dir, 'src/styles/tokens.css');
      expect(out.ok === true, ['an empty heading can be written above another', JSON.stringify(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/\/\* Radius copy \*\/\n\s*\/\* Radius \*\//.test(css), ['and lands on the line above it', css].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/\n  \/\* Radius copy \*\//.test(css), ['indented to match', JSON.stringify(css)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const after = readVariables(dir).files[0].groups[0].blocks;
      expect(after.map((b: CssBlock) => b.title).join('|') === 'Swatches|Radius copy|Radius', ['the sheet shows it in order', after.map((b: CssBlock) => b.title).join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const made = after.find((b: CssBlock) => b.title === 'Radius copy');
      expect(made?.rows.length === 0, ['with nothing in it', made ? JSON.stringify(made.rows.length) : 'no such group'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(after.find((b: CssBlock) => b.title === 'Radius')?.rows.length === 3, ['and the group it came from keeps all of its own', JSON.stringify(after.find((b: CssBlock) => b.title === 'Radius')?.rows.map((r: CssRow) => r.name))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('a heading can be moved on its own', () => {
      const dir = project({ 'src/styles/tokens.css': SHEET });
      const radius = blockFor(dir, 'Radius');
      if (!radius) throw new Error('radius block not found');
      if (radius.titleStart === undefined || radius.titleEnd === undefined) throw new Error('radius titleStart/titleEnd missing');
      const out = moveHeading(dir, {
        file: 'src/styles/tokens.css',
        selector: ':root',
        start: radius.titleStart,
        end: radius.titleEnd,
        expect: 'Radius',
        before: '--dark-900',
      });
      const css = read(dir, 'src/styles/tokens.css');
      expect(out.ok === true, ['a heading can be moved on its own', JSON.stringify(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/\/\* Radius \*\/\n\s*--dark-900/.test(css), ['to sit above the variable it was dropped on', css].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/--light-100:[^\n]*\n\s*--dark-900/.test(css.replace(/\/\* Radius \*\/\n\s*/, '')), ['and every variable stays where it was', css].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const radiusAfterMove = blockFor(dir, 'Radius');
      if (!radiusAfterMove) throw new Error('radius block not found after move');
      expect(radiusAfterMove.rows.map((r: CssRow) => r.name).join() === '--dark-900,--radius-small,--radius-main,--radius-round', ['so the ones below it are now its own', JSON.stringify(radiusAfterMove.rows.map((r: CssRow) => r.name))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const swatchesAfterMove = blockFor(dir, 'Swatches');
      if (!swatchesAfterMove) throw new Error('swatches block not found after move');
      expect(swatchesAfterMove.rows.map((r: CssRow) => r.name).join() === '--light-100', ['and the group above it keeps the rest', JSON.stringify(swatchesAfterMove.rows.map((r: CssRow) => r.name))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect((css.match(/\/\* Radius \*\//g) || []).length === 1, ['the comment itself is unchanged', css].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('a heading can be moved to the end', () => {
      const dir = project({ 'src/styles/tokens.css': SHEET });
      const swatches = blockFor(dir, 'Swatches');
      if (!swatches) throw new Error('swatches block not found');
      if (swatches.titleStart === undefined || swatches.titleEnd === undefined) throw new Error('swatches titleStart/titleEnd missing');
      const out = moveHeading(dir, { file: 'src/styles/tokens.css', selector: ':root', start: swatches.titleStart, end: swatches.titleEnd, expect: 'Swatches', before: null });
      const css = read(dir, 'src/styles/tokens.css');
      expect(out.ok === true, ['a heading can be moved to the end', JSON.stringify(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/--radius-round: 100vw;\n\s*\/\* Swatches \*\//.test(css), ['landing after the last variable', css].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const swatchesAtEnd = blockFor(dir, 'Swatches');
      if (!swatchesAtEnd) throw new Error('swatches block not found at end');
      expect(swatchesAtEnd.rows.length === 0, ['where it heads nothing', JSON.stringify(swatchesAtEnd.rows.length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(readVariables(dir).files[0].groups[0].blocks[0].title == null, ['and what it used to head is now the untitled run', JSON.stringify(readVariables(dir).files[0].groups[0].blocks.map((b: CssBlock) => b.title))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const stale = moveHeading(dir, { file: 'src/styles/tokens.css', selector: ':root', start: swatches.titleStart, end: swatches.titleEnd, expect: 'Swatches', before: '--radius-main' });
      expect(stale.ok === false && stale.stale === true, ['a heading that moved under us is refused', JSON.stringify(stale)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('a heading that would close its own comment is refused', () => {
      const dir = project({ 'src/styles/tokens.css': SHEET });
      expect(addSection(dir, { file: 'src/styles/tokens.css', selector: ':root', title: 'a */ b', before: '--radius-main' }).ok === false, 'a heading that would close its own comment is refused').toBe(true);
      expect(addSection(dir, { file: 'src/styles/tokens.css', selector: ':root', title: '  ', before: '--radius-main' }).ok === false, 'an empty one is refused').toBe(true);
      expect(addSection(dir, { file: 'src/styles/tokens.css', selector: '.gone', title: 'x', before: null }).ok === false, 'and a rule that is not there is refused').toBe(true);
      const radius = blockFor(dir, 'Radius');
      if (!radius) throw new Error('radius block not found');
      if (radius.titleStart === undefined || radius.titleEnd === undefined) throw new Error('radius titleStart/titleEnd missing');
      const stale = removeSection(dir, { file: 'src/styles/tokens.css', start: radius.titleStart, end: radius.titleEnd, expect: 'Something else' });
      expect(stale.ok === false && stale.stale === true, ['deleting a heading that moved under us is refused', JSON.stringify(stale)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(read(dir, 'src/styles/tokens.css') === SHEET, ['and the file is whole', read(dir, 'src/styles/tokens.css')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('nothing to do', () => {
    test('renaming a name to itself does nothing', () => {
      const dir = project();
      const same = renameVariables(dir, { renames: [{ from: '--max-width-main', to: '--max-width-main' }] });
      expect(same.ok === true && same.files === 0, ['renaming a name to itself does nothing', JSON.stringify(same)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const none = renameVariables(dir, { renames: [] });
      expect(none.ok === true, ['and an empty batch is not an error', JSON.stringify(none)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const missing = renameVariables(dir, { renames: [{ from: '--not-here', to: '--nor-here' }] });
      expect(missing.ok === true && missing.occurrences === 0, ['a name nothing declares touches nothing', JSON.stringify(missing)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });
});
