// @vitest-environment node
// What the content-config reader has to get right, checked against a real Astro project.
// Ported from test/content-config.js

import fs from 'fs';
import path from 'path';
import os from 'os';
import { readContentConfig, stopAllServices, type ContentCollection } from '../../electron/content/contentConfig.ts';

const DEFAULT_FIXTURE = path.join(os.homedir(), 'Downloads', 'awesome-client-main');
const source = path.resolve(process.env.ATOMCRAFTER_CONTENT_FIXTURE || DEFAULT_FIXTURE);
const hasFixture = fs.existsSync(path.join(source, 'src', 'content.config.ts'));

if (!hasFixture) console.log(`content-config: skipped (no project at ${source})`);

// The manifest's `schema` field is `unknown` — it's whatever zod-to-json-schema
// produced for the project's real zod schemas, which this test walks by hand.
// This is the shape it actually walks; `[key: string]: unknown` lets it carry
// the astro*-flagged extensions without naming every one of them.
interface JsonSchema {
  $ref?: string;
  $defs?: Record<string, JsonSchema>;
  type?: string;
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  required?: string[];
  enum?: Array<string | number | boolean | null>;
  const?: string | number | boolean | null;
  default?: unknown;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  pattern?: string;
  additionalProperties?: boolean;
  oneOf?: JsonSchema[];
  anyOf?: JsonSchema[];
  [key: string]: unknown;
}

function asSchema(value: unknown): JsonSchema | null {
  if (typeof value !== 'object') return null;
  if (value === null) return null;
  return value as JsonSchema;
}

function propAt(schema: JsonSchema | null | undefined, dotted: string): JsonSchema | null {
  let node: JsonSchema | null = schema ?? null;
  for (const key of dotted.split('.')) {
    if (!node) return null;
    if (node.$ref) node = defOf(schema, node.$ref);
    if (node?.type === 'array') node = node.items ?? null;
    node = node?.properties?.[key] ?? null;
  }
  return node;
}

function defOf(root: JsonSchema | null | undefined, ref: string | undefined): JsonSchema | null {
  const name = String(ref ?? '').split('/').pop() ?? '';
  return root?.$defs?.[name] ?? null;
}

describe.skipIf(!hasFixture)('content-config — what the reader has to get right', () => {
  let result: Awaited<ReturnType<typeof readContentConfig>>;
  let by: Record<string, ContentCollection>;

  beforeAll(async () => {
    result = await readContentConfig(source, { force: true });
    if (result.error) throw new Error(`content-config: could not read the config — ${result.error}`);
    by = Object.fromEntries(result.collections.map((c) => [c.name, c]));
  });

  afterAll(() => {
    stopAllServices();
  });

  const has = (name: string) => {
    const c = by[name];
    if (!c) expect(c, `${name}: not in the manifest`).toBeTruthy();
    return c;
  };

  test('loader kinds decide what is editable at all', () => {
    for (const name of ['blog', 'docs', 'landingPages', 'apiEndpoints']) {
      const c = has(name);
      expect(c?.loader?.kind === 'glob', [`${name}: glob loader`, `got ${c?.loader?.kind}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(c?.editable === true, `${name}: editable`).toBe(true);
    }
    for (const name of ['authors', 'pricingPlans', 'testimonials', 'jobs']) {
      const c = has(name);
      expect(c?.loader?.kind === 'file', [`${name}: file loader`, `got ${c?.loader?.kind}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!!c?.loader?.file, `${name}: names its file`).toBe(true);
    }
    for (const name of ['events', 'releases', 'iconLibrary', 'announcements', 'buildInfo']) {
      const c = has(name);
      expect(c?.loader?.kind === 'custom', [`${name}: custom loader`, `got ${c?.loader?.kind}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(c?.editable === false, `${name}: read-only`).toBe(true);
    }
  });

  test('a parser reshapes the file, so the entry is not the record on disk', () => {
    expect(by.faqs?.loader?.parser === true, 'faqs: parser flagged').toBe(true);
    expect(by.testimonials?.loader?.parser === true, 'testimonials: parser flagged').toBe(true);
    expect(by.authors?.loader?.parser === false, 'authors: no parser').toBe(true);
  });

  test('bodies exist for markdown-ish globs and nothing else', () => {
    expect(by.blog?.hasBody === true, 'blog: has a body (brace pattern)').toBe(true);
    expect(by.tutorials?.hasBody === true, 'tutorials: has a body (.mdoc)').toBe(true);
    expect(by.landingPages?.hasBody === false, 'landingPages: no body (.json glob)').toBe(true);
    expect(by.authors?.hasBody === false, 'authors: no body (file loader)').toBe(true);
  });

  test('generateId means the id comes from the entry, not the path', () => {
    expect(by.blog?.idFromFile === true, 'blog: id from the file path').toBe(true);
    expect(by.changelog?.idFromFile === false, 'changelog: id is generated').toBe(true);
    expect(by.localized?.idFromFile === false, 'localized: id is generated').toBe(true);
  });

  test('no schema at all: every key is the user\'s', () => {
    expect(by.legal?.freeform === true && by.legal?.schema === null, 'legal: freeform').toBe(true);
  });

  test('cross-field rules, which no single field can enforce', () => {
    expect(by.recipes?.crossFieldChecks === true, 'recipes: cross-field checks').toBe(true);
    expect(by.jobs?.crossFieldChecks === true, 'jobs: cross-field checks').toBe(true);
    expect(by.blog?.crossFieldChecks === false, 'blog: no cross-field checks').toBe(true);
  });

  test('blog schema fields the editor has to read correctly', () => {
    const blog = asSchema(by.blog?.schema);
    expect(propAt(blog, 'title')?.minLength === 3 && propAt(blog, 'title')?.maxLength === 120, 'blog.title: length bounds').toBe(true);
    expect(propAt(blog, 'author')?.astroReference === 'authors', 'blog.author: reference to authors').toBe(true);
    expect(propAt(blog, 'contributors')?.items?.astroReference === 'authors' &&
        Array.isArray(propAt(blog, 'contributors')?.default), 'blog.contributors: array of references, default []').toBe(true);
    expect(propAt(blog, 'heroImage')?.astroImage === true, 'blog.heroImage: image').toBe(true);
    expect(propAt(blog, 'pubDate')?.astroDate === true, 'blog.pubDate: date').toBe(true);
    expect((blog?.required || []).includes('pubDate'), 'blog.pubDate: required').toBe(true);
    expect(!(blog?.required || []).includes('heroImage'), 'blog.heroImage: optional').toBe(true);
    expect(propAt(blog, 'draft')?.default === false, 'blog.draft: default false').toBe(true);
    expect((propAt(blog, 'category')?.enum || []).includes('engineering'), 'blog.category: enum').toBe(true);
    expect(propAt(blog, 'tags')?.minItems === 1 && propAt(blog, 'tags')?.maxItems === 8, 'blog.tags: item bounds').toBe(true);
    expect(propAt(blog, 'seo.ogImage')?.astroImage === true, 'blog.seo.ogImage: image, nested').toBe(true);
  });

  test('a value that is one thing on disk and another in the entry', () => {
    const featured = propAt(asSchema(by.testimonials?.schema), 'featured');
    expect(featured?.astroTransform === true, 'testimonials.featured: transform flagged').toBe(true);
    expect((featured?.enum || []).includes('true'), 'testimonials.featured: string on disk').toBe(true);
  });

  test('nullable is not optional: the key is required, the value may be null', () => {
    const docsUrl = propAt(asSchema(by.products?.schema), 'docsUrl');
    expect((docsUrl?.anyOf || []).some((s) => s.type === 'null'), ['products.docsUrl: nullable', JSON.stringify(docsUrl)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('discriminated unions, at entry level and inside an array', () => {
    const settings = asSchema(by.siteSettings?.schema);
    expect(Array.isArray(settings?.oneOf) && settings.oneOf.length === 5, 'siteSettings: union of kinds').toBe(true);
    expect(settings?.oneOf?.[0]?.properties?.kind?.const === 'brand', 'siteSettings: discriminator is a literal').toBe(true);
    const blocks = propAt(asSchema(by.landingPages?.schema), 'blocks');
    expect(blocks?.minItems === 1, 'landingPages.blocks: at least one').toBe(true);
    expect((blocks?.items?.oneOf || []).length === 12, 'landingPages.blocks: block union').toBe(true);
    expect((blocks?.items?.oneOf || []).some((b) =>
        Object.values(b.properties || {}).some((f) => f.astroImage === true)
      ), 'landingPages.blocks: a block can hold an image').toBe(true);
    expect((blocks?.items?.oneOf || []).some((b) =>
        Object.values(b.properties || {}).some(
          (f) => f.astroReference || f.items?.astroReference
        )
      ), 'landingPages.blocks: a block can hold a reference').toBe(true);
  });

  test('z.lazy(): the tree has to point at itself rather than unrolling forever', () => {
    const nav = asSchema(by.navigation?.schema);
    const items = nav?.properties?.items;
    expect(typeof items?.items?.$ref === 'string', 'navigation.items: recursive $ref').toBe(true);
    const navItem = defOf(nav, items?.items?.$ref);
    expect(navItem?.properties?.children?.items?.$ref === items?.items?.$ref, 'navigation: item children recurse').toBe(true);
    expect((navItem?.properties?.href?.anyOf || []).some((s) => s.type === 'null'), 'navigation: a section header has no href').toBe(true);
  });

  test('looseObject: fields nobody declared still exist and must survive a save', () => {
    const notes = asSchema(by.notes?.schema);
    expect(!!notes && notes.additionalProperties !== false, 'notes: extra keys allowed').toBe(true);
  });

  test('patterns reach the UI as patterns, so a field can say what it wants', () => {
    expect(String(propAt(asSchema(by.apiEndpoints?.schema), 'path')?.pattern).includes('^'), 'apiEndpoints.path: leading slash').toBe(true);
    expect(typeof propAt(asSchema(by.docs?.schema), 'version')?.pattern === 'string', 'docs.version: pattern').toBe(true);
  });
});
