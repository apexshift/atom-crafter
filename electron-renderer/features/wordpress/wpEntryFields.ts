// consumer: WpCollectionView and its tabs — WP entry field rules.
// Which fields of a WordPress REST entry are worth showing, and in what order.
// Shared by the Browse detail (what to render) and the Fields tab (what can
// still be mapped).

import type { CmsFieldType } from '../../../shared/cmsFieldType.ts';
import type { WpFieldMapping } from '../../platform/ipc';

export type WpEntry = Record<string, unknown>;

/** Core WP REST fields shown first. */
const PRIORITY_FIELDS = ['title', 'slug', 'date', 'status', 'link', 'excerpt', 'content'];

/**
 * Plugin namespaces that contain custom field objects — flattened into their
 * own labelled section in the detail view.
 *   acf          → Advanced Custom Fields
 *   meta         → Metabox / WP core meta
 *   yoast_head_json → Yoast SEO structured data
 *   rank_math    → RankMath SEO
 *   rank_math_seo→ RankMath (alternate key)
 */
const PLUGIN_SECTIONS: { key: string; label: string }[] = [
  { key: 'acf',             label: 'ACF' },
  { key: 'meta',            label: 'Meta' },
  { key: 'yoast_head_json', label: 'Yoast SEO' },
  { key: 'rank_math',       label: 'RankMath' },
  { key: 'rank_math_seo',   label: 'RankMath SEO' },
];

const PLUGIN_KEYS = new Set(PLUGIN_SECTIONS.map((s) => s.key));

/** Fields to suppress entirely — raw HTML blobs and internal WP noise. */
const SUPPRESS_FIELDS = new Set(['_links', 'guid', 'yoast_head', 'yoast_breadcrumbs']);

export type WpMappableType = Exclude<CmsFieldType, 'code'>;

/** Field types available in WP field mappings (excludes 'code'). */
export const WP_FIELD_TYPES: Array<Exclude<CmsFieldType, 'code' | 'empty' | 'objects'>> = [
  'text', 'longtext', 'number', 'boolean', 'date', 'image', 'link', 'email', 'phone', 'color', 'list', 'object',
];

/** A `<select>` value back to the field type it names, if it names one. */
export function wpFieldTypeOf(value: string): WpMappableType | undefined {
  return WP_FIELD_TYPES.find((t) => t === value);
}

export function titleOf(entry: WpEntry, index: number): string {
  if (typeof entry['title'] === 'string' && entry['title']) return entry['title'];
  if (typeof entry['slug'] === 'string' && entry['slug']) return entry['slug'];
  if (typeof entry['id'] !== 'undefined') return String(entry['id']);
  return `Entry ${index + 1}`;
}

export function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, '').trim();
}

export function asDisplayString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

/** Core scalar fields: priority first, then the rest, minus plugin namespaces and noise. */
export function coreFieldKeys(entry: WpEntry): string[] {
  const excluded = new Set([...SUPPRESS_FIELDS, ...PLUGIN_KEYS, ...PRIORITY_FIELDS]);
  const prioritized = PRIORITY_FIELDS.filter((k) => k in entry);
  const rest = Object.keys(entry).filter((k) => !excluded.has(k) && typeof entry[k] !== 'object');
  return [...prioritized, ...rest];
}

/** Plugin sections present in this entry. */
export function pluginSectionsOf(entry: WpEntry): { key: string; label: string }[] {
  return PLUGIN_SECTIONS.filter((s) => s.key in entry && entry[s.key] !== null);
}

/** Field keys on the first entry (core, then `acf.*`) that no mapping covers yet. */
export function unmappedFieldKeys(
  entries: WpEntry[],
  mappings: WpFieldMapping[] | null,
): string[] {
  if (!entries.length) return [];
  const mappedKeys = new Set(mappings?.map((m) => m.key) ?? []);
  const first = entries[0] ?? {};
  const keys: string[] = [];
  // core fields
  for (const k of Object.keys(first)) {
    if (!SUPPRESS_FIELDS.has(k) && !PLUGIN_KEYS.has(k) && !mappedKeys.has(k)) {
      keys.push(k);
    }
  }
  // acf fields
  const acf = first['acf'];
  if (acf && typeof acf === 'object' && !Array.isArray(acf)) {
    for (const k of Object.keys(acf as Record<string, unknown>)) {
      const compositeKey = `acf.${k}`;
      if (!mappedKeys.has(compositeKey)) keys.push(compositeKey);
    }
  }
  return keys;
}
