// @vitest-environment node
// The form the editor draws, checked against content that is known to be good.
// Ported from test/content-fields.js

import fs from 'fs';
import path from 'path';
import os from 'os';
import { createRequire } from 'module';
import { fileURLToPath, pathToFileURL } from 'url';

const require = createRequire(import.meta.url);
const { readContentConfig, stopAllServices, validateEntry } = require('../electron/contentConfig.js') as {
  readContentConfig: (projectPath: string, options?: { force?: boolean }) => Promise<any>;
  stopAllServices: () => void;
  validateEntry: (projectPath: string, spec: any) => Promise<any>;
};
const { listEntries } = require('../electron/contentEntries.js') as {
  listEntries: (root: string, collection: any) => any;
};

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? ` — ${detail}` : ''}`).toBe(true);

const DEFAULT_FIXTURE = path.join(os.homedir(), 'Downloads', 'awesome-client-main');
const source = path.resolve(process.env.STACKI_CONTENT_FIXTURE || DEFAULT_FIXTURE);
const hasFixture = fs.existsSync(path.join(source, 'src', 'content.config.ts'));
const __dirname = path.dirname(fileURLToPath(import.meta.url));

if (!hasFixture) console.log(`content-fields: skipped (no project at ${source})`);

const isPlainObject = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v);

describe.skipIf(!hasFixture)('content-fields — the form the editor draws', () => {
  let collectionFields: any;
  let describeField: any;
  let fieldIssue: any;
  let editsBetween: any;
  let memberFor: any;
  let hintFor: any;
  let config: any;

  beforeAll(async () => {
    const schema = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'contentSchema.js')).href);
    collectionFields = schema.collectionFields;
    describeField = schema.describeField;
    fieldIssue = schema.fieldIssue;
    editsBetween = schema.editsBetween;
    memberFor = schema.memberFor;
    hintFor = schema.hintFor;

    config = await readContentConfig(source, { force: true });
    if (config.error) throw new Error(`content-fields: could not read the config — ${config.error}`);
  });

  afterAll(() => {
    stopAllServices();
  });

  const walk = (field: any, value: any, at: string, report: (message: string) => void) => {
    if (value === undefined || value === null) return;
    const issue = fieldIssue(field, value);
    if (issue) report(`${at}: ${issue} (value ${JSON.stringify(value)?.slice(0, 60)})`);
    if (field.control === 'object' && isPlainObject(value)) {
      for (const child of field.fields || []) walk(child, value[child.key], `${at}.${child.key}`, report);
    } else if (field.control === 'list' && Array.isArray(value)) {
      value.forEach((item, i) => walk(field.item || {}, item, `${at}[${i}]`, report));
    } else if (field.control === 'record' && isPlainObject(value)) {
      for (const [key, item] of Object.entries(value as Record<string, unknown>)) walk(field.value || {}, item, `${at}.${key}`, report);
    } else if (field.control === 'union' && isPlainObject(value)) {
      const member = memberFor(field, value);
      for (const child of member?.fields || []) walk(child, value[child.key], `${at}.${child.key}`, report);
    }
  };

  test('every editable collection has fields, and valid content reads as valid', () => {
    const controls = new Set<string>();

    for (const collection of config.collections) {
      const listed = listEntries(source, collection);
      if (listed.readOnly) continue;
      const shape = collectionFields(collection.schema);

      if (collection.freeform) {
        check(`${collection.name}: freeform`, shape.freeform === true);
        continue;
      }

      const fields = shape.union ? shape.union.members.flatMap((m: any) => m.fields) : shape.fields;
      check(`${collection.name}: has fields`, fields.length > 0);
      for (const field of fields) {
        controls.add(field.control);
        check(`${collection.name}.${field.key}: has a control`, field.control !== 'unknown', field.control);
        check(`${collection.name}.${field.key}: has a label`, !!field.label);
      }

      for (const entry of listed.entries) {
        const complaints: string[] = [];
        const report = (message: string) => complaints.push(message);
        if (shape.union) {
          const member = memberFor(shape.union, entry.data);
          for (const field of member?.fields || []) {
            walk(field, entry.data[field.key], `${field.key}`, report);
          }
        } else {
          for (const field of shape.fields) walk(field, entry.data[field.key], field.key, report);
        }
        check(
          `${collection.name}/${entry.id}: valid content reads as valid`,
          complaints.length === 0,
          complaints.slice(0, 3).join('\n    ')
        );
      }
    }

    for (const control of ['text', 'longtext', 'number', 'boolean', 'enum', 'date', 'image', 'reference', 'references', 'tags', 'object', 'list', 'union', 'record', 'url']) {
      check(`the ${control} control is used by this project`, controls.has(control), [...controls].join(', '));
    }
  });

  test('editing nothing writes nothing', () => {
    for (const collection of config.collections) {
      const listed = listEntries(source, collection);
      if (listed.readOnly || !listed.entries.length) continue;
      const entry = listed.entries[0];
      check(`${collection.name}: an untouched entry produces no edits`, editsBetween(entry.data, entry.data).length === 0);
      check(
        `${collection.name}: a copy produces no edits either`,
        editsBetween(entry.data, JSON.parse(JSON.stringify(entry.data))).length === 0
      );
    }
  });

  test('the zod round trip agrees with the form: what the fixture holds parses', async () => {
    const blog = config.collections.find((c: any) => c.name === 'blog');
    const entry = listEntries(source, blog).entries[0];
    const result = await validateEntry(source, { collection: 'blog', data: entry.data });
    check('a real entry parses against its real schema', (result.issues || []).length === 0, JSON.stringify(result.issues));
    const broken = await validateEntry(source, { collection: 'blog', data: { ...entry.data, category: 'nope' } });
    check('and a broken one does not', (broken.issues || []).some((i: any) => i.path[0] === 'category'));
  });

  test('the rules no single field can check, landing on the field they belong to', async () => {
    const jobs = listEntries(source, config.collections.find((c: any) => c.name === 'jobs')).entries[0];
    const closes = await validateEntry(source, {
      collection: 'jobs',
      data: { ...jobs.data, closesAt: '2020-01-01' },
    });
    check(
      'a closing date before the posting date is caught',
      (closes.issues || []).some((i: any) => i.path.join('.') === 'closesAt'),
      JSON.stringify(closes.issues)
    );
    const salary = await validateEntry(source, {
      collection: 'jobs',
      data: { ...jobs.data, salary: { ...jobs.data.salary, max: jobs.data.salary.min - 10 } },
    });
    check(
      'a maximum salary below the minimum is caught, on salary.max',
      (salary.issues || []).some((i: any) => i.path.join('.') === 'salary.max'),
      JSON.stringify(salary.issues)
    );
    check(
      'and the message is the project\'s own words',
      (salary.issues || [])[0]?.message?.length > 10 && !/zod/i.test((salary.issues || [])[0]?.message || '')
    );
  });

  test('a hint is what the user reads instead of the schema', () => {
    const settings = config.collections.find((c: any) => c.name === 'siteSettings');
    const brand = collectionFields(settings.schema).union.members[0];
    const theme = brand.fields.find((f: any) => f.key === 'themeColor');
    check('a regex becomes a sentence', /hex colour/.test(hintFor(theme) || ''), hintFor(theme));
    const field = describeField({ type: 'string', pattern: '^[a-z0-9-]+$' }, 'slug', {});
    check('and an unknown one still says something', /lowercase/.test(hintFor(field) || ''), hintFor(field));
    const products = config.collections.find((c: any) => c.name === 'products');
    const sku = collectionFields(products.schema)
      .fields.find((f: any) => f.key === 'variants')
      .item.fields.find((f: any) => f.key === 'sku');
    check('a sku pattern reads as an example', /BCN-STD/.test(hintFor(sku) || ''), hintFor(sku));
  });
});
