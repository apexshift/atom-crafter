// @vitest-environment node
// What a save must not do to a file.
// Ported from test/content-entries.js

import fs from 'fs';
import path from 'path';
import os from 'os';
import { readContentConfig, stopAllServices, type ContentCollection } from '../../electron/content/contentConfig.ts';
import { listEntries, writeEntry, type ContentEntry, type EntryEdit, type ListEntriesResult } from '../../electron/content/contentEntries.ts';
import * as jsonFormat from '../../electron/formats/json.ts';
import * as yamlFormat from '../../electron/formats/yaml.ts';
import * as tomlFormat from '../../electron/formats/toml.ts';
import * as csvFormat from '../../electron/formats/csv.ts';
import * as ndjsonFormat from '../../electron/formats/ndjson.ts';
import * as frontmatterFormat from '../../electron/formats/frontmatter.ts';
import { record, list } from './unknownAccess.ts';

const formats = {
  json: jsonFormat,
  yaml: yamlFormat,
  toml: tomlFormat,
  csv: csvFormat,
  ndjson: ndjsonFormat,
  frontmatter: frontmatterFormat,
};

const DEFAULT_FIXTURE = path.join(os.homedir(), 'Downloads', 'awesome-client-main');
const source = path.resolve(process.env.ATOMCRAFTER_CONTENT_FIXTURE || DEFAULT_FIXTURE);
const hasFixture = fs.existsSync(path.join(source, 'src', 'content.config.ts'));

if (!hasFixture) console.log(`content-entries: skipped (no project at ${source})`);

function changedLines(a: string, b: string) {
  const A = a.split('\n');
  const B = b.split('\n');
  const n = A.length;
  const m = B.length;
  const t = new Int32Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      t[i * (m + 1) + j] =
        A[i] === B[j]
          ? t[(i + 1) * (m + 1) + j + 1] + 1
          : Math.max(t[(i + 1) * (m + 1) + j], t[i * (m + 1) + j + 1]);
    }
  }
  return n - t[0] + (m - t[0]);
}

const read = (root: string, rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

describe.skipIf(!hasFixture)('content-entries — what a save must not do to a file', () => {
  let config: Awaited<ReturnType<typeof readContentConfig>>;
  let root: string;
  let by: Record<string, ContentCollection>;

  beforeAll(async () => {
    config = await readContentConfig(source, { force: true });
    if (config.error) throw new Error(`content-entries: could not read the config — ${config.error}`);
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-content-'));
    fs.cpSync(path.join(source, 'src'), path.join(root, 'src'), { recursive: true });
    by = Object.fromEntries(config.collections.map((c) => [c.name, c]));
  });

  afterAll(() => {
    if (root) fs.rmSync(root, { recursive: true, force: true });
    stopAllServices();
  });

  const entriesOf = (name: string): ListEntriesResult => listEntries(root, by[name]);

  const edit = (
    name: string,
    pick: number | ((e: ContentEntry) => boolean),
    edits: EntryEdit[],
    options?: { body?: string }
  ) => {
    const listed = entriesOf(name);
    const entry = typeof pick === 'function' ? listed.entries.find(pick) : listed.entries[pick];
    if (!entry) throw new Error(`${name}: no entry to edit`);
    const before = read(root, entry.file);
    writeEntry(root, entry, edits, options);
    return { entry, before, after: read(root, entry.file), listed };
  };

  test('every editable collection survives an edit and still parses', () => {
    for (const collection of config.collections) {
      const listed = entriesOf(collection.name);
      if (listed.readOnly) {
        expect(listed.entries.length === 0, `${collection.name}: read-only`).toBe(true);
        expect(typeof listed.reason === 'string' && listed.reason.length > 20, `${collection.name}: says why`).toBe(true);
        continue;
      }
      expect(listed.entries.length > 0, `${collection.name}: has entries`).toBe(true);
      expect(listed.entries.every((e) => e.id && e.file), `${collection.name}: every entry has an id and a file`).toBe(true);
    }
  });

  test('one field on one markdown post: one line, and the body is untouched', () => {
    const { entry, before, after } = edit('blog', (e) => e.id === 'schema-design-for-editors', [
      { path: ['title'], value: 'Schema design for editors, revised' },
    ]);
    expect(changedLines(before, after) === 2, ['blog: a one-field edit is a one-line diff', `${changedLines(before, after)} lines`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(formats.frontmatter.parse(before).body === formats.frontmatter.parse(after).body, 'blog: the body is byte-identical').toBe(true);
    expect(String(record(formats.frontmatter.parse(after).data).title).endsWith('revised'), 'blog: the value changed').toBe(true);
    expect(!/^draft:/m.test(after) || /^draft:/m.test(before), ['blog: no defaults were written', 'a key that was not in the file appeared in it'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(entry.id === 'schema-design-for-editors', 'blog: id unchanged by a field edit').toBe(true);
  });

  test('an MDX body holds imports and JSX. Nothing may touch it', () => {
    const { before, after } = edit('caseStudies', 0, [{ path: ['client'], value: 'atlas' }]);
    expect(formats.frontmatter.parse(before).body === formats.frontmatter.parse(after).body, 'caseStudies: the MDX body survives').toBe(true);
  });

  test('deleting a field removes it and nothing else', () => {
    const listed = entriesOf('blog');
    const entry = listed.entries.find((e) => record(e.data).readingTime !== undefined);
    if (!entry) throw new Error('blog: no entry with readingTime');
    const before = read(root, entry.file);
    writeEntry(root, entry, [{ path: ['readingTime'], value: undefined }]);
    const after = read(root, entry.file);
    expect(changedLines(before, after) === 1, ['blog: deleting a field is a one-line diff', `${changedLines(before, after)} lines`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const afterData = record(formats.frontmatter.parseData(after));
    expect(afterData.readingTime === undefined, 'blog: the field is gone').toBe(true);
    expect(afterData.title !== undefined, 'blog: its neighbours are not').toBe(true);
  });

  test('a JSON array of records: one record edited, the file otherwise identical', () => {
    const { before, after } = edit('authors', (e) => e.id === 'toshi-nakamura', [
      { path: ['role'], value: 'Principal Developer Advocate' },
    ]);
    expect(changedLines(before, after) === 2, ['authors: one line', `${changedLines(before, after)} lines`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const row = record(list(formats.json.parseData(after))[2]);
    expect(String(row.role).startsWith('Principal'), 'authors: still valid JSON').toBe(true);
  });

  test('a JSON object keyed by id, with a $schema key Astro ignores and an editor must not eat', () => {
    const { before, after } = edit('clients', (e) => e.id === 'helios', [
      { path: ['employees'], value: 1200 },
    ]);
    expect(changedLines(before, after) === 2, ['clients: one line', `${changedLines(before, after)} lines`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const data = record(formats.json.parseData(after));
    const beforeData = record(formats.json.parseData(before));
    expect(record(data.helios).employees === 1200, 'clients: keyed record patched in place').toBe(true);
    expect(JSON.stringify(data.northwind) === JSON.stringify(beforeData.northwind), 'clients: sibling records untouched').toBe(true);
    expect(before.includes('$schema') === after.includes('$schema'), 'clients: $schema kept').toBe(true);
  });

  test('nested objects inside a keyed record', () => {
    const { after } = edit('products', (e) => e.id === 'beacon', [
      { path: ['pricing', 'currency'], value: 'EUR' },
    ]);
    const data = record(formats.json.parseData(after));
    expect(record(record(data.beacon).pricing).currency === 'EUR', 'products: nested field patched').toBe(true);
  });

  test('YAML with comments and block scalars', () => {
    const { before, after } = edit('team', 0, [{ path: ['title'], value: 'Head of Everything' }]);
    expect(changedLines(before, after) === 2, ['team: one line', `${changedLines(before, after)} lines`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((before.match(/^\s*#/gm) || []).length === (after.match(/^\s*#/gm) || []).length, 'team: comments survive').toBe(true);
  });

  test('the grouped YAML: the record is nested two levels down inside its category', () => {
    const { entry, before, after } = edit('faqs', (e) => e.id === 'billing-refunds', [
      { path: ['popularity'], value: 71 },
    ]);
    expect(changedLines(before, after) === 2, ['faqs: patched in place', `${changedLines(before, after)} lines`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(entry.locator.join('.') === 'categories.0.questions.1', 'faqs: found inside its category').toBe(true);
    const categories = list(record(formats.yaml.parseData(after)).categories);
    const questions = list(record(categories[0]).questions);
    expect(record(questions[1]).popularity === 71, 'faqs: the right question changed').toBe(true);
    expect((before.match(/: [|>]/g) || []).length === (after.match(/: [|>]/g) || []).length, 'faqs: block scalars survive').toBe(true);
    expect(entriesOf('faqs').parsed === true, 'faqs: the parser is declared').toBe(true);
  });

  test('a value that would break the file if it were written unquoted', () => {
    const { after } = edit('faqs', (e) => e.id === 'billing-cycle', [
      { path: ['question'], value: 'What happens when draft: true?' },
    ]);
    const parsed = formats.yaml.parseData(after);
    expect(!!parsed, ['faqs: a colon in a value is quoted', 'the file no longer parses'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const categories = list(record(parsed).categories);
    const questions = list(record(categories[0]).questions);
    expect(record(questions[0]).question === 'What happens when draft: true?', 'faqs: and the value is intact').toBe(true);
  });

  test('CSV: strings on disk, column order and quoting preserved', () => {
    const { before, after } = edit('testimonials', (e) => e.id === 'tst-002', [
      { path: ['featured'], value: 'false' },
    ]);
    expect(changedLines(before, after) === 2, ['testimonials: one row', `${changedLines(before, after)} lines`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(before.split('\n')[0] === after.split('\n')[0], 'testimonials: header untouched').toBe(true);
    expect((before.match(/^#/gm) || []).length === (after.match(/^#/gm) || []).length, 'testimonials: comment lines kept').toBe(true);
    const rows = formats.csv.parseData(after);
    expect(rows[1]?.featured === 'false', 'testimonials: the value is a string').toBe(true);
    expect((before.match(/"/g) || []).length === (after.match(/"/g) || []).length, 'testimonials: quoted cells stay quoted').toBe(true);
  });

  test('NDJSON: every other line byte-identical', () => {
    const { before, after } = edit('jobs', (e) => e.id === 'design-systems-2026', [
      { path: ['open'], value: false },
    ]);
    const a = before.split('\n');
    const b = after.split('\n');
    expect(a.length === b.length, 'jobs: same number of lines').toBe(true);
    expect(a.filter((line, i) => line !== b[i]).length === 1, 'jobs: exactly one line differs').toBe(true);
    expect(b[1]?.startsWith('{') && b[1]?.endsWith('}'), 'jobs: the record is on one line').toBe(true);
    expect(record(list(formats.ndjson.parseData(after))[1]).open === false, 'jobs: the value changed').toBe(true);
  });

  test('TOML: inline tables stay inline, sub-tables stay sub-tables', () => {
    const { before, after } = edit('pricingPlans', (e) => e.id === 'team', [
      { path: ['limits', 'projects'], value: 25 },
    ]);
    expect(changedLines(before, after) === 2, ['pricingPlans: one line', `${changedLines(before, after)} lines`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/limits = \{ projects = 25,/.test(after), 'pricingPlans: the inline table is still inline').toBe(true);
    expect(after.includes('[team.addOns.extraSeats]'), 'pricingPlans: sub-tables kept').toBe(true);
    expect(after.startsWith('#'), 'pricingPlans: the file comment kept').toBe(true);
    const team = record(record(formats.toml.parseData(after)).team);
    expect(record(team.limits).projects === 25, 'pricingPlans: value parsed back').toBe(true);
  });

  test('a landing page is JSON with a block union in it', () => {
    const listed = entriesOf('landingPages');
    const entry = listed.entries.find((e) => e.id === 'home');
    if (!entry) throw new Error('landingPages: no home entry');
    const before = read(root, entry.file);
    const blocks = list(record(entry.data).blocks);
    writeEntry(root, entry, [{ path: ['blocks'], value: [blocks[1], blocks[0], ...blocks.slice(2)] }]);
    const after = read(root, entry.file);
    const data = record(formats.json.parseData(after));
    const afterBlocks = list(data.blocks);
    expect(record(afterBlocks[0]).type === record(blocks[1]).type && record(afterBlocks[1]).type === record(blocks[0]).type, 'landingPages: blocks reordered').toBe(true);
    expect(data.title === record(entry.data).title && afterBlocks.length === blocks.length, 'landingPages: nothing else moved').toBe(true);
    expect(changedLines(before, after) > 0, 'landingPages: still one file').toBe(true);
  });

  test('a collection with no schema at all: unknown keys are just data', () => {
    const { after } = edit('legal', (e) => e.id === 'privacy', [{ path: ['title'], value: 'Privacy notice' }]);
    const data = record(formats.frontmatter.parseData(after));
    expect(data.title === 'Privacy notice', 'legal: edited without a schema').toBe(true);
    expect(Object.keys(data).length > 1, 'legal: its other keys survive').toBe(true);
  });

  test('looseObject: a field nobody declared has to still be there afterwards', () => {
    const listed = entriesOf('notes');
    const entry = listed.entries.find((e) => record(e.data).customFieldNobodyPlanned !== undefined);
    expect(!!entry, 'notes: the undeclared field is visible').toBe(true);
    if (entry) {
      const before = read(root, entry.file);
      writeEntry(root, entry, [{ path: ['title'], value: 'Editor retro, revised' }]);
      const after = read(root, entry.file);
      const data = record(formats.frontmatter.parseData(after));
      expect(data.customFieldNobodyPlanned !== undefined, 'notes: the undeclared field survives a save').toBe(true);
      expect(changedLines(before, after) === 2, ['notes: one line', `${changedLines(before, after)} lines`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
  });

  test('ids: what they come from, and what changes them', () => {
    const changelog = entriesOf('changelog');
    expect(changelog.idsAreGuesses === true, 'changelog: ids are flagged as guesses').toBe(true);
    expect(typeof changelog.idNote === 'string', 'changelog: and it says why').toBe(true);
    const blog = entriesOf('blog');
    expect(blog.entries.some((e) => e.id.includes('/')), 'blog: ids carry folders').toBe(true);
    const docs = entriesOf('docs');
    expect(docs.entries.some((e) => e.id === 'collections/loaders'), 'docs: nested ids').toBe(true);
  });
});
