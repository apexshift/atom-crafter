// Seam 4 — WP project scaffolder: pure function, no disk I/O.
//
// Verifies the file tree shape for a known published-pages + content-types
// payload. Because it is a pure function there is nothing to mock.

import { describe, test, expect } from 'vitest';
import { generateWpProjectFiles } from '../../electron/wp/wpProjectScaffolder.ts';
import type { PageNode } from '../../electron/wp/wpRestClient.ts';

const BASE_URL = 'https://example.com';

function makeNode(id: number, slug: string, title: string, parent: number, children: PageNode[] = []): PageNode {
  return { id, slug, title, link: `${BASE_URL}/${slug}`, parent, children };
}

// Tree: about (children: team), contact
const PAGES: PageNode[] = [
  makeNode(1, 'about', 'About', 0, [
    makeNode(2, 'team', 'Team', 1),
  ]),
  makeNode(3, 'contact', 'Contact', 0),
];

const CONTENT_TYPES = [
  { restBase: 'posts', label: 'Posts' },
  { restBase: 'projects', label: 'Projects' },
];

describe('generateWpProjectFiles — file tree shape', () => {
  test('always includes sources.json, wordpress.ts and content.config.ts', () => {
    const files = generateWpProjectFiles({
      name: 'my-site',
      url: BASE_URL,
      contentTypes: CONTENT_TYPES,
      pages: PAGES,
    });

    expect(files).toHaveProperty('.atomcrafter/sources.json');
    expect(files).toHaveProperty('src/wordpress.ts');
    expect(files).toHaveProperty('src/content.config.ts');
  });

  test('always includes catch-all src/pages/[...slug].astro', () => {
    const files = generateWpProjectFiles({
      name: 'my-site',
      url: BASE_URL,
      contentTypes: [],
      pages: [],
    });

    expect(files).toHaveProperty('src/pages/[...slug].astro');
  });

  test('generates individual stubs for each published page', () => {
    const files = generateWpProjectFiles({
      name: 'my-site',
      url: BASE_URL,
      contentTypes: [],
      pages: PAGES,
    });

    expect(files).toHaveProperty('src/pages/about.astro');
    expect(files).toHaveProperty('src/pages/about/team.astro');
    expect(files).toHaveProperty('src/pages/contact.astro');
  });

  test('individual page stubs use getEntry with the page slug', () => {
    const files = generateWpProjectFiles({
      name: 'my-site',
      url: BASE_URL,
      contentTypes: [],
      pages: [makeNode(1, 'about', 'About', 0)],
    });

    expect(files['src/pages/about.astro']).toContain("getEntry('pagesLoader', 'about')");
  });

  test('nested page stubs use the full path slug', () => {
    const files = generateWpProjectFiles({
      name: 'my-site',
      url: BASE_URL,
      contentTypes: [],
      pages: [makeNode(1, 'about', 'About', 0, [makeNode(2, 'team', 'Team', 1)])],
    });

    expect(files['src/pages/about/team.astro']).toContain("getEntry('pagesLoader', 'about/team')");
  });

  test('generates posts stubs for posts content type', () => {
    const files = generateWpProjectFiles({
      name: 'my-site',
      url: BASE_URL,
      contentTypes: [{ restBase: 'posts', label: 'Posts' }],
      pages: [],
    });

    expect(files).toHaveProperty('src/pages/posts/index.astro');
    expect(files).toHaveProperty('src/pages/posts/[slug].astro');
    expect(files['src/pages/posts/index.astro']).toContain("getCollection('postsLoader')");
    expect(files['src/pages/posts/[slug].astro']).toContain("getEntry('postsLoader'");
  });

  test('posts detail includes comment about [...slug]', () => {
    const files = generateWpProjectFiles({
      name: 'my-site',
      url: BASE_URL,
      contentTypes: [{ restBase: 'posts', label: 'Posts' }],
      pages: [],
    });

    expect(files['src/pages/posts/[slug].astro']).toContain('[...slug]');
  });

  test('generates CPT stubs using [...slug] for non-posts content types', () => {
    const files = generateWpProjectFiles({
      name: 'my-site',
      url: BASE_URL,
      contentTypes: [{ restBase: 'projects', label: 'Projects' }],
      pages: [],
    });

    expect(files).toHaveProperty('src/pages/projects/index.astro');
    expect(files).toHaveProperty('src/pages/projects/[...slug].astro');
    expect(files['src/pages/projects/index.astro']).toContain("getCollection('projectsLoader')");
    expect(files['src/pages/projects/[...slug].astro']).toContain("getEntry('projectsLoader'");
  });

  test('sources.json contains url, contentTypes, enabled:true, version:1', () => {
    const files = generateWpProjectFiles({
      name: 'my-site',
      url: BASE_URL,
      contentTypes: CONTENT_TYPES,
      pages: [],
    });

    const parsed = JSON.parse(files['.atomcrafter/sources.json']!) as {
      version: number;
      sources: Array<{ url: string; enabled: boolean; contentTypes: unknown[]; type: string }>;
    };
    expect(parsed.version).toBe(1);
    expect(parsed.sources).toHaveLength(1);
    expect(parsed.sources[0]!.url).toBe(BASE_URL);
    expect(parsed.sources[0]!.enabled).toBe(true);
    expect(parsed.sources[0]!.contentTypes).toHaveLength(2);
    expect(parsed.sources[0]!.type).toBe('wordpress');
  });

  test('sources.json includes the pages tree', () => {
    const files = generateWpProjectFiles({
      name: 'my-site',
      url: BASE_URL,
      contentTypes: [],
      pages: PAGES,
    });

    const parsed = JSON.parse(files['.atomcrafter/sources.json']!) as {
      sources: Array<{ pages: unknown[] }>;
    };
    // Top-level nodes only stored; children nested inside
    expect(parsed.sources[0]!.pages).toHaveLength(2);
    expect((parsed.sources[0]!.pages[0] as { slug: string }).slug).toBe('about');
  });

  test('content.config.ts has stable collections export outside the wp markers', () => {
    const files = generateWpProjectFiles({
      name: 'my-site',
      url: BASE_URL,
      contentTypes: [],
      pages: [],
    });

    const cfg = files['src/content.config.ts']!;
    expect(cfg).toContain('@atomcrafter:wp-begin');
    expect(cfg).toContain('@atomcrafter:wp-end');
    expect(cfg).toContain("import * as _wp from './wordpress'");
    expect(cfg).toContain('Object.assign(collections, _wp)');
    // collections export must appear BEFORE the wp-begin marker so it
    // survives addWpImportBlock stripping the block on subsequent wp:init calls.
    const collectionsIdx = cfg.indexOf('export const collections');
    const markerIdx = cfg.indexOf('@atomcrafter:wp-begin');
    expect(collectionsIdx).toBeGreaterThanOrEqual(0);
    expect(collectionsIdx).toBeLessThan(markerIdx);
  });

  test('wordpress.ts is header-only when contentTypes is empty', () => {
    const files = generateWpProjectFiles({
      name: 'my-site',
      url: BASE_URL,
      contentTypes: [],
      pages: [],
    });

    const loader = files['src/wordpress.ts']!;
    expect(loader).toContain('Generated by Atom Crafter');
    expect(loader).not.toContain('defineCollection');
  });

  test('wordpress.ts has named exports for each content type', () => {
    const files = generateWpProjectFiles({
      name: 'my-site',
      url: BASE_URL,
      contentTypes: [{ restBase: 'posts', label: 'Posts' }, { restBase: 'projects', label: 'Projects' }],
      pages: [],
    });

    const loader = files['src/wordpress.ts']!;
    expect(loader).toContain('export const postsLoader');
    expect(loader).toContain('export const projectsLoader');
  });

  test('catch-all includes the guidance comment', () => {
    const files = generateWpProjectFiles({
      name: 'my-site',
      url: BASE_URL,
      contentTypes: [],
      pages: [],
    });

    expect(files['src/pages/[...slug].astro']).toContain('src/pages/about.astro');
  });

  test('no stubs generated for content types when no pages fetched', () => {
    const files = generateWpProjectFiles({
      name: 'my-site',
      url: BASE_URL,
      contentTypes: [],
      pages: [],
    });

    const keys = Object.keys(files);
    // Only the core files + catch-all
    expect(keys.filter((k) => k.startsWith('src/pages/') && !k.includes('[...slug]'))).toHaveLength(0);
  });
});
