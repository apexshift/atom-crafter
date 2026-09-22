// @vitest-environment node
// Renaming an entry, and the pointers that have to move with it.
// Ported from test/content-refs.js

import fs from 'fs';
import path from 'path';
import os from 'os';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { readContentConfig, stopAllServices } = require('../../electron/content/contentConfig.ts') as {
  readContentConfig: (projectPath: string, options?: { force?: boolean }) => Promise<any>;
  stopAllServices: () => void;
};
const { listEntries } = require('../../electron/content/contentEntries.ts') as {
  listEntries: (root: string, collection: any) => any;
};
const { planRename, applyRename, rewriteRelative } = require('../../electron/content/contentRefs.ts') as {
  planRename: (root: string, collections: any, spec: any) => any;
  applyRename: (root: string, plan: any) => void;
  rewriteRelative: (value: string, fromDir: string, toDir: string) => string;
};
const frontmatter = require('../../electron/formats/frontmatter.ts') as any;
const jsonFormat = require('../../electron/formats/json.ts') as any;
const DEFAULT_FIXTURE = path.join(os.homedir(), 'Downloads', 'awesome-client-main');
const source = path.resolve(process.env.ATOMCRAFTER_CONTENT_FIXTURE || DEFAULT_FIXTURE);
const hasFixture = fs.existsSync(path.join(source, 'src', 'content.config.ts'));

if (!hasFixture) console.log(`content-refs: skipped (no project at ${source})`);

describe.skipIf(!hasFixture)('content-refs — renaming an entry and the pointers that move with it', () => {
  let collections: any[];
  let by: Record<string, any>;
  let root: string;

  beforeAll(async () => {
    const config = await readContentConfig(source, { force: true });
    if (config.error) throw new Error(`content-refs: could not read the config — ${config.error}`);
    collections = config.collections;
    by = Object.fromEntries(collections.map((c: any) => [c.name, c]));
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-refs-'));
    fs.cpSync(path.join(source, 'src'), path.join(root, 'src'), { recursive: true });
  });

  afterAll(() => {
    if (root) fs.rmSync(root, { recursive: true, force: true });
    stopAllServices();
  });

  const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
  const entriesOf = (name: string) => listEntries(root, by[name]).entries;

  test('an author, pointed at from several collections at once', () => {
    const plan = planRename(root, collections, {
      collection: 'authors',
      from: 'avery-chen',
      to: 'avery-chen-jones',
    });
    expect(plan.move.kind === 'field', 'authors: the id is a field in the data file').toBe(true);
    expect(plan.pointers.length >= 5, ['authors: pointers found', `${plan.pointers.length} found`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(new Set(plan.pointers.map((p: any) => p.collection)).size >= 3, ['authors: across more than one collection', [...new Set(plan.pointers.map((p: any) => p.collection))].join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(plan.pointers.some((p: any) => p.path.length === 2 && p.path[0] === 'contributors'), 'authors: an array reference is found by position').toBe(true);

    const before = plan.pointers.map((p: any) => ({ ...p }));
    applyRename(root, plan);

    expect(entriesOf('authors').some((e: any) => e.id === 'avery-chen-jones'), 'authors: the entry itself is renamed').toBe(true);
    expect(!entriesOf('authors').some((e: any) => e.id === 'avery-chen'), 'authors: and the old id is gone').toBe(true);
    let rewritten = 0;
    for (const pointer of before) {
      const data = frontmatter.parseData(read(pointer.file)) || jsonFormat.parseData(read(pointer.file));
      const value = pointer.path.reduce((node: any, key: any) => (node == null ? node : node[key]), data);
      if (value === 'avery-chen-jones') rewritten++;
    }
    expect(rewritten === before.length, ['authors: every pointer rewritten', `${rewritten}/${before.length}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!planRename(root, collections, { collection: 'authors', from: 'avery-chen-jones', to: 'x' }).pointers.some(
        (p: any) => p.value === 'avery-chen'
      ), 'authors: nothing still points at the old id').toBe(true);
  });

  test('a keyed record: the key is the id', () => {
    const plan = planRename(root, collections, { collection: 'clients', from: 'helios', to: 'helios-energy' });
    expect(plan.move.kind === 'key', 'clients: the key is the id').toBe(true);
    const before = read('src/data/clients.json');
    applyRename(root, plan);
    const after = read('src/data/clients.json');
    const data = jsonFormat.parseData(after);
    expect(Object.keys(data)[1] === 'helios-energy', ['clients: renamed in place', Object.keys(data).join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(JSON.stringify(data['helios-energy']) === JSON.stringify(jsonFormat.parseData(before).helios), 'clients: its record is untouched').toBe(true);
    expect(before.split('\n').filter((line: string, i: number) => line !== after.split('\n')[i]).length === 1, 'clients: one line changed').toBe(true);
  });

  test('a file per entry: the path is the id', () => {
    const plan = planRename(root, collections, {
      collection: 'blog',
      from: 'schema-design-for-editors',
      to: 'designing-schemas-for-editors',
    });
    expect(plan.move.kind === 'file', 'blog: the file is the id').toBe(true);
    expect(plan.move.to.endsWith('designing-schemas-for-editors.md'), 'blog: it moves to a matching filename').toBe(true);
    applyRename(root, plan);
    expect(fs.existsSync(path.join(root, plan.move.to)), 'blog: the file moved').toBe(true);
    expect(!fs.existsSync(path.join(root, plan.move.from)), 'blog: nothing left behind').toBe(true);
    expect(!entriesOf('blog').some((e: any) => (e.data.relatedPosts || []).includes('schema-design-for-editors')), 'blog: relatedPosts elsewhere follow it').toBe(true);
  });

  test('moving between folders rewrites what images point at', () => {
    const plan = planRename(root, collections, {
      collection: 'blog',
      from: '2025/the-cost-of-a-thousand-images',
      to: 'the-cost-of-a-thousand-images',
    });
    expect(plan.move.kind === 'file', 'blog: a move is a rename with a different folder').toBe(true);
    expect(plan.imageEdits.length > 0, ['blog: images are rewritten for the new depth', 'nothing to rewrite'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(plan.imageEdits.every((edit: any) => edit.value.length < edit.from.length), ['blog: one folder up means one ../ fewer', JSON.stringify(plan.imageEdits)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    applyRename(root, plan);
    const moved = entriesOf('blog').find((e: any) => e.id === 'the-cost-of-a-thousand-images');
    expect(!!moved, 'blog: the moved entry is where it says').toBe(true);
    const target = path.resolve(root, path.dirname(moved.file), moved.data.heroImage || '');
    expect(fs.existsSync(target), ['blog: and its image resolves to a real file', target].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('ids that no rename can change', () => {
    const plan = planRename(root, collections, { collection: 'changelog', from: '2026-07-30', to: 'anything' });
    expect(plan.move.kind === 'generated', 'changelog: says the id is generated').toBe(true);
    expect(typeof plan.move.note === 'string', 'changelog: and explains why').toBe(true);
  });

  test('a rename that would collide', () => {
    let threw: string | null = null;
    try {
      planRename(root, collections, { collection: 'authors', from: 'toshi-nakamura', to: 'marisol-vega' });
    } catch (err: any) {
      threw = err.message;
    }
    expect(!!threw && /already has/.test(threw), ['a duplicate id is refused', threw || 'no error'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the relative-path arithmetic itself', () => {
    expect(rewriteRelative('../../../assets/images/x.png', 'src/content/blog/2025', 'src/content/blog') ===
        '../../assets/images/x.png', 'up one folder').toBe(true);
    expect(rewriteRelative('../../assets/images/x.png', 'src/content/blog', 'src/content/blog/2026/spring') ===
        '../../../../assets/images/x.png', 'down two folders').toBe(true);
  });
});
