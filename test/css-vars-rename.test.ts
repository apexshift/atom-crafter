// @vitest-environment node
// Renaming a variable, and everything that reads it.
// Ported from test/css-vars-rename.js

import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { renameVariables, setSectionTitle, removeSection, addSection, moveHeading, readVariables } = require('../electron/cssVars.js') as {
  renameVariables: (dir: string, opts: any) => any;
  setSectionTitle: (dir: string, opts: any) => any;
  removeSection: (dir: string, opts: any) => any;
  addSection: (dir: string, opts: any) => any;
  moveHeading: (dir: string, opts: any) => any;
  readVariables: (dir: string) => any;
};

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? ` — ${detail}` : ''}`).toBe(true);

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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-rename-'));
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
    let out: any;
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
      check('the rename reports success', out.ok === true, JSON.stringify(out));
    });

    test('and says how much it touched', () => {
      check('and says how much it touched', out.files === 6 && out.occurrences === 10, JSON.stringify(out));
    });

    test('the declaration is renamed', () => {
      check('the declaration is renamed', base.includes('--max-width-wide: calc('), base);
    });

    test('and so is the one in the other mode', () => {
      check('and so is the one in the other mode', /\.theme-dark \{\n  --max-width-wide: 70rem;/.test(base), base);
    });

    test('its siblings are left alone', () => {
      check('its siblings are left alone', base.includes('--max-width-small: 50rem') && base.includes('--max-width-full: 100%'), base);
    });

    test('every reference follows it', () => {
      check('every reference follows it', !layout.includes('--max-width-main'), layout);
    });

    test('including one inside a function', () => {
      check('including one inside a function', layout.includes('min(var(--max-width-wide), 100%)'), layout);
    });

    test('a reference with a fallback keeps the fallback', () => {
      check('a reference with a fallback keeps the fallback', layout.includes('var(--max-width-small, 40rem)'), layout);
    });

    test('a comment that names it is renamed too', () => {
      check('a comment that names it is renamed too', layout.includes('/* --max-width-wide is the one'), layout);
    });

    test("a component's own <style> follows too", () => {
      check("a component's own <style> follows too", card.includes('var(--max-width-wide)'), card);
    });

    test('and so does a style attribute in its markup', () => {
      check('and so does a style attribute in its markup', card.includes('style="--max-width-wide: 30rem"'), card);
    });
  });

  describe('everywhere else it is written', () => {
    let dir: string;

    beforeAll(() => {
      dir = project();
      renameVariables(dir, { renames: [{ from: '--max-width-main', to: '--max-width-wide' }] });
    });

    test('a config at the project root follows', () => {
      check('a config at the project root follows', read(dir, 'tailwind.config.js').includes('var(--max-width-wide)'), read(dir, 'tailwind.config.js'));
    });

    test('so does a TypeScript module', () => {
      check('so does a TypeScript module', read(dir, 'src/lib/theme.ts').includes('var(--max-width-wide)'), read(dir, 'src/lib/theme.ts'));
    });

    test('and a stylesheet in a folder of its own', () => {
      check('and a stylesheet in a folder of its own', read(dir, 'app/legacy/old.css').includes('var(--max-width-wide)'), read(dir, 'app/legacy/old.css'));
    });

    test('a dependency is left alone', () => {
      check('a dependency is left alone', read(dir, 'node_modules/some-dep/dep.css').includes('var(--max-width-main)'));
    });

    test('and so is build output', () => {
      check('and so is build output', read(dir, 'dist/build.css').includes('var(--max-width-main)'));
    });
  });

  describe('the name, and things that merely contain it', () => {
    test('a shorter name does not eat the longer ones', () => {
      const dir = project();
      const out = renameVariables(dir, { renames: [{ from: '--max-width', to: '--measure' }] });
      const base = read(dir, 'src/styles/base.css');
      check('a shorter name does not eat the longer ones', out.ok && base.includes('--measure: 60rem'), base);
      check('which keep their own names', base.includes('--max-width-small') && base.includes('--max-width-main'), base);
      check('and their references', read(dir, 'src/styles/layout.css').includes('var(--max-width-main)'));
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
      check('the group renames as one', out.ok === true, JSON.stringify(out));
      check('each member takes the new prefix', /--container-small:/.test(base) && /--container-main:/.test(base) && /--container-full:/.test(base), base);
      check('the name that only looked like a member stays', base.includes('--max-width: 60rem'), base);
      check('and the references moved with them', layout.includes('var(--container-main)') && layout.includes('var(--container-full)'), layout);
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
      check('a swap is allowed', out.ok === true, JSON.stringify(out));
      check('and both names survive it', base.includes('--max-width-full: 50rem') && base.includes('--max-width-small: 100%'), base);
    });
  });

  describe('what is refused', () => {
    test('a name already in use is refused', () => {
      const dir = project();
      const taken = renameVariables(dir, { renames: [{ from: '--max-width-small', to: '--radius-main' }] });
      check('a name already in use is refused', taken.ok === false && /already exists/.test(taken.error), JSON.stringify(taken));
      check('and nothing is written', read(dir, 'src/styles/base.css').includes('--max-width-small: 50rem'));

      const empty = renameVariables(dir, { renames: [{ from: '--max-width-small', to: '--' }] });
      check('a name that is not a name is refused', empty.ok === false, JSON.stringify(empty));
      const spaced = renameVariables(dir, { renames: [{ from: '--max-width-small', to: '--two words' }] });
      check('and so is one with a space in it', spaced.ok === false, JSON.stringify(spaced));
      check('the error says what was wrong with it', /cannot be a variable name/.test(spaced.error || ''), spaced.error);

      const clash = renameVariables(dir, {
        renames: [
          { from: '--max-width-small', to: '--size' },
          { from: '--max-width-main', to: '--size' },
        ],
      });
      check('two renames onto one name are refused', clash.ok === false && /both be called/.test(clash.error), JSON.stringify(clash));
      check('and that batch writes nothing either', read(dir, 'src/styles/base.css').includes('--max-width-main: calc('));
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
        readVariables(dir).files[0].groups[0].blocks.find((b: any) => b.title === title);

      const swatches = blockFor('Swatches');
      check('the heading knows where it is written', typeof swatches.titleStart === 'number', JSON.stringify(swatches.titleStart));

      const out = setSectionTitle(dir, {
        file: 'src/styles/tokens.css',
        start: swatches.titleStart,
        end: swatches.titleEnd,
        expect: 'Swatches',
        title: 'Palette',
      });
      const css = read(dir, 'src/styles/tokens.css');
      check('renaming it rewrites the comment', out.ok && css.includes('/* Palette */'), css);
      check('and leaves the comment a comment', css.includes('/* Palette */\n  --light-100'), css);
      check('the variables under it are untouched', css.includes('--light-100: #ffffff'), css);
      check('and the other heading is left alone', css.includes('/* Radius */'), css);
      check('the panel reads the new heading back', !!blockFor('Palette'), readVariables(dir).files[0].groups[0].blocks.map((b: any) => b.title).join('|'));

      const radius = blockFor('Radius');
      const broken = setSectionTitle(dir, {
        file: 'src/styles/tokens.css',
        start: radius.titleStart,
        end: radius.titleEnd,
        expect: 'Radius',
        title: 'Radius */ .evil {',
      });
      check('a heading that would close the comment is refused', broken.ok === false, JSON.stringify(broken));
      check('an empty heading is refused too', setSectionTitle(dir, { file: 'src/styles/tokens.css', start: radius.titleStart, end: radius.titleEnd, expect: 'Radius', title: '   ' }).ok === false);
      check('and the file still says Radius', read(dir, 'src/styles/tokens.css').includes('/* Radius */'));

      const stale = setSectionTitle(dir, {
        file: 'src/styles/tokens.css',
        start: radius.titleStart,
        end: radius.titleEnd,
        expect: 'Something else',
        title: 'Corners',
      });
      check('a heading that moved under us is refused', stale.ok === false && stale.stale === true, JSON.stringify(stale));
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
    const titles = (dir: string) => readVariables(dir).files[0].groups[0].blocks.map((b: any) => b.title);
    const blockFor = (dir: string, title: string) => readVariables(dir).files[0].groups[0].blocks.find((b: any) => b.title === title);

    test('deleting a heading takes the comment', () => {
      const dir = project({ 'src/styles/tokens.css': SHEET });
      const radius = blockFor(dir, 'Radius');
      const out = removeSection(dir, { file: 'src/styles/tokens.css', start: radius.titleStart, end: radius.titleEnd, expect: 'Radius' });
      const css = read(dir, 'src/styles/tokens.css');
      check('deleting a heading takes the comment', out.ok && !css.includes('/* Radius */'), css);
      check('and the line it was on', !/^[ \t]+$/m.test(css), JSON.stringify(css));
      check('its variables stay where they were', css.includes('--radius-small: 0.5rem') && css.includes('--radius-round: 100vw'), css);
      check('and join the group above', titles(dir).join('|') === 'Swatches', titles(dir).join('|'));
      check('the other heading is untouched', css.includes('/* Swatches */'), css);
    });

    test('the first heading can go too', () => {
      const dir = project({ 'src/styles/tokens.css': SHEET });
      const swatches = blockFor(dir, 'Swatches');
      removeSection(dir, { file: 'src/styles/tokens.css', start: swatches.titleStart, end: swatches.titleEnd, expect: 'Swatches' });
      const after = titles(dir);
      check('the first heading can go too', after[0] == null && after[1] === 'Radius', JSON.stringify(after));
      check('and nothing else moves', read(dir, 'src/styles/tokens.css').includes('--light-100: #ffffff'), read(dir, 'src/styles/tokens.css'));
    });

    test('duplicating writes a second heading', () => {
      const dir = project({ 'src/styles/tokens.css': SHEET });
      const out = addSection(dir, { file: 'src/styles/tokens.css', selector: ':root', title: 'Radius copy', before: '--radius-round' });
      const css = read(dir, 'src/styles/tokens.css');
      check('duplicating writes a second heading', out.ok && css.includes('/* Radius copy */'), css);
      check('above the variable it was given', /\/\* Radius copy \*\/\n\s*--radius-round/.test(css), css);
      check('indented like the line under it', /\n  \/\* Radius copy \*\//.test(css), JSON.stringify(css.slice(css.indexOf('Radius copy') - 8, css.indexOf('Radius copy') + 4)));
      check('and the sheet reads it as a group of its own', titles(dir).join('|') === 'Swatches|Radius|Radius copy', titles(dir).join('|'));
      check('with the variable under it', blockFor(dir, 'Radius copy').rows.map((r: any) => r.name).join() === '--radius-round', JSON.stringify(blockFor(dir, 'Radius copy').rows.map((r: any) => r.name)));
      check('and the rest left in the first', blockFor(dir, 'Radius').rows.map((r: any) => r.name).join() === '--radius-small,--radius-main', JSON.stringify(blockFor(dir, 'Radius').rows.map((r: any) => r.name)));
    });

    test('an empty heading can be written above another', () => {
      const dir = project({ 'src/styles/tokens.css': SHEET });
      const radius = blockFor(dir, 'Radius');
      const out = addSection(dir, { file: 'src/styles/tokens.css', selector: ':root', title: 'Radius copy', at: radius.titleStart });
      const css = read(dir, 'src/styles/tokens.css');
      check('an empty heading can be written above another', out.ok === true, JSON.stringify(out));
      check('and lands on the line above it', /\/\* Radius copy \*\/\n\s*\/\* Radius \*\//.test(css), css);
      check('indented to match', /\n  \/\* Radius copy \*\//.test(css), JSON.stringify(css));

      const after = readVariables(dir).files[0].groups[0].blocks;
      check('the sheet shows it in order', after.map((b: any) => b.title).join('|') === 'Swatches|Radius copy|Radius', after.map((b: any) => b.title).join('|'));
      const made = after.find((b: any) => b.title === 'Radius copy');
      check('with nothing in it', made?.rows.length === 0, made ? JSON.stringify(made.rows.length) : 'no such group');
      check('and the group it came from keeps all of its own', after.find((b: any) => b.title === 'Radius')?.rows.length === 3, JSON.stringify(after.find((b: any) => b.title === 'Radius')?.rows.map((r: any) => r.name)));
    });

    test('a heading can be moved on its own', () => {
      const dir = project({ 'src/styles/tokens.css': SHEET });
      const radius = blockFor(dir, 'Radius');
      const out = moveHeading(dir, {
        file: 'src/styles/tokens.css',
        selector: ':root',
        start: radius.titleStart,
        end: radius.titleEnd,
        expect: 'Radius',
        before: '--dark-900',
      });
      const css = read(dir, 'src/styles/tokens.css');
      check('a heading can be moved on its own', out.ok === true, JSON.stringify(out));
      check('to sit above the variable it was dropped on', /\/\* Radius \*\/\n\s*--dark-900/.test(css), css);
      check('and every variable stays where it was', /--light-100:[^\n]*\n\s*--dark-900/.test(css.replace(/\/\* Radius \*\/\n\s*/, '')), css);
      check('so the ones below it are now its own', blockFor(dir, 'Radius').rows.map((r: any) => r.name).join() === '--dark-900,--radius-small,--radius-main,--radius-round', JSON.stringify(blockFor(dir, 'Radius').rows.map((r: any) => r.name)));
      check('and the group above it keeps the rest', blockFor(dir, 'Swatches').rows.map((r: any) => r.name).join() === '--light-100', JSON.stringify(blockFor(dir, 'Swatches').rows.map((r: any) => r.name)));
      check('the comment itself is unchanged', (css.match(/\/\* Radius \*\//g) || []).length === 1, css);
    });

    test('a heading can be moved to the end', () => {
      const dir = project({ 'src/styles/tokens.css': SHEET });
      const swatches = blockFor(dir, 'Swatches');
      const out = moveHeading(dir, { file: 'src/styles/tokens.css', selector: ':root', start: swatches.titleStart, end: swatches.titleEnd, expect: 'Swatches', before: null });
      const css = read(dir, 'src/styles/tokens.css');
      check('a heading can be moved to the end', out.ok === true, JSON.stringify(out));
      check('landing after the last variable', /--radius-round: 100vw;\n\s*\/\* Swatches \*\//.test(css), css);
      check('where it heads nothing', blockFor(dir, 'Swatches').rows.length === 0, JSON.stringify(blockFor(dir, 'Swatches').rows.length));
      check('and what it used to head is now the untitled run', readVariables(dir).files[0].groups[0].blocks[0].title == null, JSON.stringify(readVariables(dir).files[0].groups[0].blocks.map((b: any) => b.title)));

      const stale = moveHeading(dir, { file: 'src/styles/tokens.css', selector: ':root', start: swatches.titleStart, end: swatches.titleEnd, expect: 'Swatches', before: '--radius-main' });
      check('a heading that moved under us is refused', stale.ok === false && stale.stale === true, JSON.stringify(stale));
    });

    test('a heading that would close its own comment is refused', () => {
      const dir = project({ 'src/styles/tokens.css': SHEET });
      check('a heading that would close its own comment is refused', addSection(dir, { file: 'src/styles/tokens.css', selector: ':root', title: 'a */ b', before: '--radius-main' }).ok === false);
      check('an empty one is refused', addSection(dir, { file: 'src/styles/tokens.css', selector: ':root', title: '  ', before: '--radius-main' }).ok === false);
      check('and a rule that is not there is refused', addSection(dir, { file: 'src/styles/tokens.css', selector: '.gone', title: 'x', before: null }).ok === false);
      const radius = blockFor(dir, 'Radius');
      const stale = removeSection(dir, { file: 'src/styles/tokens.css', start: radius.titleStart, end: radius.titleEnd, expect: 'Something else' });
      check('deleting a heading that moved under us is refused', stale.ok === false && stale.stale === true, JSON.stringify(stale));
      check('and the file is whole', read(dir, 'src/styles/tokens.css') === SHEET, read(dir, 'src/styles/tokens.css'));
    });
  });

  describe('nothing to do', () => {
    test('renaming a name to itself does nothing', () => {
      const dir = project();
      const same = renameVariables(dir, { renames: [{ from: '--max-width-main', to: '--max-width-main' }] });
      check('renaming a name to itself does nothing', same.ok === true && same.files === 0, JSON.stringify(same));
      const none = renameVariables(dir, { renames: [] });
      check('and an empty batch is not an error', none.ok === true, JSON.stringify(none));
      const missing = renameVariables(dir, { renames: [{ from: '--not-here', to: '--nor-here' }] });
      check('a name nothing declares touches nothing', missing.ok === true && missing.occurrences === 0, JSON.stringify(missing));
    });
  });
});
