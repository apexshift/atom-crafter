// @vitest-environment node
// WP REST API client — Seam 2 tests (fake HTTP layer, no real network).
//
// Covers: connection test (four error kinds), CPT discovery (denylist),
// published pages fetch (tree building, 20-page cap), paginated collection
// fetch (X-WP-TotalPages loop).

import { describe, test, expect } from 'vitest';
import {
  testConnection,
  discoverCpts,
  fetchPublishedPages,
  fetchCollection,
  inferFieldSchema,
} from '../../electron-main/wp/wpRestClient.ts';
import type { WpFetchResult, WpFetcher } from '../../electron-main/wp/wpRestClient.ts';

// ── Fake HTTP helpers ─────────────────────────────────────────────────────────

function makeRes(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): WpFetchResult {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
    headers: { get: (name: string) => headers[name] ?? null },
  };
}

/** Fetcher that always throws — simulates host-unreachable. */
const unreachable: WpFetcher = () => Promise.reject(new Error('ECONNREFUSED'));

/** Fetcher that returns the given response for every URL. */
function always(res: WpFetchResult): WpFetcher {
  return () => Promise.resolve(res);
}

/** Fetcher dispatched by URL substring. */
function byUrl(map: Record<string, WpFetchResult>): WpFetcher {
  return (url) => {
    for (const [key, res] of Object.entries(map)) {
      if (url.includes(key)) return Promise.resolve(res);
    }
    return Promise.resolve(makeRes(404, {}));
  };
}

// Minimal valid WP REST API root body
const WP_ROOT = { namespace: 'wp/v2', namespaces: ['wp/v2'] };

// Minimal valid /wp/v2/types body — includes one public type and several internal ones
const WP_TYPES_BODY = {
  post: { rest_base: 'posts', name: 'Posts' },
  page: { rest_base: 'pages', name: 'Pages' },
  attachment: { rest_base: 'media', name: 'Media' },
  nav_menu_item: { rest_base: 'menu-items', name: 'Navigation Menu Items' },
  wp_block: { rest_base: 'blocks', name: 'Reusable blocks' },
  wp_template: { rest_base: 'templates', name: 'Templates' },
  wp_template_part: { rest_base: 'template-parts', name: 'Template Parts' },
  wp_global_styles: { rest_base: 'global-styles', name: 'Global Styles' },
  wp_navigation: { rest_base: 'navigation', name: 'Navigation' },
  wp_font_family: { rest_base: 'font-families', name: 'Font Families' },
  wp_font_face: { rest_base: 'font-faces', name: 'Font Faces' },
  project: { rest_base: 'projects', name: 'Projects' },
};

// ── testConnection ────────────────────────────────────────────────────────────

describe('testConnection', () => {
  test('returns invalid-url for a non-URL string', async () => {
    const result = await testConnection('not-a-url', unreachable);
    expect(result).toEqual({ ok: false, kind: 'invalid-url' });
  });

  test('returns invalid-url for a bare hostname', async () => {
    const result = await testConnection('example.com', unreachable);
    expect(result).toEqual({ ok: false, kind: 'invalid-url' });
  });

  test('returns host-unreachable when fetch throws', async () => {
    const result = await testConnection('https://example.com', unreachable);
    expect(result).toEqual({ ok: false, kind: 'host-unreachable' });
  });

  test('returns not-wordpress for a non-200 response', async () => {
    const result = await testConnection('https://example.com', always(makeRes(404, {})));
    expect(result).toEqual({ ok: false, kind: 'not-wordpress' });
  });

  test('returns not-wordpress when response body has no namespace/namespaces', async () => {
    const result = await testConnection(
      'https://example.com',
      always(makeRes(200, { random: 'site' })),
    );
    expect(result).toEqual({ ok: false, kind: 'not-wordpress' });
  });

  test('returns no-public-types when WP root is valid but types response has only internal types', async () => {
    const internalOnly = {
      attachment: { rest_base: 'media', name: 'Media' },
      nav_menu_item: { rest_base: 'menu-items', name: 'Navigation Menu Items' },
      wp_block: { rest_base: 'blocks', name: 'Reusable blocks' },
    };
    const result = await testConnection(
      'https://example.com',
      byUrl({
        '/wp/v2/types': makeRes(200, internalOnly),
        '/wp/v2': makeRes(200, WP_ROOT),
      }),
    );
    expect(result).toEqual({ ok: false, kind: 'no-public-types' });
  });

  test('returns ok when WP root is valid and at least one public type exists', async () => {
    const result = await testConnection(
      'https://example.com',
      byUrl({
        '/wp/v2/types': makeRes(200, WP_TYPES_BODY),
        '/wp/v2': makeRes(200, WP_ROOT),
      }),
    );
    expect(result).toEqual({ ok: true });
  });

  test('strips trailing slash from site URL before building API path', async () => {
    const seen: string[] = [];
    const fetcher: WpFetcher = (url) => {
      seen.push(url);
      if (url.includes('/wp/v2/types')) return Promise.resolve(makeRes(200, WP_TYPES_BODY));
      return Promise.resolve(makeRes(200, WP_ROOT));
    };
    await testConnection('https://example.com/', fetcher);
    // No double-slash in the path portion (protocol https:// is excluded)
    expect(seen.some((u) => u.replace('https://', '').includes('//'))).toBe(false);
    expect(seen[0]).toBe('https://example.com/wp-json/wp/v2');
  });
});

// ── discoverCpts ──────────────────────────────────────────────────────────────

describe('discoverCpts', () => {
  test('returns invalid-url for a non-URL string', async () => {
    const result = await discoverCpts('not-a-url', unreachable);
    expect(result).toEqual({ ok: false, kind: 'invalid-url' });
  });

  test('returns host-unreachable when fetch throws', async () => {
    const result = await discoverCpts('https://example.com', unreachable);
    expect(result).toEqual({ ok: false, kind: 'host-unreachable' });
  });

  test('returns not-wordpress for a non-200 response', async () => {
    const result = await discoverCpts('https://example.com', always(makeRes(500, {})));
    expect(result).toEqual({ ok: false, kind: 'not-wordpress' });
  });

  test('strips all 10 internal types (including page) from results', async () => {
    const result = await discoverCpts('https://example.com', always(makeRes(200, WP_TYPES_BODY)));
    if (!result.ok) throw new Error('expected ok');
    const restBases = result.types.map((t) => t.restBase);
    // Internal types must not appear
    expect(restBases).not.toContain('media');
    expect(restBases).not.toContain('menu-items');
    expect(restBases).not.toContain('pages');
    expect(restBases).not.toContain('blocks');
    expect(restBases).not.toContain('templates');
    expect(restBases).not.toContain('template-parts');
    expect(restBases).not.toContain('global-styles');
    expect(restBases).not.toContain('navigation');
    expect(restBases).not.toContain('font-families');
    expect(restBases).not.toContain('font-faces');
  });

  test('returns public types with rest_base values', async () => {
    const result = await discoverCpts('https://example.com', always(makeRes(200, WP_TYPES_BODY)));
    if (!result.ok) throw new Error('expected ok');
    expect(result.types).toContainEqual({ restBase: 'posts', label: 'Posts' });
    expect(result.types).toContainEqual({ restBase: 'projects', label: 'Projects' });
    // `page` slug is in the denylist — pages restBase must not appear
    expect(result.types.map((t) => t.restBase)).not.toContain('pages');
  });

  test('uses rest_base not the slug key', async () => {
    // The type key is "project" but rest_base is "projects"
    const result = await discoverCpts('https://example.com', always(makeRes(200, WP_TYPES_BODY)));
    if (!result.ok) throw new Error('expected ok');
    const projectType = result.types.find((t) => t.label === 'Projects');
    expect(projectType?.restBase).toBe('projects');
  });

  test('returns empty types array when only internal types are present', async () => {
    const internalOnly = {
      attachment: { rest_base: 'media', name: 'Media' },
      nav_menu_item: { rest_base: 'menu-items', name: 'Navigation Menu Items' },
    };
    const result = await discoverCpts('https://example.com', always(makeRes(200, internalOnly)));
    if (!result.ok) throw new Error('expected ok');
    expect(result.types).toHaveLength(0);
  });

  test('returns not-wordpress when body is an array', async () => {
    const result = await discoverCpts('https://example.com', always(makeRes(200, [])));
    expect(result).toEqual({ ok: false, kind: 'not-wordpress' });
  });
});

// ── fetchPublishedPages ───────────────────────────────────────────────────────

describe('fetchPublishedPages', () => {
  test('returns invalid-url for a non-URL string', async () => {
    const result = await fetchPublishedPages('not-a-url', unreachable);
    expect(result).toEqual({ ok: false, kind: 'invalid-url' });
  });

  test('returns host-unreachable when fetch throws', async () => {
    const result = await fetchPublishedPages('https://example.com', unreachable);
    expect(result).toEqual({ ok: false, kind: 'host-unreachable' });
  });

  test('returns not-wordpress for a non-200 response', async () => {
    const result = await fetchPublishedPages('https://example.com', always(makeRes(404, {})));
    expect(result).toEqual({ ok: false, kind: 'not-wordpress' });
  });

  test('returns not-wordpress when body is not an array', async () => {
    const result = await fetchPublishedPages('https://example.com', always(makeRes(200, {})));
    expect(result).toEqual({ ok: false, kind: 'not-wordpress' });
  });

  test('skips malformed page items instead of throwing or passing them through', async () => {
    const pages = [
      null,
      'not a page',
      { id: 'seven', slug: 'bad-id', parent: 0 },
      { id: 8, slug: 42, parent: 0 },
      { id: 9, slug: 'ok', parent: 'root', link: 99, title: { rendered: 5 } },
    ];
    const result = await fetchPublishedPages('https://example.com', always(makeRes(200, pages)));
    expect(result).toEqual({
      ok: true,
      pages: [{ id: 9, slug: 'ok', title: '9', link: '', parent: 0, children: [] }],
    });
  });

  test('parent=0 pages are returned as top-level nodes', async () => {
    const pages = [
      { id: 1, slug: 'home', parent: 0, link: 'https://example.com/home', title: { rendered: 'Home' } },
      { id: 2, slug: 'about', parent: 0, link: 'https://example.com/about', title: { rendered: 'About' } },
    ];
    const result = await fetchPublishedPages('https://example.com', always(makeRes(200, pages)));
    if (!result.ok) throw new Error('expected ok');
    expect(result.pages).toHaveLength(2);
    expect(result.pages.map((p) => p.slug)).toContain('home');
    expect(result.pages.map((p) => p.slug)).toContain('about');
  });

  test('builds nested tree from parent IDs', async () => {
    const pages = [
      { id: 1, slug: 'about', parent: 0, link: 'https://example.com/about', title: { rendered: 'About' } },
      { id: 2, slug: 'team', parent: 1, link: 'https://example.com/about/team', title: { rendered: 'Team' } },
      { id: 3, slug: 'leadership', parent: 2, link: 'https://example.com/about/team/leadership', title: { rendered: 'Leadership' } },
    ];
    const result = await fetchPublishedPages('https://example.com', always(makeRes(200, pages)));
    if (!result.ok) throw new Error('expected ok');
    // Only one top-level node
    expect(result.pages).toHaveLength(1);
    expect(result.pages[0]!.slug).toBe('about');
    // Child nested under about
    expect(result.pages[0]!.children).toHaveLength(1);
    expect(result.pages[0]!.children[0]!.slug).toBe('team');
    // Grandchild nested under team
    expect(result.pages[0]!.children[0]!.children[0]!.slug).toBe('leadership');
  });

  test('fetches all pages when X-WP-TotalPages > 1 (pagination loop)', async () => {
    const page1 = [{ id: 1, slug: 'page-1', parent: 0, link: '', title: { rendered: 'Page 1' } }];
    const page2 = [{ id: 2, slug: 'page-2', parent: 0, link: '', title: { rendered: 'Page 2' } }];
    const fetcher: WpFetcher = (url) => {
      if (url.includes('&page=1')) return Promise.resolve(makeRes(200, page1, { 'X-WP-TotalPages': '2' }));
      if (url.includes('&page=2')) return Promise.resolve(makeRes(200, page2, { 'X-WP-TotalPages': '2' }));
      return Promise.resolve(makeRes(404, []));
    };
    const result = await fetchPublishedPages('https://example.com', fetcher);
    if (!result.ok) throw new Error('expected ok');
    const slugs = result.pages.map((p) => p.slug);
    expect(slugs).toContain('page-1');
    expect(slugs).toContain('page-2');
  });

  test('returns all pages (no client-side cap) for large sites', async () => {
    const pages = Array.from({ length: 30 }, (_, i) => ({
      id: i + 1,
      slug: `page-${i + 1}`,
      parent: 0,
      link: '',
      title: { rendered: `Page ${i + 1}` },
    }));
    const result = await fetchPublishedPages('https://example.com', always(makeRes(200, pages)));
    if (!result.ok) throw new Error('expected ok');
    expect(result.pages).toHaveLength(30);
  });

  test('extracts title.rendered from nested title object', async () => {
    const pages = [{ id: 1, slug: 'home', parent: 0, link: '', title: { rendered: 'Welcome Home' } }];
    const result = await fetchPublishedPages('https://example.com', always(makeRes(200, pages)));
    if (!result.ok) throw new Error('expected ok');
    expect(result.pages[0]!.title).toBe('Welcome Home');
  });

  test('includes slug, link, parent and children on each PageNode', async () => {
    const pages = [
      { id: 1, slug: 'about', parent: 0, link: 'https://example.com/about', title: { rendered: 'About' } },
    ];
    const result = await fetchPublishedPages('https://example.com', always(makeRes(200, pages)));
    if (!result.ok) throw new Error('expected ok');
    expect(result.pages[0]).toMatchObject({
      id: 1,
      slug: 'about',
      title: 'About',
      link: 'https://example.com/about',
      parent: 0,
      children: [],
    });
  });
});

// ── fetchCollection ───────────────────────────────────────────────────────────

describe('fetchCollection', () => {
  test('returns invalid-url for a non-URL string', async () => {
    const result = await fetchCollection('not-a-url', 'posts', unreachable);
    expect(result).toEqual({ ok: false, kind: 'invalid-url' });
  });

  test('returns host-unreachable when fetch throws', async () => {
    const result = await fetchCollection('https://example.com', 'posts', unreachable);
    expect(result).toEqual({ ok: false, kind: 'host-unreachable' });
  });

  test('returns not-wordpress for a non-200 response', async () => {
    const result = await fetchCollection(
      'https://example.com',
      'posts',
      always(makeRes(404, {})),
    );
    expect(result).toEqual({ ok: false, kind: 'not-wordpress' });
  });

  test('returns all items from a single page', async () => {
    const items = [
      { id: 1, title: { rendered: 'Post One' }, content: { rendered: '<p>Hello</p>' } },
      { id: 2, title: { rendered: 'Post Two' }, content: { rendered: '<p>World</p>' } },
    ];
    const result = await fetchCollection(
      'https://example.com',
      'posts',
      always(makeRes(200, items, { 'X-WP-TotalPages': '1' })),
    );
    if (!result.ok) throw new Error('expected ok');
    expect(result.items).toHaveLength(2);
  });

  test('flattens title.rendered and content.rendered fields', async () => {
    const items = [
      { id: 1, title: { rendered: 'Post One' }, content: { rendered: '<p>Hello</p>' } },
    ];
    const result = await fetchCollection(
      'https://example.com',
      'posts',
      always(makeRes(200, items, { 'X-WP-TotalPages': '1' })),
    );
    if (!result.ok) throw new Error('expected ok');
    expect(result.items[0]['title']).toBe('Post One');
    expect(result.items[0]['content']).toBe('<p>Hello</p>');
  });

  test('loops through multiple pages using X-WP-TotalPages header', async () => {
    const page1 = [{ id: 1, title: { rendered: 'Post One' } }];
    const page2 = [{ id: 2, title: { rendered: 'Post Two' } }];
    const page3 = [{ id: 3, title: { rendered: 'Post Three' } }];

    // Use &page= prefix to avoid matching per_page=100 which contains "page=1"
    const fetcher: WpFetcher = (url) => {
      if (url.includes('&page=1')) return Promise.resolve(makeRes(200, page1, { 'X-WP-TotalPages': '3' }));
      if (url.includes('&page=2')) return Promise.resolve(makeRes(200, page2, { 'X-WP-TotalPages': '3' }));
      if (url.includes('&page=3')) return Promise.resolve(makeRes(200, page3, { 'X-WP-TotalPages': '3' }));
      return Promise.resolve(makeRes(404, {}));
    };

    const result = await fetchCollection('https://example.com', 'posts', fetcher);
    if (!result.ok) throw new Error('expected ok');
    expect(result.items).toHaveLength(3);
    expect(result.items[0]['title']).toBe('Post One');
    expect(result.items[1]['title']).toBe('Post Two');
    expect(result.items[2]['title']).toBe('Post Three');
  });

  test('terminates after first page when X-WP-TotalPages header is absent', async () => {
    const fetched: string[] = [];
    const fetcher: WpFetcher = (url) => {
      fetched.push(url);
      return Promise.resolve(makeRes(200, [{ id: 1 }]));
    };
    const result = await fetchCollection('https://example.com', 'posts', fetcher);
    if (!result.ok) throw new Error('expected ok');
    expect(fetched).toHaveLength(1);
    expect(result.items).toHaveLength(1);
  });

  test('terminates exactly at X-WP-TotalPages — does not over-fetch', async () => {
    const fetched: string[] = [];
    const fetcher: WpFetcher = (url) => {
      fetched.push(url);
      return Promise.resolve(makeRes(200, [{ id: fetched.length }], { 'X-WP-TotalPages': '2' }));
    };
    await fetchCollection('https://example.com', 'posts', fetcher);
    expect(fetched).toHaveLength(2);
  });

  test('uses restBase in the fetch URL', async () => {
    const fetched: string[] = [];
    const fetcher: WpFetcher = (url) => {
      fetched.push(url);
      return Promise.resolve(makeRes(200, [], { 'X-WP-TotalPages': '1' }));
    };
    await fetchCollection('https://example.com', 'projects', fetcher);
    expect(fetched[0]).toContain('/wp/v2/projects');
  });
});

// ── inferFieldSchema ──────────────────────────────────────────────────────────

/** A minimal but representative WP REST post entry (after flattenWpFields). */
const SAMPLE_POST = {
  id: 1,
  guid: 'https://example.com/?p=1',
  title: 'Hello World',
  slug: 'hello-world',
  date: '2024-01-15T10:00:00',
  status: 'publish',
  link: 'https://example.com/hello-world',
  excerpt: 'A short excerpt.',
  content: '<p>Body content here. This is a longer paragraph that exceeds the eighty-character threshold.</p>',
  author: 42,
  comment_status: 'open',
  _links: { self: [{ href: 'https://example.com/wp-json/wp/v2/posts/1' }] },
};

describe('inferFieldSchema', () => {
  test('returns no-entries when fetcher returns empty array', async () => {
    const result = await inferFieldSchema(
      'https://example.com',
      'posts',
      always(makeRes(200, [], { 'X-WP-TotalPages': '1' })),
    );
    expect(result).toEqual({ ok: false, kind: 'no-entries' });
  });

  test('propagates invalid-url from fetchCollection', async () => {
    const result = await inferFieldSchema('not-a-url', 'posts', unreachable);
    expect(result).toEqual({ ok: false, kind: 'invalid-url' });
  });

  test('propagates host-unreachable from fetchCollection', async () => {
    const result = await inferFieldSchema('https://example.com', 'posts', unreachable);
    expect(result).toEqual({ ok: false, kind: 'host-unreachable' });
  });

  test('propagates not-wordpress from fetchCollection', async () => {
    const result = await inferFieldSchema(
      'https://example.com',
      'posts',
      always(makeRes(500, {})),
    );
    expect(result).toEqual({ ok: false, kind: 'not-wordpress' });
  });

  test('returns ok with WpCollectionSchema on valid entries', async () => {
    const result = await inferFieldSchema(
      'https://example.com',
      'posts',
      always(makeRes(200, [SAMPLE_POST], { 'X-WP-TotalPages': '1' })),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.schema.mappings).toBeDefined();
    expect(Array.isArray(result.schema.mappings)).toBe(true);
  });

  test('denylist fields (id, guid, _links) are absent from mappings', async () => {
    const result = await inferFieldSchema(
      'https://example.com',
      'posts',
      always(makeRes(200, [SAMPLE_POST], { 'X-WP-TotalPages': '1' })),
    );
    if (!result.ok) throw new Error('expected ok');
    const keys = result.schema.mappings.map((m) => m.key);
    expect(keys).not.toContain('id');
    expect(keys).not.toContain('guid');
    expect(keys).not.toContain('_links');
  });

  test('infers correct types for standard WP field values', async () => {
    const result = await inferFieldSchema(
      'https://example.com',
      'posts',
      always(makeRes(200, [SAMPLE_POST], { 'X-WP-TotalPages': '1' })),
    );
    if (!result.ok) throw new Error('expected ok');
    const byKey = Object.fromEntries(result.schema.mappings.map((m) => [m.key, m]));
    expect(byKey['title']?.type).toBe('text');       // short string
    expect(byKey['slug']?.type).toBe('text');        // short string
    expect(byKey['date']?.type).toBe('date');        // ISO date
    expect(byKey['link']?.type).toBe('link');        // https:// URL
    expect(byKey['author']?.type).toBe('number');    // numeric
    expect(byKey['content']?.type).toBe('longtext'); // HTML string > 80 chars or has tags... actually '<p>Body content here.</p>' is > 80? No, it's short. Let's check status
    expect(byKey['status']?.type).toBe('text');      // short string
  });

  test('priority fields (title, slug, date, status, link, excerpt, content) are included:true', async () => {
    const result = await inferFieldSchema(
      'https://example.com',
      'posts',
      always(makeRes(200, [SAMPLE_POST], { 'X-WP-TotalPages': '1' })),
    );
    if (!result.ok) throw new Error('expected ok');
    const byKey = Object.fromEntries(result.schema.mappings.map((m) => [m.key, m]));
    for (const key of ['title', 'slug', 'date', 'status', 'link', 'excerpt', 'content']) {
      expect(byKey[key]?.included, `${key} should be included`).toBe(true);
    }
  });

  test('non-priority core fields are included:false', async () => {
    const result = await inferFieldSchema(
      'https://example.com',
      'posts',
      always(makeRes(200, [SAMPLE_POST], { 'X-WP-TotalPages': '1' })),
    );
    if (!result.ok) throw new Error('expected ok');
    const byKey = Object.fromEntries(result.schema.mappings.map((m) => [m.key, m]));
    expect(byKey['author']?.included).toBe(false);
    expect(byKey['comment_status']?.included).toBe(false);
  });

  test('ACF fields are detected and assigned namespace:acf and included:true', async () => {
    const postWithAcf = {
      ...SAMPLE_POST,
      acf: {
        custom_field: 'some value',
        promo_color: '#ff0000',
      },
    };
    const result = await inferFieldSchema(
      'https://example.com',
      'posts',
      always(makeRes(200, [postWithAcf], { 'X-WP-TotalPages': '1' })),
    );
    if (!result.ok) throw new Error('expected ok');
    const byKey = Object.fromEntries(result.schema.mappings.map((m) => [m.key, m]));
    expect(byKey['custom_field']?.namespace).toBe('acf');
    expect(byKey['custom_field']?.included).toBe(true);
    expect(byKey['promo_color']?.namespace).toBe('acf');
    expect(byKey['promo_color']?.type).toBe('color');
  });

  test('inferredAt is a valid ISO 8601 string', async () => {
    const result = await inferFieldSchema(
      'https://example.com',
      'posts',
      always(makeRes(200, [SAMPLE_POST], { 'X-WP-TotalPages': '1' })),
    );
    if (!result.ok) throw new Error('expected ok');
    expect(typeof result.schema.inferredAt).toBe('string');
    expect(() => new Date(result.schema.inferredAt)).not.toThrow();
    expect(new Date(result.schema.inferredAt).toISOString()).toBe(result.schema.inferredAt);
  });

  test('each mapping has key, namespace, type, label, and included fields', async () => {
    const result = await inferFieldSchema(
      'https://example.com',
      'posts',
      always(makeRes(200, [SAMPLE_POST], { 'X-WP-TotalPages': '1' })),
    );
    if (!result.ok) throw new Error('expected ok');
    for (const mapping of result.schema.mappings) {
      expect(typeof mapping.key).toBe('string');
      expect(['core', 'acf']).toContain(mapping.namespace);
      expect(typeof mapping.type).toBe('string');
      expect(typeof mapping.label).toBe('string');
      expect(typeof mapping.included).toBe('boolean');
    }
  });
});
