// @vitest-environment node
// What the content-config reader has to get right, checked against a real Astro project.
// Ported from test/content-config.js

import fs from 'fs';
import path from 'path';
import os from 'os';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { readContentConfig, stopAllServices } = require('../electron/contentConfig.js') as {
  readContentConfig: (projectPath: string, options?: { force?: boolean }) => Promise<any>;
  stopAllServices: () => void;
};

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? ` — ${detail}` : ''}`).toBe(true);

const DEFAULT_FIXTURE = path.join(os.homedir(), 'Downloads', 'awesome-client-main');
const source = path.resolve(process.env.STACKI_CONTENT_FIXTURE || DEFAULT_FIXTURE);
const hasFixture = fs.existsSync(path.join(source, 'src', 'content.config.ts'));

if (!hasFixture) console.log(`content-config: skipped (no project at ${source})`);

function propAt(schema: any, dotted: string) {
  let node = schema;
  for (const key of dotted.split('.')) {
    if (!node) return null;
    if (node.$ref) node = defOf(schema, node.$ref);
    if (node.type === 'array') node = node.items;
    node = node?.properties?.[key];
  }
  return node || null;
}

const defOf = (root: any, ref: any) => root?.$defs?.[String(ref).split('/').pop()] || null;

describe.skipIf(!hasFixture)('content-config — what the reader has to get right', () => {
  let result: any;
  let by: Record<string, any>;

  beforeAll(async () => {
    result = await readContentConfig(source, { force: true });
    if (result.error) throw new Error(`content-config: could not read the config — ${result.error}`);
    by = Object.fromEntries(result.collections.map((c: any) => [c.name, c]));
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
      check(`${name}: glob loader`, c?.loader?.kind === 'glob', `got ${c?.loader?.kind}`);
      check(`${name}: editable`, c?.editable === true);
    }
    for (const name of ['authors', 'pricingPlans', 'testimonials', 'jobs']) {
      const c = has(name);
      check(`${name}: file loader`, c?.loader?.kind === 'file', `got ${c?.loader?.kind}`);
      check(`${name}: names its file`, !!c?.loader?.file);
    }
    for (const name of ['events', 'releases', 'iconLibrary', 'announcements', 'buildInfo']) {
      const c = has(name);
      check(`${name}: custom loader`, c?.loader?.kind === 'custom', `got ${c?.loader?.kind}`);
      check(`${name}: read-only`, c?.editable === false);
    }
  });

  test('a parser reshapes the file, so the entry is not the record on disk', () => {
    check('faqs: parser flagged', by.faqs?.loader?.parser === true);
    check('testimonials: parser flagged', by.testimonials?.loader?.parser === true);
    check('authors: no parser', by.authors?.loader?.parser === false);
  });

  test('bodies exist for markdown-ish globs and nothing else', () => {
    check('blog: has a body (brace pattern)', by.blog?.hasBody === true);
    check('tutorials: has a body (.mdoc)', by.tutorials?.hasBody === true);
    check('landingPages: no body (.json glob)', by.landingPages?.hasBody === false);
    check('authors: no body (file loader)', by.authors?.hasBody === false);
  });

  test('generateId means the id comes from the entry, not the path', () => {
    check('blog: id from the file path', by.blog?.idFromFile === true);
    check('changelog: id is generated', by.changelog?.idFromFile === false);
    check('localized: id is generated', by.localized?.idFromFile === false);
  });

  test('no schema at all: every key is the user\'s', () => {
    check('legal: freeform', by.legal?.freeform === true && by.legal?.schema === null);
  });

  test('cross-field rules, which no single field can enforce', () => {
    check('recipes: cross-field checks', by.recipes?.crossFieldChecks === true);
    check('jobs: cross-field checks', by.jobs?.crossFieldChecks === true);
    check('blog: no cross-field checks', by.blog?.crossFieldChecks === false);
  });

  test('blog schema fields the editor has to read correctly', () => {
    const blog = by.blog?.schema;
    check('blog.title: length bounds', propAt(blog, 'title')?.minLength === 3 && propAt(blog, 'title')?.maxLength === 120);
    check('blog.author: reference to authors', propAt(blog, 'author')?.astroReference === 'authors');
    check(
      'blog.contributors: array of references, default []',
      propAt(blog, 'contributors')?.items?.astroReference === 'authors' &&
        Array.isArray(propAt(blog, 'contributors')?.default)
    );
    check('blog.heroImage: image', propAt(blog, 'heroImage')?.astroImage === true);
    check('blog.pubDate: date', propAt(blog, 'pubDate')?.astroDate === true);
    check('blog.pubDate: required', (blog?.required || []).includes('pubDate'));
    check('blog.heroImage: optional', !(blog?.required || []).includes('heroImage'));
    check('blog.draft: default false', propAt(blog, 'draft')?.default === false);
    check('blog.category: enum', (propAt(blog, 'category')?.enum || []).includes('engineering'));
    check('blog.tags: item bounds', propAt(blog, 'tags')?.minItems === 1 && propAt(blog, 'tags')?.maxItems === 8);
    check('blog.seo.ogImage: image, nested', propAt(blog, 'seo.ogImage')?.astroImage === true);
  });

  test('a value that is one thing on disk and another in the entry', () => {
    const featured = propAt(by.testimonials?.schema, 'featured');
    check('testimonials.featured: transform flagged', featured?.astroTransform === true);
    check('testimonials.featured: string on disk', (featured?.enum || []).includes('true'));
  });

  test('nullable is not optional: the key is required, the value may be null', () => {
    const docsUrl = propAt(by.products?.schema, 'docsUrl');
    check(
      'products.docsUrl: nullable',
      (docsUrl?.anyOf || []).some((s: any) => s.type === 'null'),
      JSON.stringify(docsUrl)
    );
  });

  test('discriminated unions, at entry level and inside an array', () => {
    const settings = by.siteSettings?.schema;
    check('siteSettings: union of kinds', Array.isArray(settings?.oneOf) && settings.oneOf.length === 5);
    check(
      'siteSettings: discriminator is a literal',
      settings?.oneOf?.[0]?.properties?.kind?.const === 'brand'
    );
    const blocks = propAt(by.landingPages?.schema, 'blocks');
    check('landingPages.blocks: at least one', blocks?.minItems === 1);
    check('landingPages.blocks: block union', (blocks?.items?.oneOf || []).length === 12);
    check(
      'landingPages.blocks: a block can hold an image',
      (blocks?.items?.oneOf || []).some((b: any) =>
        Object.values(b.properties || {}).some((f: any) => f.astroImage === true)
      )
    );
    check(
      'landingPages.blocks: a block can hold a reference',
      (blocks?.items?.oneOf || []).some((b: any) =>
        Object.values(b.properties || {}).some(
          (f: any) => f.astroReference || f.items?.astroReference
        )
      )
    );
  });

  test('z.lazy(): the tree has to point at itself rather than unrolling forever', () => {
    const nav = by.navigation?.schema;
    const items = nav?.properties?.items;
    check('navigation.items: recursive $ref', typeof items?.items?.$ref === 'string');
    const navItem = defOf(nav, items?.items?.$ref);
    check('navigation: item children recurse', navItem?.properties?.children?.items?.$ref === items?.items?.$ref);
    check(
      'navigation: a section header has no href',
      (navItem?.properties?.href?.anyOf || []).some((s: any) => s.type === 'null')
    );
  });

  test('looseObject: fields nobody declared still exist and must survive a save', () => {
    check('notes: extra keys allowed', !!by.notes?.schema && by.notes.schema.additionalProperties !== false);
  });

  test('patterns reach the UI as patterns, so a field can say what it wants', () => {
    check('apiEndpoints.path: leading slash', propAt(by.apiEndpoints?.schema, 'path')?.pattern?.includes('^'));
    check('docs.version: pattern', typeof propAt(by.docs?.schema, 'version')?.pattern === 'string');
  });
});
