// @vitest-environment node
// The form the editor draws, checked against content that is known to be good.
// Ported from test/content-fields.js

import fs from 'fs';
import path from 'path';
import os from 'os';
import {
  readContentConfig,
  stopAllServices,
  validateEntry,
  type ContentCollection,
} from '../../electron/content/contentConfig.ts';
import { listEntries } from '../../electron/content/contentEntries.ts';
import {
  collectionFields,
  describeField,
  fieldIssue,
  editsBetween,
  memberFor,
  hintFor,
  type ContentField,
  type JsonSchemaNode,
} from '../../src/schema/contentSchema.ts';
import { record, list } from '../content/unknownAccess.ts';

const DEFAULT_FIXTURE = path.join(os.homedir(), 'Downloads', 'awesome-client-main');
const source = path.resolve(process.env.ATOMCRAFTER_CONTENT_FIXTURE || DEFAULT_FIXTURE);
const hasFixture = fs.existsSync(path.join(source, 'src', 'content.config.ts'));

if (!hasFixture) console.log(`content-fields: skipped (no project at ${source})`);

// A collection's manifest `schema` is `unknown` at this boundary too.
function asSchemaNode(value: unknown): JsonSchemaNode | null {
  if (typeof value !== 'object') return null;
  if (value === null) return null;
  return value as JsonSchemaNode;
}

const isPlainObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

describe.skipIf(!hasFixture)('content-fields — the form the editor draws', () => {
  let config: Awaited<ReturnType<typeof readContentConfig>>;

  beforeAll(async () => {
    config = await readContentConfig(source, { force: true });
    if (config.error) throw new Error(`content-fields: could not read the config — ${config.error}`);
  });

  afterAll(() => {
    stopAllServices();
  });

  const walk = (field: ContentField, value: unknown, at: string, report: (message: string) => void) => {
    if (value === undefined || value === null) return;
    const issue = fieldIssue(field, value);
    if (issue) report(`${at}: ${issue} (value ${JSON.stringify(value)?.slice(0, 60)})`);
    if (field.control === 'object' && isPlainObject(value)) {
      for (const child of field.fields || []) walk(child, child.key ? value[child.key] : undefined, `${at}.${child.key}`, report);
    } else if (field.control === 'list' && Array.isArray(value)) {
      value.forEach((item, i) => walk(field.item || { key: null, label: null, control: 'unknown', required: false, nullable: false, description: null, constraints: {}, transform: false, coerced: false }, item, `${at}[${i}]`, report));
    } else if (field.control === 'record' && isPlainObject(value)) {
      for (const [key, item] of Object.entries(value)) walk(field.value || { key: null, label: null, control: 'unknown', required: false, nullable: false, description: null, constraints: {}, transform: false, coerced: false }, item, `${at}.${key}`, report);
    } else if (field.control === 'union' && isPlainObject(value)) {
      const member = memberFor(field, value);
      for (const child of member?.fields || []) walk(child, child.key ? value[child.key] : undefined, `${at}.${child.key}`, report);
    }
  };

  test('every editable collection has fields, and valid content reads as valid', () => {
    const controls = new Set<string>();

    for (const collection of config.collections) {
      const listed = listEntries(source, collection);
      if (listed.readOnly) continue;
      const shape = collectionFields(asSchemaNode(collection.schema));

      if (collection.freeform) {
        expect(shape.freeform === true, `${collection.name}: freeform`).toBe(true);
        continue;
      }

      const fields = shape.union ? (shape.union.members || []).flatMap((m) => m.fields) : shape.fields;
      expect(fields.length > 0, `${collection.name}: has fields`).toBe(true);
      for (const field of fields) {
        controls.add(field.control);
        expect(field.control !== 'unknown', [`${collection.name}.${field.key}: has a control`, field.control].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
        expect(!!field.label, `${collection.name}.${field.key}: has a label`).toBe(true);
      }

      for (const entry of listed.entries) {
        const complaints: string[] = [];
        const report = (message: string) => complaints.push(message);
        if (shape.union) {
          const member = memberFor(shape.union, entry.data);
          for (const field of member?.fields || []) {
            walk(field, field.key ? record(entry.data)[field.key] : undefined, `${field.key}`, report);
          }
        } else {
          for (const field of shape.fields) walk(field, field.key ? record(entry.data)[field.key] : undefined, String(field.key), report);
        }
        expect(complaints.length === 0, [`${collection.name}/${entry.id}: valid content reads as valid`, complaints.slice(0, 3).join('\n    ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      }
    }

    for (const control of ['text', 'longtext', 'number', 'boolean', 'enum', 'date', 'image', 'reference', 'references', 'tags', 'object', 'list', 'union', 'record', 'url']) {
      expect(controls.has(control), [`the ${control} control is used by this project`, [...controls].join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
  });

  test('editing nothing writes nothing', () => {
    for (const collection of config.collections) {
      const listed = listEntries(source, collection);
      if (listed.readOnly || !listed.entries.length) continue;
      const entry = listed.entries[0];
      if (!entry) continue;
      expect(editsBetween(entry.data, entry.data).length === 0, `${collection.name}: an untouched entry produces no edits`).toBe(true);
      expect(editsBetween(entry.data, JSON.parse(JSON.stringify(entry.data))).length === 0, `${collection.name}: a copy produces no edits either`).toBe(true);
    }
  });

  test('the zod round trip agrees with the form: what the fixture holds parses', async () => {
    const blog = config.collections.find((c) => c.name === 'blog');
    if (!blog) throw new Error('blog collection not found');
    const entry = listEntries(source, blog).entries[0];
    if (!entry) throw new Error('blog: no entries');
    const result = await validateEntry(source, { collection: 'blog', data: entry.data });
    expect((result.issues || []).length === 0, ['a real entry parses against its real schema', JSON.stringify(result.issues)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const broken = await validateEntry(source, { collection: 'blog', data: { ...record(entry.data), category: 'nope' } });
    expect((broken.issues || []).some((i) => list(record(i).path)[0] === 'category'), 'and a broken one does not').toBe(true);
  });

  test('the rules no single field can check, landing on the field they belong to', async () => {
    const jobsCollection = config.collections.find((c: ContentCollection) => c.name === 'jobs');
    if (!jobsCollection) throw new Error('jobs collection not found');
    const jobs = listEntries(source, jobsCollection).entries[0];
    if (!jobs) throw new Error('jobs: no entries');
    const jobsData = record(jobs.data);
    const closes = await validateEntry(source, {
      collection: 'jobs',
      data: { ...jobsData, closesAt: '2020-01-01' },
    });
    expect((closes.issues || []).some((i) => list(record(i).path).join('.') === 'closesAt'), ['a closing date before the posting date is caught', JSON.stringify(closes.issues)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const salaryData = record(jobsData.salary);
    const salary = await validateEntry(source, {
      collection: 'jobs',
      data: { ...jobsData, salary: { ...salaryData, max: Number(salaryData.min) - 10 } },
    });
    expect((salary.issues || []).some((i) => list(record(i).path).join('.') === 'salary.max'), ['a maximum salary below the minimum is caught, on salary.max', JSON.stringify(salary.issues)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const firstIssue = record((salary.issues || [])[0]);
    expect(String(firstIssue.message).length > 10 && !/zod/i.test(String(firstIssue.message || '')), 'and the message is the project\'s own words').toBe(true);
  });

  test('a hint is what the user reads instead of the schema', () => {
    const settings = config.collections.find((c) => c.name === 'siteSettings');
    if (!settings) throw new Error('siteSettings collection not found');
    const settingsUnion = collectionFields(asSchemaNode(settings.schema)).union;
    const brand = settingsUnion?.members?.[0];
    if (!brand) throw new Error('siteSettings: no union members');
    const theme = brand.fields.find((f) => f.key === 'themeColor');
    if (!theme) throw new Error('siteSettings: no themeColor field');
    expect(/hex colour/.test(hintFor(theme) || ''), ['a regex becomes a sentence', hintFor(theme)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const field = describeField({ type: 'string', pattern: '^[a-z0-9-]+$' }, 'slug', {});
    expect(/lowercase/.test(hintFor(field) || ''), ['and an unknown one still says something', hintFor(field)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const products = config.collections.find((c) => c.name === 'products');
    if (!products) throw new Error('products collection not found');
    const variants = collectionFields(asSchemaNode(products.schema)).fields.find((f) => f.key === 'variants');
    const sku = variants?.item?.fields?.find((f) => f.key === 'sku');
    if (!sku) throw new Error('products: no variants.sku field');
    expect(/BCN-STD/.test(hintFor(sku) || ''), ['a sku pattern reads as an example', hintFor(sku)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
