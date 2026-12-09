// WP REST API client — pure network layer for the WordPress headless connector.
//
// All network calls are routed through the `fetcher` parameter so callers can
// inject a fake HTTP layer in tests (Seam 2). No IPC, no UI, no side effects
// beyond the fetch calls themselves.

import type { WpCollectionSchema, WpFieldMapping, WpFieldNamespace } from './sourcesJson.ts';

export type WpFetcher = (url: string) => Promise<WpFetchResult>;

export interface WpFetchResult {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  headers: { get(name: string): string | null };
}

// ── Error kinds ───────────────────────────────────────────────────────────────

export type ConnectionErrorKind =
  | 'invalid-url'
  | 'host-unreachable'
  | 'not-wordpress'
  | 'no-public-types';

export interface ConnectionOk {
  ok: true;
}

export interface ConnectionError {
  ok: false;
  kind: ConnectionErrorKind;
}

export type ConnectionResult = ConnectionOk | ConnectionError;

// ── CPT discovery ─────────────────────────────────────────────────────────────

export interface WpContentType {
  restBase: string;
  label: string;
}

export type CptResult =
  | { ok: true; types: WpContentType[] }
  | { ok: false; kind: ConnectionErrorKind };

// ── Page tree ─────────────────────────────────────────────────────────────────

export interface PageNode {
  id: number;
  slug: string;
  title: string;
  link: string;
  parent: number;
  children: PageNode[];
}

export type PagesResult =
  | { ok: true; pages: PageNode[] }
  | { ok: false; kind: ConnectionErrorKind };

// ── Paginated collection ──────────────────────────────────────────────────────

export type CollectionResult =
  | { ok: true; items: Record<string, unknown>[] }
  | { ok: false; kind: ConnectionErrorKind };

// ── Internals ─────────────────────────────────────────────────────────────────

const INTERNAL_TYPE_DENYLIST = new Set([
  'attachment',
  'nav_menu_item',
  'page',
  'wp_block',
  'wp_template',
  'wp_template_part',
  'wp_global_styles',
  'wp_navigation',
  'wp_font_family',
  'wp_font_face',
]);

function normaliseBase(rawBase: string): string {
  return rawBase.replace(/\/$/, '');
}

function isValidUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** One `/wp/v2/pages` item, decoded: only what the page tree uses. */
interface RawPage {
  id: number;
  slug: string;
  parent: number;
  link: string;
  title: string;
}

/**
 * Decodes one item of a `/wp/v2/pages` response. An item without a numeric
 * `id` or a string `slug` can't be placed in the tree and is dropped (null);
 * optional fields of the wrong type fall back to their defaults.
 */
function decodeRawPage(item: unknown): RawPage | null {
  if (!isRecord(item)) return null;
  const { id, slug, parent, link, title } = item;
  if (typeof id !== 'number' || typeof slug !== 'string') return null;
  const rendered = isRecord(title) ? title['rendered'] : title;
  return {
    id,
    slug,
    parent: typeof parent === 'number' ? parent : 0,
    link: typeof link === 'string' ? link : '',
    title: typeof rendered === 'string' ? rendered : String(id),
  };
}

/** Flatten nested WP field shapes (e.g. `title.rendered`) one level deep. */
function flattenWpFields(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (
      value !== null &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      'rendered' in (value as object)
    ) {
      out[key] = (value as Record<string, unknown>)['rendered'];
    } else {
      out[key] = value;
    }
  }
  return out;
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Tests a WordPress REST API connection.
 *
 * Returns `{ ok: true }` when `/wp/v2` responds with a 200 containing at least
 * one public content type, otherwise returns one of four error kinds:
 *   - `invalid-url`      — the URL string is not a valid HTTP/HTTPS URL
 *   - `host-unreachable` — network-level failure (fetch threw)
 *   - `not-wordpress`    — a non-200 response or a 200 that isn't a WP API root
 *   - `no-public-types`  — WP responded but exposed zero public content types
 */
export async function testConnection(
  siteUrl: string,
  fetcher: WpFetcher,
): Promise<ConnectionResult> {
  if (!isValidUrl(siteUrl)) return { ok: false, kind: 'invalid-url' };

  const base = normaliseBase(siteUrl);

  let res: WpFetchResult;
  try {
    res = await fetcher(`${base}/wp-json/wp/v2`);
  } catch {
    return { ok: false, kind: 'host-unreachable' };
  }

  if (!res.ok) return { ok: false, kind: 'not-wordpress' };

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return { ok: false, kind: 'not-wordpress' };
  }

  // A WP REST API root is an object exposing a `namespace` or `namespaces`
  // field. Anything else → not a WP REST endpoint.
  if (!isRecord(body) || (!('namespace' in body) && !('namespaces' in body))) {
    return { ok: false, kind: 'not-wordpress' };
  }

  // Check for public types
  const typesRes = await discoverCpts(siteUrl, fetcher);
  if (!typesRes.ok) return { ok: false, kind: typesRes.kind };
  if (typesRes.types.length === 0) return { ok: false, kind: 'no-public-types' };

  return { ok: true };
}

/**
 * Fetches `/wp/v2/types`, strips internal types via the 9-item denylist, and
 * returns `{ restBase, label }` pairs for all remaining public types.
 */
export async function discoverCpts(
  siteUrl: string,
  fetcher: WpFetcher,
): Promise<CptResult> {
  if (!isValidUrl(siteUrl)) return { ok: false, kind: 'invalid-url' };

  const base = normaliseBase(siteUrl);

  let res: WpFetchResult;
  try {
    res = await fetcher(`${base}/wp-json/wp/v2/types`);
  } catch {
    return { ok: false, kind: 'host-unreachable' };
  }

  if (!res.ok) return { ok: false, kind: 'not-wordpress' };

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return { ok: false, kind: 'not-wordpress' };
  }

  if (!isRecord(body)) return { ok: false, kind: 'not-wordpress' };

  const types: WpContentType[] = [];
  for (const [slug, entry] of Object.entries(body)) {
    if (INTERNAL_TYPE_DENYLIST.has(slug)) continue;
    if (!isRecord(entry)) continue;
    const restBase = typeof entry['rest_base'] === 'string' ? entry['rest_base'] : slug;
    const label = typeof entry['name'] === 'string' ? entry['name'] : slug;
    types.push({ restBase, label });
  }

  return { ok: true, types };
}

/**
 * Fetches all published pages from `/wp/v2/pages?status=publish&per_page=100`,
 * paginating via `X-WP-TotalPages` until all pages are collected, then builds
 * a nested tree from the `parent` field. Returns top-level nodes (parent=0)
 * with their children nested recursively.
 */
export async function fetchPublishedPages(
  siteUrl: string,
  fetcher: WpFetcher,
): Promise<PagesResult> {
  if (!isValidUrl(siteUrl)) return { ok: false, kind: 'invalid-url' };

  const base = normaliseBase(siteUrl);

  const allRaw: RawPage[] = [];
  let page = 1;
  let totalPages = 1;

  do {
    let res: WpFetchResult;
    try {
      res = await fetcher(
        `${base}/wp-json/wp/v2/pages?status=publish&per_page=100&page=${page}`,
      );
    } catch {
      return { ok: false, kind: 'host-unreachable' };
    }

    if (!res.ok) return { ok: false, kind: 'not-wordpress' };

    if (page === 1) {
      const rawTotal = res.headers.get('X-WP-TotalPages');
      if (rawTotal !== null) {
        const parsed = parseInt(rawTotal, 10);
        if (!Number.isNaN(parsed)) totalPages = parsed;
      }
    }

    let body: unknown;
    try {
      body = await res.json();
    } catch {
      return { ok: false, kind: 'not-wordpress' };
    }

    if (!Array.isArray(body)) return { ok: false, kind: 'not-wordpress' };

    for (const item of body) {
      const raw = decodeRawPage(item);
      if (raw) allRaw.push(raw);
    }

    page++;
  } while (page <= totalPages);

  // ── Build nested tree ───────────────────────────────────────────────────────

  const nodeMap = new Map<number, PageNode>();
  for (const raw of allRaw) {
    nodeMap.set(raw.id, {
      id: raw.id,
      slug: raw.slug,
      title: raw.title,
      link: raw.link,
      parent: raw.parent,
      children: [],
    });
  }

  const roots: PageNode[] = [];
  for (const node of nodeMap.values()) {
    if (node.parent === 0) {
      roots.push(node);
    } else {
      const parentNode = nodeMap.get(node.parent);
      if (parentNode) {
        parentNode.children.push(node);
      } else {
        // Orphaned page (parent not in fetched set) — treat as top-level.
        roots.push(node);
      }
    }
  }

  return { ok: true, pages: roots };
}

/**
 * Fetches all entries for a content type by looping until `X-WP-TotalPages`
 * is exhausted. Each item has nested WP field shapes (title.rendered etc.)
 * flattened for Astro loader consumption.
 */
export async function fetchCollection(
  siteUrl: string,
  restBase: string,
  fetcher: WpFetcher,
): Promise<CollectionResult> {
  if (!isValidUrl(siteUrl)) return { ok: false, kind: 'invalid-url' };

  const base = normaliseBase(siteUrl);
  const items: Record<string, unknown>[] = [];

  let page = 1;
  let totalPages = 1;

  do {
    let res: WpFetchResult;
    try {
      res = await fetcher(
        `${base}/wp-json/wp/v2/${restBase}?per_page=100&page=${page}`,
      );
    } catch {
      return { ok: false, kind: 'host-unreachable' };
    }

    if (!res.ok) return { ok: false, kind: 'not-wordpress' };

    const rawTotal = res.headers.get('X-WP-TotalPages');
    if (page === 1 && rawTotal !== null) {
      const parsed = parseInt(rawTotal, 10);
      if (!Number.isNaN(parsed)) totalPages = parsed;
    }

    let body: unknown;
    try {
      body = await res.json();
    } catch {
      return { ok: false, kind: 'not-wordpress' };
    }

    if (!Array.isArray(body)) return { ok: false, kind: 'not-wordpress' };

    for (const raw of body as unknown[]) {
      if (typeof raw === 'object' && raw !== null) {
        items.push(flattenWpFields(raw as Record<string, unknown>));
      }
    }

    page++;
  } while (page <= totalPages);

  return { ok: true, items };
}

// ── Field inference ───────────────────────────────────────────────────────────

type InferredFieldType = WpFieldMapping['type'];

const FIELD_IMAGE_RE = /\.(png|jpe?g|gif|webp|avif|svg|ico)$/i;
const FIELD_DATE_RE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}|$)/;
const FIELD_COLOR_RE = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FIELD_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function inferWpFieldType(value: unknown): InferredFieldType {
  if (value === null || value === undefined || value === '') return 'empty';
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number') return 'number';
  if (Array.isArray(value)) {
    if (value.length && value.every((v) => v !== null && typeof v === 'object' && !Array.isArray(v)))
      return 'objects';
    return 'list';
  }
  if (typeof value === 'object') return 'object';
  const s = String(value);
  if (FIELD_IMAGE_RE.test(s)) return 'image';
  if (FIELD_COLOR_RE.test(s)) return 'color';
  if (FIELD_DATE_RE.test(s)) return 'date';
  if (s.startsWith('mailto:') || FIELD_EMAIL_RE.test(s)) return 'email';
  if (s.startsWith('tel:')) return 'phone';
  if (/^https?:\/\//.test(s)) return 'link';
  if (s.length > 80 || s.includes('\n')) return 'longtext';
  return 'text';
}

const FIELD_DENYLIST = new Set(['id', 'guid', '_links']);

const PRIORITY_FIELDS = new Set(['title', 'slug', 'date', 'status', 'link', 'excerpt', 'content']);

function humaniseKey(key: string): string {
  return key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export type InferFieldSchemaResult =
  | { ok: true; schema: WpCollectionSchema }
  | { ok: false; kind: ConnectionErrorKind | 'no-entries' };

/**
 * Fetches entries for a content type, infers the field schema, and returns a
 * `WpCollectionSchema`. Type inference runs inline — no import from the
 * renderer-side `cmsSchema.ts` (ADR-0009 cross-process boundary).
 *
 * Returns `{ ok: false; kind: 'no-entries' }` when the content type has zero
 * published entries, or one of the four connection error kinds on fetch failure.
 */
export async function inferFieldSchema(
  siteUrl: string,
  restBase: string,
  fetcher: WpFetcher,
): Promise<InferFieldSchemaResult> {
  const collectionResult = await fetchCollection(siteUrl, restBase, fetcher);
  if (!collectionResult.ok) return { ok: false, kind: collectionResult.kind };

  const { items } = collectionResult;
  if (items.length === 0) return { ok: false, kind: 'no-entries' };

  // Collect per-key: best (non-empty) inferred type and namespace.
  const fieldTypes = new Map<string, InferredFieldType>();
  const fieldNamespaces = new Map<string, WpFieldNamespace>();

  for (const item of items) {
    for (const [key, value] of Object.entries(item)) {
      if (FIELD_DENYLIST.has(key)) continue;

      if (key === 'acf' && value !== null && typeof value === 'object' && !Array.isArray(value)) {
        // Expand ACF sub-fields — assign namespace 'acf'.
        for (const [acfKey, acfValue] of Object.entries(value as Record<string, unknown>)) {
          const existing = fieldTypes.get(acfKey);
          if (existing === undefined || existing === 'empty') {
            fieldTypes.set(acfKey, inferWpFieldType(acfValue));
            fieldNamespaces.set(acfKey, 'acf');
          }
        }
        continue;
      }

      const existing = fieldTypes.get(key);
      if (existing === undefined || existing === 'empty') {
        fieldTypes.set(key, inferWpFieldType(value));
        fieldNamespaces.set(key, 'core');
      }
    }
  }

  const mappings: WpFieldMapping[] = [];
  for (const [key, type] of fieldTypes) {
    const namespace = fieldNamespaces.get(key) ?? 'core';
    const included = namespace === 'acf' || PRIORITY_FIELDS.has(key);
    mappings.push({ key, namespace, type, label: humaniseKey(key), included });
  }

  return {
    ok: true,
    schema: { mappings, inferredAt: new Date().toISOString() },
  };
}
