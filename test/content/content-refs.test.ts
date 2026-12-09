// @vitest-environment node
// Renaming an entry, and the pointers that have to move with it.
// Ported from test/content-refs.js

import fs from 'fs';
import path from 'path';
import os from 'os';
import { readContentConfig, stopAllServices, type ContentCollection } from '../../electron-main/content/contentConfig.ts';
import { listEntries } from '../../electron-main/content/contentEntries.ts';
import { planRename, applyRename, rewriteRelative, type RenameMove } from '../../electron-main/content/contentRefs.ts';
import * as frontmatter from '../../engine/formats/frontmatter.ts';
import * as jsonFormat from '../../engine/formats/json.ts';
import { record, list } from './unknownAccess.ts';

const DEFAULT_FIXTURE = path.join(os.homedir(), 'Downloads', 'awesome-client-main');
const source = path.resolve(process.env.ATOMCRAFTER_CONTENT_FIXTURE || DEFAULT_FIXTURE);
const hasFixture = fs.existsSync(path.join(source, 'src', 'content.config.ts'));

if (!hasFixture) console.log(`content-refs: skipped (no project at ${source})`);

function valueAt(data: unknown, at: Array<string | number>): unknown {
  let node: unknown = data;
  for (const key of at) {
    if (node == null) return node;
    node = typeof key === 'number' ? list(node)[key] : record(node)[key];
  }
  return node;
}

function moveIsKind<K extends RenameMove['kind']>(
  move: RenameMove,
  kind: K
): move is Extract<RenameMove, { kind: K }> {
  return move.kind === kind;
}

describe.skipIf(!hasFixture)('content-refs — renaming an entry and the pointers that move with it', () => {
  let collections: ContentCollection[];
  let by: Record<string, ContentCollection>;
  let root: string;

  beforeAll(async () => {
    const config = await readContentConfig(source, { force: true });
    if (config.error) throw new Error(`content-refs: could not read the config — ${config.error}`);
    collections = config.collections;
    by = Object.fromEntries(collections.map((c) => [c.name, c]));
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
    expect(moveIsKind(plan.move, 'field'), 'authors: the id is a field in the data file').toBe(true);
    expect(plan.pointers.length >= 5, ['authors: pointers found', `${plan.pointers.length} found`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(new Set(plan.pointers.map((p) => p.collection)).size >= 3, ['authors: across more than one collection', [...new Set(plan.pointers.map((p) => p.collection))].join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(plan.pointers.some((p) => p.path.length === 2 && p.path[0] === 'contributors'), 'authors: an array reference is found by position').toBe(true);

    const before = plan.pointers.map((p) => ({ ...p }));
    applyRename(root, plan);

    expect(entriesOf('authors').some((e) => e.id === 'avery-chen-jones'), 'authors: the entry itself is renamed').toBe(true);
    expect(!entriesOf('authors').some((e) => e.id === 'avery-chen'), 'authors: and the old id is gone').toBe(true);
    let rewritten = 0;
    for (const pointer of before) {
      const data = frontmatter.parseData(read(pointer.file)) ?? jsonFormat.parseData(read(pointer.file));
      const value = valueAt(data, pointer.path);
      if (value === 'avery-chen-jones') rewritten++;
    }
    expect(rewritten === before.length, ['authors: every pointer rewritten', `${rewritten}/${before.length}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const stillPointsAtOld = planRename(root, collections, { collection: 'authors', from: 'avery-chen-jones', to: 'x' }).pointers.some((p) => {
      const data = frontmatter.parseData(read(p.file)) ?? jsonFormat.parseData(read(p.file));
      return valueAt(data, p.path) === 'avery-chen';
    });
    expect(!stillPointsAtOld, 'authors: nothing still points at the old id').toBe(true);
  });

  test('a keyed record: the key is the id', () => {
    const plan = planRename(root, collections, { collection: 'clients', from: 'helios', to: 'helios-energy' });
    expect(moveIsKind(plan.move, 'key'), 'clients: the key is the id').toBe(true);
    const before = read('src/data/clients.json');
    applyRename(root, plan);
    const after = read('src/data/clients.json');
    const data = record(jsonFormat.parseData(after));
    expect(Object.keys(data)[1] === 'helios-energy', ['clients: renamed in place', Object.keys(data).join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(JSON.stringify(data['helios-energy']) === JSON.stringify(record(jsonFormat.parseData(before)).helios), 'clients: its record is untouched').toBe(true);
    expect(before.split('\n').filter((line, i) => line !== after.split('\n')[i]).length === 1, 'clients: one line changed').toBe(true);
  });

  test('a file per entry: the path is the id', () => {
    const plan = planRename(root, collections, {
      collection: 'blog',
      from: 'schema-design-for-editors',
      to: 'designing-schemas-for-editors',
    });
    if (!moveIsKind(plan.move, 'file')) throw new Error('blog: expected a file move');
    expect(plan.move.to.endsWith('designing-schemas-for-editors.md'), 'blog: it moves to a matching filename').toBe(true);
    applyRename(root, plan);
    expect(fs.existsSync(path.join(root, plan.move.to)), 'blog: the file moved').toBe(true);
    expect(!fs.existsSync(path.join(root, plan.move.from)), 'blog: nothing left behind').toBe(true);
    expect(!entriesOf('blog').some((e) => list(record(e.data).relatedPosts).includes('schema-design-for-editors')), 'blog: relatedPosts elsewhere follow it').toBe(true);
  });

  test('moving between folders rewrites what images point at', () => {
    const plan = planRename(root, collections, {
      collection: 'blog',
      from: '2025/the-cost-of-a-thousand-images',
      to: 'the-cost-of-a-thousand-images',
    });
    if (!moveIsKind(plan.move, 'file')) throw new Error('blog: expected a file move');
    expect(plan.imageEdits.length > 0, ['blog: images are rewritten for the new depth', 'nothing to rewrite'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(plan.imageEdits.every((edit) => edit.value.length < edit.from.length), ['blog: one folder up means one ../ fewer', JSON.stringify(plan.imageEdits)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    applyRename(root, plan);
    const moved = entriesOf('blog').find((e) => e.id === 'the-cost-of-a-thousand-images');
    if (!moved) throw new Error('blog: the moved entry is where it says');
    const target = path.resolve(root, path.dirname(moved.file), String(record(moved.data).heroImage || ''));
    expect(fs.existsSync(target), ['blog: and its image resolves to a real file', target].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('ids that no rename can change', () => {
    const plan = planRename(root, collections, { collection: 'changelog', from: '2026-07-30', to: 'anything' });
    if (!moveIsKind(plan.move, 'generated')) throw new Error('changelog: expected a generated id');
    expect(typeof plan.move.note === 'string', 'changelog: and explains why').toBe(true);
  });

  test('a rename that would collide', () => {
    let threw: string | null = null;
    try {
      planRename(root, collections, { collection: 'authors', from: 'toshi-nakamura', to: 'marisol-vega' });
    } catch (err) {
      threw = err instanceof Error ? err.message : String(err);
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

describe('content-refs — moving an entry file', () => {
  const temps: string[] = [];

  afterEach(() => {
    for (const dir of temps) fs.rmSync(dir, { recursive: true, force: true });
    temps.length = 0;
  });

  function tempDir(prefix: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    temps.push(dir);
    return dir;
  }

  function filePlan(from: string, to: string) {
    return {
      collection: 'blog',
      from: 'old',
      to: 'new',
      entry: {
        id: 'old',
        file: from,
        format: 'md',
        locator: [],
        data: {},
        title: 'Old',
      },
      move: { kind: 'file' as const, from, to },
      pointers: [],
      imageEdits: [],
    };
  }

  test('the file bytes move and a path outside the project is refused', () => {
    const root = tempDir('content-refs-');
    const outside = tempDir('content-refs-out-');
    const from = 'src/content/blog/old.md';
    const to = 'src/content/notes/new.md';
    fs.mkdirSync(path.dirname(path.join(root, from)), { recursive: true });
    fs.writeFileSync(path.join(root, from), 'hello\n');

    applyRename(root, filePlan(from, to));

    expect(fs.readFileSync(path.join(root, to), 'utf8')).toBe('hello\n');
    expect(fs.existsSync(path.join(root, from))).toBe(false);

    fs.mkdirSync(path.dirname(path.join(root, from)), { recursive: true });
    fs.writeFileSync(path.join(root, from), 'stay\n');
    expect(() => applyRename(root, filePlan(from, path.join(outside, 'stolen.md')))).toThrow(/outside the project/);
    expect(fs.readFileSync(path.join(root, from), 'utf8')).toBe('stay\n');
    expect(fs.existsSync(path.join(outside, 'stolen.md'))).toBe(false);
  });
});
