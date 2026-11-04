// WP REST API client — pure network layer for the WordPress headless connector.
//
// All network calls are routed through the `fetcher` parameter so callers can
// inject a fake HTTP layer in tests (Seam 2). No IPC, no UI, no side effects
// beyond the fetch calls themselves.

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

export interface WpPage {
  id: number;
  title: string;
  path: string;
}

export type PagesResult =
  | { ok: true; pages: WpPage[] }
  | { ok: false; kind: ConnectionErrorKind };

// ── Paginated collection ──────────────────────────────────────────────────────

export type CollectionResult =
  | { ok: true; items: Record<string, unknown>[] }
  | { ok: false; kind: ConnectionErrorKind };

// ── Internals ─────────────────────────────────────────────────────────────────

const INTERNAL_TYPE_DENYLIST = new Set([
  'attachment',
  'nav_menu_item',
  'wp_block',
  'wp_template',
  'wp_template_part',
  'wp_global_styles',
  'wp_navigation',
  'wp_font_family',
  'wp_font_face',
]);

const PAGES_CAP = 20;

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

  if (typeof body !== 'object' || body === null) {
    return { ok: false, kind: 'not-wordpress' };
  }

  // A WP REST API root exposes a `namespace` or `namespaces` field.
  // Absent both → not a WP REST endpoint.
  const root = body as Record<string, unknown>;
  if (!('namespace' in root) && !('namespaces' in root)) {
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

  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, kind: 'not-wordpress' };
  }

  const types: WpContentType[] = [];
  for (const [slug, raw] of Object.entries(body as Record<string, unknown>)) {
    if (INTERNAL_TYPE_DENYLIST.has(slug)) continue;
    if (typeof raw !== 'object' || raw === null) continue;
    const entry = raw as Record<string, unknown>;
    const restBase = typeof entry['rest_base'] === 'string' ? entry['rest_base'] : slug;
    const label = typeof entry['name'] === 'string' ? entry['name'] : slug;
    types.push({ restBase, label });
  }

  return { ok: true, types };
}

/**
 * Fetches `/wp/v2/pages?status=publish&per_page=100`, builds a full URL path
 * for each page from its ancestor chain, and returns up to 20 pages.
 *
 * Example: a page with slug "team" whose parent has slug "about" gets
 * path "/about/team".
 */
export async function fetchPublishedPages(
  siteUrl: string,
  fetcher: WpFetcher,
): Promise<PagesResult> {
  if (!isValidUrl(siteUrl)) return { ok: false, kind: 'invalid-url' };

  const base = normaliseBase(siteUrl);

  let res: WpFetchResult;
  try {
    res = await fetcher(`${base}/wp-json/wp/v2/pages?status=publish&per_page=100`);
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

  if (!Array.isArray(body)) return { ok: false, kind: 'not-wordpress' };

  // Build a lookup map: id → { slug, parent, title }
  interface RawPage {
    id: number;
    slug: string;
    parent: number;
    title: { rendered: string } | string;
  }

  const rawPages = body as RawPage[];
  const byId = new Map<number, RawPage>();
  for (const p of rawPages) {
    if (typeof p.id === 'number') byId.set(p.id, p);
  }

  function buildPath(page: RawPage): string {
    const parts: string[] = [page.slug];
    let current = page;
    while (current.parent && current.parent !== 0) {
      const parent = byId.get(current.parent);
      if (!parent) break;
      parts.unshift(parent.slug);
      current = parent;
    }
    return '/' + parts.join('/');
  }

  function getTitle(raw: RawPage): string {
    if (typeof raw.title === 'string') return raw.title;
    if (typeof raw.title === 'object' && raw.title !== null) return raw.title.rendered;
    return String(raw.id);
  }

  const pages: WpPage[] = rawPages.slice(0, PAGES_CAP).map((p) => ({
    id: p.id,
    title: getTitle(p),
    path: buildPath(p),
  }));

  return { ok: true, pages };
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
