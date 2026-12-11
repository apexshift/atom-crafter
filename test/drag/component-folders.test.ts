// @vitest-environment node
// Components in folders, and folders in folders.
// Ported from test/component-folders.js

import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { rankInsertItems } from '../../electron-renderer/primitives/insertRank.js';
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const listAstroFiles = (dir: string): string[] => {
  if (!fs.existsSync(dir)) return [];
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
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-folders-'));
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
    expect(components.length === 5, ['every component is found, however deep', String(components.length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(folderOf('Card') === '', ['one at the root has no folder', JSON.stringify(folderOf('Card'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(folderOf('Fieldset') === 'Form', ['one a folder down says so', folderOf('Fieldset')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(folderOf('Input') === 'Form/Fields', ['two down says both', folderOf('Input')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(folderOf('Combobox') === 'Form/Fields/Advanced', ['three down says all three', folderOf('Combobox')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(folderOf('Landing') === 'layouts/marketing', ['and a layout reads from src', folderOf('Landing')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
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
    expect(headings[0] === '', ['the root comes first', JSON.stringify(headings)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(headings.join(' | ') === ' | Form | Form/Fields | Form/Fields/Advanced | Form/Layout', ['and each folder is its own group, named by its path', headings.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('searching by where it lives', () => {
    const found = (q: string) => rankInsertItems(components, q).map((c: { name: string }) => c.name);

    expect(found('combobox').join() === 'Combobox', ['a component is found by its name', found('combobox').join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(found('advanced').join() === 'Combobox', ['by the folder it is in', found('advanced').join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(found('fields').sort().join() === 'Combobox,Fieldset,Input', ['a folder further up the path, while it is being typed', found('fields').join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(found('fields ').sort().join() === 'Combobox,Input', ['and once the word is finished, only what is in it', found('fields ').join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(found('form').sort().join() === 'Combobox,Fieldset,Input,Row', ['and by the top of it', found('form').join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(found('form input').join() === 'Input', ['folder then name names one of them', found('form input').join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(found('fields advanced').join() === 'Combobox', ['and so does a folder inside a folder', found('fields advanced').join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(found('form fields advanced combobox').join() === 'Combobox', ['every segment of the path can be said', found('form fields advanced combobox').join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(found('layout input').length === 0, ['a folder that is not on the path finds nothing', found('layout input').join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const panel = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-renderer', 'features', 'components', 'PalettePanel.tsx'), 'utf8');
    expect(/rankInsertItems\(components, query\)/.test(panel), ['the components panel searches by that rule too', 'the panel has its own idea of what matches'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/\(comp\.folder \|\| ''\) === parent/.test(panel), ['and still groups what comes back by folder', 'the grouping went with it'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
