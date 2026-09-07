// @vitest-environment node
// Components in folders, and folders in folders.
// Ported from test/component-folders.js

import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { rankInsertItems } from '../src/insertRank.js';

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? ` — ${detail}` : ''}`).toBe(true);

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const listAstroFiles = (dir: string) => {
  if (!fs.existsSync(dir)) return [] as string[];
  const out: string[] = [];
  const walk = (d: string) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.astro')) out.push(full);
    }
  };
  walk(dir);
  return out;
};
const toPosix = (p: string) => p.split(path.sep).join('/');

describe('component-folders — components in folders, and folders in folders', () => {
  let dir: string;
  let components: { path: string; name: string; folder: string }[];
  let layouts: { path: string; name: string; folder: string; isLayout: boolean }[];
  let folderOf: (name: string) => string | undefined;

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-folders-'));
    const write = (rel: string) => {
      const full = path.join(dir, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, '---\n---\n<div><slot /></div>\n');
    };
    write('src/components/Card.astro');
    write('src/components/Form/Fieldset.astro');
    write('src/components/Form/Fields/Input.astro');
    write('src/components/Form/Fields/Advanced/Combobox.astro');
    write('src/components/Form/Layout/Row.astro');
    write('src/layouts/marketing/Landing.astro');

    const src = path.join(dir, 'src');
    const componentsDir = path.join(src, 'components');
    components = listAstroFiles(componentsDir).map((p) => ({
      path: p,
      name: path.basename(p, '.astro'),
      folder: toPosix(path.relative(componentsDir, path.dirname(p))),
    }));
    layouts = listAstroFiles(path.join(src, 'layouts')).map((p) => ({
      path: p,
      name: path.basename(p, '.astro'),
      folder: toPosix(path.relative(src, path.dirname(p))),
      isLayout: true,
    }));
    folderOf = (name) => components.concat(layouts).find((c) => c.name === name)?.folder;
  });

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('the scan', () => {
    check('every component is found, however deep', components.length === 5, String(components.length));
    check('one at the root has no folder', folderOf('Card') === '', JSON.stringify(folderOf('Card')));
    check('one a folder down says so', folderOf('Fieldset') === 'Form', folderOf('Fieldset'));
    check('two down says both', folderOf('Input') === 'Form/Fields', folderOf('Input'));
    check('three down says all three', folderOf('Combobox') === 'Form/Fields/Advanced', folderOf('Combobox'));
    check('and a layout reads from src', folderOf('Landing') === 'layouts/marketing', folderOf('Landing'));
  });

  test("the panel's grouping", () => {
    const groupsOf = (list: { folder: string }[]) => {
      const byFolder = new Map<string, typeof list>();
      for (const c of list) {
        const key = c.folder || '';
        if (!byFolder.has(key)) byFolder.set(key, []);
        byFolder.get(key)!.push(c);
      }
      return [...byFolder.entries()].sort(([a], [b]) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)));
    };
    const headings = groupsOf(components).map(([f]) => f);
    check('the root comes first', headings[0] === '', JSON.stringify(headings));
    check(
      'and each folder is its own group, named by its path',
      headings.join(' | ') === ' | Form | Form/Fields | Form/Fields/Advanced | Form/Layout',
      headings.join(' | ')
    );
  });

  test('searching by where it lives', () => {
    const found = (q: string) => rankInsertItems(components, q).map((c: { name: string }) => c.name);

    check('a component is found by its name', found('combobox').join() === 'Combobox', found('combobox').join());
    check('by the folder it is in', found('advanced').join() === 'Combobox', found('advanced').join());
    check(
      'a folder further up the path, while it is being typed',
      found('fields').sort().join() === 'Combobox,Fieldset,Input',
      found('fields').join()
    );
    check(
      'and once the word is finished, only what is in it',
      found('fields ').sort().join() === 'Combobox,Input',
      found('fields ').join()
    );
    check(
      'and by the top of it',
      found('form').sort().join() === 'Combobox,Fieldset,Input,Row',
      found('form').join()
    );
    check('folder then name names one of them', found('form input').join() === 'Input', found('form input').join());
    check(
      'and so does a folder inside a folder',
      found('fields advanced').join() === 'Combobox',
      found('fields advanced').join()
    );
    check(
      'every segment of the path can be said',
      found('form fields advanced combobox').join() === 'Combobox',
      found('form fields advanced combobox').join()
    );
    check('a folder that is not on the path finds nothing', found('layout input').length === 0, found('layout input').join());

    const panel = fs.readFileSync(path.join(__dirname, '..', 'src', 'panels', 'PalettePanel.jsx'), 'utf8');
    check(
      'the components panel searches by that rule too',
      /rankInsertItems\(components, query\)/.test(panel),
      'the panel has its own idea of what matches'
    );
    check(
      'and still groups what comes back by folder',
      /const key = c\.folder \|\| '';/.test(panel),
      'the grouping went with it'
    );
  });
});
