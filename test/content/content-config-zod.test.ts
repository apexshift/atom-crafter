// @vitest-environment node

import fs from 'fs';
import path from 'path';
import { readContentConfig, validateEntry, stopAllServices, type ContentCollection } from '../../electron-main/content/contentConfig.ts';
import type { JsonSchemaNode as JsonSchema } from '../../electron-renderer/features/cms/contentSchema.ts';

const CONFIG = `
import { defineCollection, reference, z } from 'astro:content';
import { glob } from 'astro/loaders';

const lazyNav = z.lazy(() => z.object({ label: z.string(), children: z.array(lazyNav).optional() }));

const shared = z.string().min(2);

export const collections = {
  posts: defineCollection({
    loader: glob({ pattern: '**/*.md', base: './src/content/posts' }),
    schema: ({ image }) => z.object({
      title: z.string().min(3).max(120),
      summary: shared,
      subtitle: shared.optional(),
      pubDate: z.coerce.date(),
      author: reference('authors'),
      contributors: z.array(reference('authors')).default([]),
      hero: image().optional(),
      draft: z.boolean().default(false),
      category: z.enum(['news', 'engineering']),
      tags: z.array(z.string()).min(1).max(8),
      rating: z.number().int().min(1).max(5).optional(),
      site: z.string().url().nullable(),
      featured: z.enum(['true', 'false']).transform((v) => v === 'true'),
      nav: z.array(lazyNav).optional(),
    }),
  }),
  events: defineCollection({
    loader: glob({ pattern: '**/*.md', base: './src/content/events' }),
    schema: z.object({ start: z.number(), end: z.number() }).refine((e) => e.end >= e.start, { message: 'end before start', path: ['end'] }),
  }),
};
`;

const fixtures: Array<[string, string | undefined]> = [
  ['Astro 5 (Zod 3)', process.env['ATOMCRAFTER_ASTRO5_FIXTURE']],
  ['Astro 6 (Zod 4)', process.env['ATOMCRAFTER_ASTRO6_FIXTURE']],
];

const hasAstro = (dir: string | undefined): dir is string =>
  !!dir && fs.existsSync(path.join(dir, 'node_modules', 'astro', 'package.json'));

function isSchema(value: unknown): value is JsonSchema {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const asSchema = (value: unknown): JsonSchema | null => (isSchema(value) ? value : null);

function defOf(root: JsonSchema | null | undefined, ref: string | undefined): JsonSchema | null {
  const name = String(ref ?? '').split('/').pop() ?? '';
  return root?.$defs?.[name] ?? null;
}

function deref(root: JsonSchema | null, node: JsonSchema | null | undefined): JsonSchema | null {
  return node?.$ref ? defOf(root, node.$ref) : (node ?? null);
}

for (const [label, fixture] of fixtures) {
  describe.skipIf(!hasAstro(fixture))(`content-config on ${label}`, () => {
    let project: string;
    let by: Record<string, ContentCollection>;

    beforeAll(async () => {
      project = String(fixture);
      fs.mkdirSync(path.join(project, 'src'), { recursive: true });
      fs.writeFileSync(path.join(project, 'src', 'content.config.ts'), CONFIG);
      const result = await readContentConfig(project, { force: true });
      if (result.error) throw new Error(result.error);
      by = Object.fromEntries(result.collections.map((c) => [c.name, c]));
    });

    afterAll(() => {
      stopAllServices();
    });

    test('a schema is read, not reported unreadable', () => {
      expect(by['posts']?.error).toBeUndefined();
      expect(by['events']?.error).toBeUndefined();
    });

    test('field rules arrive as JSON Schema', () => {
      const posts = asSchema(by['posts']?.schema);
      const p = posts?.properties ?? {};
      expect(p['title']?.minLength).toBe(3);
      expect(p['title']?.maxLength).toBe(120);
      expect(p['summary']?.minLength).toBe(2);
      expect(p['subtitle']?.minLength).toBe(2);
      expect(p['author']?.astroReference).toBe('authors');
      expect(p['contributors']?.items?.astroReference).toBe('authors');
      expect(p['contributors']?.default).toEqual([]);
      expect(p['hero']?.astroImage).toBe(true);
      expect(p['pubDate']?.astroDate).toBe(true);
      expect(p['pubDate']?.astroCoerced).toBe(true);
      expect(p['draft']?.default).toBe(false);
      expect(p['category']?.enum).toEqual(['news', 'engineering']);
      expect(p['tags']?.minItems).toBe(1);
      expect(p['tags']?.maxItems).toBe(8);
      expect(p['rating']?.type).toBe('integer');
      expect(p['rating']?.maximum).toBe(5);
      expect(p['featured']?.astroTransform).toBe(true);
      expect(p['featured']?.enum).toContain('true');
      const site = p['site'];
      const siteTypes = [site?.type, ...(site?.anyOf ?? []).map((s) => s.type)].flat();
      expect(siteTypes).toContain('null');
      expect(posts?.required).toEqual(expect.arrayContaining(['title', 'pubDate', 'author', 'category', 'site']));
      expect(posts?.required).not.toContain('hero');
      expect(posts?.required).not.toContain('subtitle');
    });

    test('z.lazy() points at itself instead of unrolling', () => {
      const posts = asSchema(by['posts']?.schema);
      const item = deref(posts, posts?.properties?.['nav']?.items);
      expect(item?.properties?.['label']?.type).toBe('string');
      const child = deref(posts, item?.properties?.['children']?.items);
      expect(child?.properties?.['label']?.type).toBe('string');
    });

    test('a refine over the whole entry is a cross-field check, and validation runs it', async () => {
      expect(by['events']?.crossFieldChecks).toBe(true);
      expect(by['posts']?.crossFieldChecks).toBe(false);
      const result = await validateEntry(project, { collection: 'events', data: { start: 5, end: 1 } });
      expect(result.issues).toEqual([expect.objectContaining({ path: ['end'], message: 'end before start' })]);
    });
  });
}
