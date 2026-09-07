// @vitest-environment node
// Reading CSS variables out of a stylesheet nobody wrote for an editor.
// Ported from test/css-vars.js

import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { readVariables, setVariable, readDeclarations } = require('../electron/cssVars.js') as {
  readVariables: (root: string) => any;
  setVariable: (root: string, opts: any) => any;
  readDeclarations: (css: string) => any[];
};

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? ` — ${detail}` : ''}`).toBe(true);

const DEFAULT = path.join(os.homedir(), 'Documents', 'Projects', 'lumos-framework');
const source = path.resolve(process.env.STACKI_CSS_FIXTURE || DEFAULT);
const hasFixture = fs.existsSync(path.join(source, 'src', 'styles'));

const rowLabels = (block: any) => block.rows.map((r: any) => r.label);
const columnLabels = (block: any, group: any) =>
  (block.kind === 'matrix' ? block.columns : group.columns).map((c: any) => c.label);
const findBlock = (group: any, title: string) => group.blocks.find((b: any) => b.title === title);

const cssFiles = (root: string) => {
  const out: string[] = [];
  const walk = (dir: string) => {
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name.endsWith('.css')) out.push(full);
    }
  };
  walk(path.join(root, 'src'));
  return out;
};

describe('css-vars — a stylesheet written by hand', () => {
  let dir: string;
  let file: string;
  let files: any[];
  let groups: any[];
  let root: any;

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-css-'));
    fs.mkdirSync(path.join(dir, 'src', 'styles'), { recursive: true });
    file = path.join(dir, 'src', 'styles', 'tokens.css');
    fs.writeFileSync(
      file,
      `/* tokens */
:root {
  /* Brand */
  --blue: #0af;
  --ink: var(--blue);

  /* Scale */
  --gap-1: 4px;
  --gap-1-min: 4;
  --gap-2: 8px;
  --gap-2-min: 8;
  --gap-3: 12px;
  --gap-3-min: 12;
  --lonely: 1px;
}

@media (min-width: 40rem) {
  :root {
    --gap-1: 6px;
    --gap-2: 10px;
    --gap-3: 14px;
  }
}
`
    );
    ({ files } = readVariables(dir));
    groups = files[0].groups;
    root = groups[0];
  });

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('a stylesheet with variables is found', () => {
    check('a stylesheet with variables is found', files.length === 1, JSON.stringify(files.map((f: any) => f.rel)));
  });

  test('every declaration is counted', () => {
    check('every declaration is counted', files[0].count === 12, `${files[0].count}`);
  });

  test('a rule inside @media is its own group', () => {
    check(
      'a rule inside @media is its own group',
      groups.length === 2,
      groups.map((g: any) => `${g.label}[${g.columns.map((c: any) => c.context.join('|')).join()}]`).join(' ')
    );
  });

  test('comments are section headings', () => {
    check('comments are section headings', !!(findBlock(root, 'Brand') && findBlock(root, 'Scale')));
  });

  test('a comment section keeps its variables', () => {
    check('a comment section keeps its variables', rowLabels(findBlock(root, 'Brand')).join() === 'blue,ink');
  });

  test('a numbered scale becomes columns', () => {
    const scale = root.blocks.find((b: any) => b.kind === 'matrix');
    check(
      'a numbered scale becomes columns',
      !!scale && columnLabels(scale, root).join() === 'gap-1,gap-2,gap-3',
      JSON.stringify(scale && columnLabels(scale, root))
    );
    check('with a row for the value and one for each part', !!scale && rowLabels(scale).join() === 'value,min');
  });

  test('a name with nothing in common stays a row', () => {
    check(
      'a name with nothing in common stays a row',
      root.blocks.some((b: any) => b.kind === 'rows' && rowLabels(b).includes('lonely'))
    );
  });

  test('a value that is only a reference says which', () => {
    const cell = findBlock(root, 'Brand').rows[1].cells[0];
    check('a value that is only a reference says which', cell.ref === '--blue', JSON.stringify(cell));
    check('and resolves through it', cell.color === '#0af', JSON.stringify(cell));
  });

  test('a value can be written back', () => {
    const before = fs.readFileSync(file, 'utf8');
    const target = findBlock(root, 'Brand').rows[0].cells[0];
    const written = setVariable(dir, {
      file: target.file,
      valueStart: target.valueStart,
      valueEnd: target.valueEnd,
      expect: target.value,
      value: '#f0a',
    });
    check('a value can be written back', written.ok === true, JSON.stringify(written));
    const after = fs.readFileSync(file, 'utf8');
    check('only that value changed', after === before.replace('#0af;', '#f0a;'), after.slice(0, 200));
    check(
      'and only one line differs',
      before.split('\n').filter((line: string, i: number) => line !== after.split('\n')[i]).length === 1
    );
    const stale = setVariable(dir, {
      file: target.file,
      valueStart: target.valueStart,
      valueEnd: target.valueEnd,
      expect: '#0af',
      value: '#000',
    });
    check('a value someone else changed is refused', stale.ok === false && stale.stale === true);
  });

  test('rules with the same names become modes', () => {
    fs.writeFileSync(
      path.join(dir, 'src', 'styles', 'theme.css'),
      `.light { --bg: white; --fg: black; }\n.dark { --bg: black; --fg: white; }\n`
    );
    const themed = readVariables(dir).files.find((f: any) => f.rel.endsWith('theme.css'));
    check('rules with the same names become modes', themed.groups.length === 1 && themed.groups[0].kind === 'modes');
    check('with a column each', themed.groups[0].columns.map((c: any) => c.label).join() === 'Light,Dark');
    check('and a row per name', rowLabels(themed.groups[0].blocks[0]).join() === 'bg,fg');
  });

  test('a stylesheet with no variables is left out', () => {
    fs.writeFileSync(path.join(dir, 'src', 'styles', 'plain.css'), 'body { color: red; }\n');
    check(
      'a stylesheet with no variables is left out',
      !readVariables(dir).files.some((f: any) => f.rel.endsWith('plain.css'))
    );
  });

  test('a nested rule is found', () => {
    fs.writeFileSync(
      path.join(dir, 'src', 'styles', 'nested.css'),
      `.card {\n  color: red;\n  &:hover { --lift: 2px; --shadow: 0 2px 4px; }\n}\n`
    );
    const nested = readVariables(dir).files.find((f: any) => f.rel.endsWith('nested.css'));
    check('a nested rule is found', !!nested && nested.count === 2, JSON.stringify(nested && nested.count));
    check(
      'and remembers what it is nested in',
      nested?.groups[0]?.columns[0]?.context?.includes('.card'),
      JSON.stringify(nested?.groups[0]?.columns[0]?.context)
    );
  });
});

describe.skipIf(!hasFixture)('css-vars — the real stylesheet', () => {
  let files: any[];
  let base: any;
  let root: any;

  beforeAll(() => {
    ({ files } = readVariables(source));
    base = files.find((f: any) => f.rel.endsWith('base.css'));
    root = base.groups.find((g: any) => g.label === ':root');
  });

  test('the token stylesheet is found', () => {
    check('the token stylesheet is found', !!base);
  });

  test(':root is its own group', () => {
    check(':root is its own group', !!root && root.kind === 'single');
  });

  test('headings become a table', () => {
    const headings = root.blocks.find((b: any) => b.kind === 'matrix' && b.columns.some((c: any) => c.label === 'h1'));
    check('headings become a table', !!headings);
    check(
      'with a column per heading',
      ['display', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'].every((h) => columnLabels(headings, root).includes(h)),
      JSON.stringify(headings && columnLabels(headings, root))
    );
    check(
      'and every property as a row',
      ['value', 'min', 'max', 'line-height', 'margin-top', 'trim-bottom', 'text-wrap'].every((r) =>
        rowLabels(headings).includes(r)
      ),
      rowLabels(headings).join()
    );
    check(
      'including the ones a shallower reading would steal',
      rowLabels(headings).includes('margin-top') && rowLabels(headings).includes('trim-top'),
      'margin-top/trim-top were taken by a `top` family instead'
    );
  });

  test('text styles are columns too', () => {
    const textStyles = root.blocks.find(
      (b: any) => b.kind === 'matrix' && b.columns.some((c: any) => c.label === 'text-main')
    );
    check('text styles are columns too', !!textStyles, JSON.stringify(root.blocks.map((b: any) => b.title)));
    check(
      'with the same properties down the side',
      textStyles && ['value', 'line-height', 'font-weight'].every((r) => rowLabels(textStyles).includes(r)),
      textStyles && rowLabels(textStyles).join()
    );
  });

  test('the spacing scale is a table', () => {
    const spacing = root.blocks.find(
      (b: any) => b.kind === 'matrix' && b.columns.some((c: any) => c.label === 'space-1')
    );
    check('the spacing scale is a table', !!spacing && columnLabels(spacing, root).length >= 8);
    check('with the fluid pair as rows', !!spacing && rowLabels(spacing).join() === 'value,min,max');
  });

  test('the themes are one group', () => {
    const theme = base.groups.find((g: any) => g.kind === 'modes' && g.label === 'Theme');
    check('the themes are one group', !!theme);
    check(
      'with a column per theme',
      theme && theme.columns.map((c: any) => c.label).join() === 'Theme light,Theme dark,Theme brand',
      JSON.stringify(theme && theme.columns.map((c: any) => c.label))
    );
    check(
      'the light column is named after its class, not :root',
      theme?.columns[0]?.selector?.startsWith(':root'),
      theme?.columns[0]?.selector
    );
    check(
      'shared names are one row across the modes',
      theme && theme.blocks[0].rows.every((r: any) => r.cells.length === 3 && r.cells.every(Boolean)),
      JSON.stringify(theme && theme.blocks[0].rows.map((r: any) => r.cells.map((c: any) => !!c)))
    );
    check(
      'a family of names inside becomes a section',
      theme && ['selection', 'button', 'button-2', 'link'].every((t) => theme.blocks.some((b: any) => b.title === t)),
      JSON.stringify(theme && theme.blocks.map((b: any) => b.title))
    );
    check(
      'and button-2 is not six more rows of button',
      theme && findBlock(theme, 'button').rows.length === 6,
      JSON.stringify(theme && rowLabels(findBlock(theme, 'button')))
    );
    check(
      'a background is not a section of one',
      theme && rowLabels(theme.blocks[0]).includes('background-2'),
      JSON.stringify(theme && rowLabels(theme.blocks[0]))
    );

    const themeRows = theme.blocks[0].rows;
    const background = themeRows.find((r: any) => r.label === 'background');
    const declaredColor = (name: string) => {
      for (const f of cssFiles(source)) {
        const text = fs.readFileSync(f, 'utf8');
        const hits = [...text.matchAll(new RegExp(`${name}\\s*:\\s*([^;{}]+);`, 'g'))];
        const last = hits[hits.length - 1];
        if (last && /^#[0-9a-f]{3,8}$/i.test(last[1].trim())) return last[1].trim().toLowerCase();
      }
      return null;
    };
    const through = (cell: any) => {
      if (!cell?.ref) return null;
      const want = declaredColor(cell.ref);
      return want ? cell.color?.toLowerCase() === want : null;
    };
    check(
      'a swatch resolves through its reference',
      through(background.cells[0]) === true,
      JSON.stringify(background.cells[0])
    );
    check(
      'per mode',
      through(background.cells[1]) === true && through(background.cells[2]) === true,
      JSON.stringify([background.cells[1], background.cells[2]])
    );
    const border = themeRows.find((r: any) => r.label === 'border');
    check('a colour nothing can compute says so', border.cells[0].unknownColor === true && !border.cells[0].color);
  });

  test('every variable is in the resolution map', () => {
    const { values } = readVariables(source);
    check('every variable is in the resolution map', Object.keys(values).length > 200, `${Object.keys(values).length}`);
    check('with its raw value', values['--viewport-max'] === '1440', values['--viewport-max']);
  });

  test('every variable in the file is shown somewhere', () => {
    const declared = readDeclarations(fs.readFileSync(path.join(source, 'src', 'styles', 'base.css'), 'utf8'))
      .flatMap((r: any) => r.entries.filter((e: any) => e.kind === 'var').map((e: any) => e.name));
    const shown = new Set<string>();
    for (const group of base.groups) {
      for (const block of group.blocks) for (const row of block.rows) for (const cell of row.cells) if (cell) shown.add(cell.name);
    }
    const missing = [...new Set(declared)].filter((n) => !shown.has(n));
    check('every variable in the file is shown somewhere', missing.length === 0, missing.slice(0, 8).join(', '));
  });

  test('a scale spread over many rules becomes columns', () => {
    const utilities = files.find((f: any) => f.rel.endsWith('utilities.css'));
    if (utilities) {
      const gaps = utilities.groups.find((g: any) => g.columns.length > 3);
      check('a scale spread over many rules becomes columns', !!gaps, JSON.stringify(utilities.groups.map((g: any) => g.columns.length)));
      check('with one row', gaps && gaps.blocks[0].rows.length === 1);
    }
  });
});
