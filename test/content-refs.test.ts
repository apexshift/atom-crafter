// @vitest-environment node
// Renaming an entry, and the pointers that have to move with it.
// Ported from test/content-refs.js

import fs from 'fs';
import path from 'path';
import os from 'os';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { readContentConfig, stopAllServices } = require('../electron/contentConfig.js') as {
  readContentConfig: (projectPath: string, options?: { force?: boolean }) => Promise<any>;
  stopAllServices: () => void;
};
const { listEntries } = require('../electron/contentEntries.js') as {
  listEntries: (root: string, collection: any) => any;
};
const { planRename, applyRename, rewriteRelative } = require('../electron/contentRefs.js') as {
  planRename: (root: string, collections: any, spec: any) => any;
  applyRename: (root: string, plan: any) => void;
  rewriteRelative: (value: string, fromDir: string, toDir: string) => string;
};
const frontmatter = require('../electron/formats/frontmatter.js') as any;
const jsonFormat = require('../electron/formats/json.js') as any;

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? ` — ${detail}` : ''}`).toBe(true);

const DEFAULT_FIXTURE = path.join(os.homedir(), 'Downloads', 'awesome-client-main');
const source = path.resolve(process.env.STACKI_CONTENT_FIXTURE || DEFAULT_FIXTURE);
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
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-refs-'));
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
    check('authors: the id is a field in the data file', plan.move.kind === 'field');
    check('authors: pointers found', plan.pointers.length >= 5, `${plan.pointers.length} found`);
    check(
      'authors: across more than one collection',
      new Set(plan.pointers.map((p: any) => p.collection)).size >= 3,
      [...new Set(plan.pointers.map((p: any) => p.collection))].join(', ')
    );
    check(
      'authors: an array reference is found by position',
      plan.pointers.some((p: any) => p.path.length === 2 && p.path[0] === 'contributors')
    );

    const before = plan.pointers.map((p: any) => ({ ...p }));
    applyRename(root, plan);

    check(
      'authors: the entry itself is renamed',
      entriesOf('authors').some((e: any) => e.id === 'avery-chen-jones')
    );
    check('authors: and the old id is gone', !entriesOf('authors').some((e: any) => e.id === 'avery-chen'));
    let rewritten = 0;
    for (const pointer of before) {
      const data = frontmatter.parseData(read(pointer.file)) || jsonFormat.parseData(read(pointer.file));
      const value = pointer.path.reduce((node: any, key: any) => (node == null ? node : node[key]), data);
      if (value === 'avery-chen-jones') rewritten++;
    }
    check('authors: every pointer rewritten', rewritten === before.length, `${rewritten}/${before.length}`);
    check(
      'authors: nothing still points at the old id',
      !planRename(root, collections, { collection: 'authors', from: 'avery-chen-jones', to: 'x' }).pointers.some(
        (p: any) => p.value === 'avery-chen'
      )
    );
  });

  test('a keyed record: the key is the id', () => {
    const plan = planRename(root, collections, { collection: 'clients', from: 'helios', to: 'helios-energy' });
    check('clients: the key is the id', plan.move.kind === 'key');
    const before = read('src/data/clients.json');
    applyRename(root, plan);
    const after = read('src/data/clients.json');
    const data = jsonFormat.parseData(after);
    check('clients: renamed in place', Object.keys(data)[1] === 'helios-energy', Object.keys(data).join(', '));
    check('clients: its record is untouched', JSON.stringify(data['helios-energy']) === JSON.stringify(jsonFormat.parseData(before).helios));
    check(
      'clients: one line changed',
      before.split('\n').filter((line: string, i: number) => line !== after.split('\n')[i]).length === 1
    );
  });

  test('a file per entry: the path is the id', () => {
    const plan = planRename(root, collections, {
      collection: 'blog',
      from: 'schema-design-for-editors',
      to: 'designing-schemas-for-editors',
    });
    check('blog: the file is the id', plan.move.kind === 'file');
    check('blog: it moves to a matching filename', plan.move.to.endsWith('designing-schemas-for-editors.md'));
    applyRename(root, plan);
    check('blog: the file moved', fs.existsSync(path.join(root, plan.move.to)));
    check('blog: nothing left behind', !fs.existsSync(path.join(root, plan.move.from)));
    check(
      'blog: relatedPosts elsewhere follow it',
      !entriesOf('blog').some((e: any) => (e.data.relatedPosts || []).includes('schema-design-for-editors'))
    );
  });

  test('moving between folders rewrites what images point at', () => {
    const plan = planRename(root, collections, {
      collection: 'blog',
      from: '2025/the-cost-of-a-thousand-images',
      to: 'the-cost-of-a-thousand-images',
    });
    check('blog: a move is a rename with a different folder', plan.move.kind === 'file');
    check('blog: images are rewritten for the new depth', plan.imageEdits.length > 0, 'nothing to rewrite');
    check(
      'blog: one folder up means one ../ fewer',
      plan.imageEdits.every((edit: any) => edit.value.length < edit.from.length),
      JSON.stringify(plan.imageEdits)
    );
    applyRename(root, plan);
    const moved = entriesOf('blog').find((e: any) => e.id === 'the-cost-of-a-thousand-images');
    check('blog: the moved entry is where it says', !!moved);
    const target = path.resolve(root, path.dirname(moved.file), moved.data.heroImage || '');
    check('blog: and its image resolves to a real file', fs.existsSync(target), target);
  });

  test('ids that no rename can change', () => {
    const plan = planRename(root, collections, { collection: 'changelog', from: '2026-07-30', to: 'anything' });
    check('changelog: says the id is generated', plan.move.kind === 'generated');
    check('changelog: and explains why', typeof plan.move.note === 'string');
  });

  test('a rename that would collide', () => {
    let threw: string | null = null;
    try {
      planRename(root, collections, { collection: 'authors', from: 'toshi-nakamura', to: 'marisol-vega' });
    } catch (err: any) {
      threw = err.message;
    }
    check('a duplicate id is refused', !!threw && /already has/.test(threw), threw || 'no error');
  });

  test('the relative-path arithmetic itself', () => {
    check(
      'up one folder',
      rewriteRelative('../../../assets/images/x.png', 'src/content/blog/2025', 'src/content/blog') ===
        '../../assets/images/x.png'
    );
    check(
      'down two folders',
      rewriteRelative('../../assets/images/x.png', 'src/content/blog', 'src/content/blog/2026/spring') ===
        '../../../../assets/images/x.png'
    );
  });
});
