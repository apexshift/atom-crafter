// @vitest-environment node
// Reading CSS variables out of a stylesheet nobody wrote for an editor.
// Ported from test/css-vars.js

import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { readDeclarations } from '../../engine/css/readDeclarations.ts';

const require = createRequire(import.meta.url);
const { install: installTsLoader, restore: restoreTsLoader }: {
  install: () => void;
  restore: () => void;
} = require('../loadElectronTs.cjs');

type CssCell = { ref?: string; color?: string; value?: string; file?: string; valueStart?: number; valueEnd?: number; unknownColor?: boolean; name?: string };
type CssRow = { label: string; cells: (CssCell | null)[]; name?: string };
type CssColumn = { label: string; context?: string[]; selector?: string };
type CssBlock = { kind?: string; title?: string | null; columns?: CssColumn[]; rows: CssRow[] };
type CssGroup = { kind?: string; label?: string; columns: CssColumn[]; blocks: CssBlock[] };
type CssFile = { rel?: string; count?: number; groups: CssGroup[] };
type ReadVariablesResult = { files: CssFile[]; values: Record<string, string> };
type SetVariableResult = { ok: boolean; stale?: boolean };
type DeclEntry = { kind: string; name: string };
type DeclRow = { entries: DeclEntry[] };

function requireCssVars() {
  const _m = require('../../electron-main/style/cssVars.ts');
  if (typeof _m !== 'object') throw new Error('expected module');
  if (_m === null) throw new Error('expected module');
  return _m as {
    readVariables: (root: string) => ReadVariablesResult;
    setVariable: (root: string, opts: { file: string; valueStart: number; valueEnd: number; expect: string; value: string }) => SetVariableResult;
    readDeclarations: (css: string) => DeclRow[];
  };
}

installTsLoader();
const { readVariables, setVariable } = requireCssVars();
restoreTsLoader();
const DEFAULT = path.join(os.homedir(), 'Documents', 'Projects', 'lumos-framework');
const source = path.resolve(process.env.ATOMCRAFTER_CSS_FIXTURE || DEFAULT);
const hasFixture = fs.existsSync(path.join(source, 'src', 'styles'));

const rowLabels = (block: CssBlock) => block.rows.map((r) => r.label);
const columnLabels = (block: CssBlock, group: CssGroup) =>
  (block.kind === 'matrix' ? block.columns : group.columns)?.map((c) => c.label) ?? [];
const findBlock = (group: CssGroup, title: string) => group.blocks.find((b) => b.title === title);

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
  let files: CssFile[];
  let groups: CssGroup[];
  let root: CssGroup;

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-css-'));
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
    expect(files.length === 1, ['a stylesheet with variables is found', JSON.stringify(files.map((f) => f.rel))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('every declaration is counted', () => {
    expect(files[0].count === 12, ['every declaration is counted', `${files[0].count}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a rule inside @media is its own group', () => {
    expect(groups.length === 2, ['a rule inside @media is its own group', groups.map((g) => `${g.label}[${g.columns.map((c) => c.context?.join('|')).join()}]`).join(' ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('comments are section headings', () => {
    expect(!!(findBlock(root, 'Brand') && findBlock(root, 'Scale')), 'comments are section headings').toBe(true);
  });

  test('a comment section keeps its variables', () => {
    const brand = findBlock(root, 'Brand');
    if (!brand) throw new Error('Brand block not found');
    expect(rowLabels(brand).join() === 'blue,ink', 'a comment section keeps its variables').toBe(true);
  });

  test('a numbered scale becomes columns', () => {
    const scale = root.blocks.find((b) => b.kind === 'matrix');
    expect(!!scale && columnLabels(scale, root).join() === 'gap-1,gap-2,gap-3', ['a numbered scale becomes columns', JSON.stringify(scale && columnLabels(scale, root))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!!scale && rowLabels(scale).join() === 'value,min', 'with a row for the value and one for each part').toBe(true);
  });

  test('a name with nothing in common stays a row', () => {
    expect(root.blocks.some((b) => b.kind === 'rows' && rowLabels(b).includes('lonely')), 'a name with nothing in common stays a row').toBe(true);
  });

  test('a value that is only a reference says which', () => {
    const brandBlock = findBlock(root, 'Brand');
    if (!brandBlock) throw new Error('Brand block not found');
    const cell = brandBlock.rows[1].cells[0];
    if (!cell) throw new Error('cell not found');
    expect(cell.ref === '--blue', ['a value that is only a reference says which', JSON.stringify(cell)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(cell.color === '#0af', ['and resolves through it', JSON.stringify(cell)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a value can be written back', () => {
    const before = fs.readFileSync(file, 'utf8');
    const brandBlock = findBlock(root, 'Brand');
    if (!brandBlock) throw new Error('Brand block not found');
    const target = brandBlock.rows[0].cells[0];
    if (target === undefined) throw new Error('cell not found');
    if (target === null) throw new Error('cell is null');
    if (target.file === undefined) throw new Error('cell.file missing');
    if (target.valueStart === undefined) throw new Error('cell.valueStart missing');
    if (target.valueEnd === undefined) throw new Error('cell.valueEnd missing');
    if (target.value === undefined) throw new Error('cell.value missing');
    const written = setVariable(dir, {
      file: target.file,
      valueStart: target.valueStart,
      valueEnd: target.valueEnd,
      expect: target.value,
      value: '#f0a',
    });
    expect(written.ok === true, ['a value can be written back', JSON.stringify(written)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const after = fs.readFileSync(file, 'utf8');
    expect(after === before.replace('#0af;', '#f0a;'), ['only that value changed', after.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(before.split('\n').filter((line: string, i: number) => line !== after.split('\n')[i]).length === 1, 'and only one line differs').toBe(true);
    const stale = setVariable(dir, {
      file: target.file,
      valueStart: target.valueStart,
      valueEnd: target.valueEnd,
      expect: '#0af',
      value: '#000',
    });
    expect(stale.ok === false && stale.stale === true, 'a value someone else changed is refused').toBe(true);
  });

  test('rules with the same names become modes', () => {
    fs.writeFileSync(
      path.join(dir, 'src', 'styles', 'theme.css'),
      `.light { --bg: white; --fg: black; }\n.dark { --bg: black; --fg: white; }\n`
    );
    const themed = readVariables(dir).files.find((f) => f.rel?.endsWith('theme.css'));
    expect(themed?.groups.length === 1 && themed?.groups[0].kind === 'modes', 'rules with the same names become modes').toBe(true);
    expect(themed?.groups[0].columns.map((c) => c.label).join() === 'Light,Dark', 'with a column each').toBe(true);
    expect(themed?.groups[0].blocks[0] && rowLabels(themed.groups[0].blocks[0]).join() === 'bg,fg', 'and a row per name').toBe(true);
  });

  test('a stylesheet with no variables is left out', () => {
    fs.writeFileSync(path.join(dir, 'src', 'styles', 'plain.css'), 'body { color: red; }\n');
    expect(!readVariables(dir).files.some((f) => f.rel?.endsWith('plain.css')), 'a stylesheet with no variables is left out').toBe(true);
  });

  test('a nested rule is found', () => {
    fs.writeFileSync(
      path.join(dir, 'src', 'styles', 'nested.css'),
      `.card {\n  color: red;\n  &:hover { --lift: 2px; --shadow: 0 2px 4px; }\n}\n`
    );
    const nested = readVariables(dir).files.find((f) => f.rel?.endsWith('nested.css'));
    expect(!!nested && nested.count === 2, ['a nested rule is found', JSON.stringify(nested && nested.count)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(nested?.groups[0]?.columns[0]?.context?.includes('.card'), ['and remembers what it is nested in', JSON.stringify(nested?.groups[0]?.columns[0]?.context)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});

describe.skipIf(!hasFixture)('css-vars — the real stylesheet', () => {
  let files: CssFile[];
  let base: CssFile;
  let root: CssGroup;

  beforeAll(() => {
    ({ files } = readVariables(source));
    base = files.find((f) => f.rel?.endsWith('base.css'))!;
    root = base.groups.find((g) => g.label === ':root')!;
  });

  test('the token stylesheet is found', () => {
    expect(!!base, 'the token stylesheet is found').toBe(true);
  });

  test(':root is its own group', () => {
    expect(!!root && root.kind === 'single', ':root is its own group').toBe(true);
  });

  test('headings become a table', () => {
    const headings = root.blocks.find((b) => b.kind === 'matrix' && b.columns?.some((c) => c.label === 'h1'));
    expect(!!headings, 'headings become a table').toBe(true);
    if (!headings) throw new Error('headings block not found');
    expect(['display', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'].every((h) => columnLabels(headings, root).includes(h)), ['with a column per heading', JSON.stringify(columnLabels(headings, root))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(['value', 'min', 'max', 'line-height', 'margin-top', 'trim-bottom', 'text-wrap'].every((r) =>
        rowLabels(headings).includes(r)
      ), ['and every property as a row', rowLabels(headings).join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(rowLabels(headings).includes('margin-top') && rowLabels(headings).includes('trim-top'), ['including the ones a shallower reading would steal', 'margin-top/trim-top were taken by a `top` family instead'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('text styles are columns too', () => {
    const textStyles = root.blocks.find(
      (b) => b.kind === 'matrix' && b.columns?.some((c) => c.label === 'text-main')
    );
    expect(!!textStyles, ['text styles are columns too', JSON.stringify(root.blocks.map((b) => b.title))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(textStyles && ['value', 'line-height', 'font-weight'].every((r) => rowLabels(textStyles).includes(r)), ['with the same properties down the side', textStyles && rowLabels(textStyles).join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the spacing scale is a table', () => {
    const spacing = root.blocks.find(
      (b) => b.kind === 'matrix' && b.columns?.some((c) => c.label === 'space-1')
    );
    expect(!!spacing && columnLabels(spacing, root).length >= 8, 'the spacing scale is a table').toBe(true);
    expect(!!spacing && rowLabels(spacing).join() === 'value,min,max', 'with the fluid pair as rows').toBe(true);
  });

  test('the themes are one group', () => {
    const theme = base.groups.find((g) => g.kind === 'modes' && g.label === 'Theme');
    expect(!!theme, 'the themes are one group').toBe(true);
    expect(theme && theme.columns.map((c) => c.label).join() === 'Theme light,Theme dark,Theme brand', ['with a column per theme', JSON.stringify(theme && theme.columns.map((c) => c.label))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(theme?.columns[0]?.selector?.startsWith(':root'), ['the light column is named after its class, not :root', theme?.columns[0]?.selector].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(theme && theme.blocks[0].rows.every((r) => r.cells.length === 3 && r.cells.every(Boolean)), ['shared names are one row across the modes', JSON.stringify(theme && theme.blocks[0].rows.map((r) => r.cells.map((c) => !!c)))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(theme && ['selection', 'button', 'button-2', 'link'].every((t) => theme.blocks.some((b) => b.title === t)), ['a family of names inside becomes a section', JSON.stringify(theme && theme.blocks.map((b) => b.title))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(theme && findBlock(theme, 'button')?.rows.length === 6, ['and button-2 is not six more rows of button', JSON.stringify(theme && rowLabels(findBlock(theme, 'button')!))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(theme && rowLabels(theme.blocks[0]).includes('background-2'), ['a background is not a section of one', JSON.stringify(theme && rowLabels(theme.blocks[0]))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    if (!theme) throw new Error('theme group not found');
    const themeRows = theme.blocks[0].rows;
    const background = themeRows.find((r) => r.label === 'background');
    const declaredColor = (name: string) => {
      for (const f of cssFiles(source)) {
        const text = fs.readFileSync(f, 'utf8');
        const hits = [...text.matchAll(new RegExp(`${name}\\s*:\\s*([^;{}]+);`, 'g'))];
        const last = hits[hits.length - 1];
        if (last && /^#[0-9a-f]{3,8}$/i.test(last[1].trim())) return last[1].trim().toLowerCase();
      }
      return null;
    };
    const through = (cell: CssCell | null | undefined) => {
      if (!cell?.ref) return null;
      const want = declaredColor(cell.ref);
      return want ? cell.color?.toLowerCase() === want : null;
    };
    if (!background) throw new Error('background row not found');
    expect(through(background.cells[0]) === true, ['a swatch resolves through its reference', JSON.stringify(background.cells[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(through(background.cells[1]) === true && through(background.cells[2]) === true, ['per mode', JSON.stringify([background.cells[1], background.cells[2]])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const border = themeRows.find((r) => r.label === 'border');
    if (!border) throw new Error('border row not found');
    expect(border.cells[0] && border.cells[0].unknownColor === true && !border.cells[0].color, 'a colour nothing can compute says so').toBe(true);
  });

  test('every variable is in the resolution map', () => {
    const { values } = readVariables(source);
    expect(Object.keys(values).length > 200, ['every variable is in the resolution map', `${Object.keys(values).length}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(values['--viewport-max'] === '1440', ['with its raw value', values['--viewport-max']].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('every variable in the file is shown somewhere', () => {
    const declared = readDeclarations(fs.readFileSync(path.join(source, 'src', 'styles', 'base.css'), 'utf8'))
      .flatMap((r) => r.entries.filter((e) => e.kind === 'var').map((e) => e.name));
    const shown = new Set<string>();
    for (const group of base.groups) {
      for (const block of group.blocks) for (const row of block.rows) for (const cell of row.cells) if (cell && cell.name) shown.add(cell.name);
    }
    const missing = [...new Set(declared)].filter((n) => !shown.has(n));
    expect(missing.length === 0, ['every variable in the file is shown somewhere', missing.slice(0, 8).join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a scale spread over many rules becomes columns', () => {
    const utilities = files.find((f) => f.rel?.endsWith('utilities.css'));
    if (utilities) {
      const gaps = utilities.groups.find((g) => g.columns.length > 3);
      expect(!!gaps, ['a scale spread over many rules becomes columns', JSON.stringify(utilities.groups.map((g) => g.columns.length))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(gaps && gaps.blocks[0].rows.length === 1, 'with one row').toBe(true);
    }
  });
});

describe('css-vars — an empty value', () => {
  const write = (css: string, name: string, value: string) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-css-empty-'));
    const file = path.join(dir, 'empty.css');
    fs.writeFileSync(file, css);
    const entry = readDeclarations(css)
      .flatMap((rule) => rule.entries)
      .find((e) => e.kind === 'var' && e.name === name);
    if (entry?.kind !== 'var') throw new Error(`${name} not found`);
    const written = setVariable(dir, {
      file: 'empty.css',
      valueStart: entry.valueStart,
      valueEnd: entry.valueEnd,
      expect: entry.value,
      value,
    });
    return { entry, written, after: fs.readFileSync(file, 'utf8') };
  };

  test('reads as empty', () => {
    const { entry } = write(':root {\n  --blank: ;\n}\n', '--blank', 'x');
    expect(entry.value).toBe('');
  });

  test('keeps its semicolon when it is given a value', () => {
    const { written, after } = write(
      ':root {\n  --verify-ink: #111;\n  --verify-blank: ;\n  --after: red;\n}\n',
      '--verify-blank',
      'ease-in'
    );
    expect(written.ok).toBe(true);
    expect(after).toBe(':root {\n  --verify-ink: #111;\n  --verify-blank: ease-in;\n  --after: red;\n}\n');
  });

  test('keeps the closing brace when it is the last declaration', () => {
    const { after } = write(':root { --blank: }\n', '--blank', 'ease-in');
    expect(after).toBe(':root { --blank: ease-in}\n');
  });
});
