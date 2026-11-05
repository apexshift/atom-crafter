// Turns the JSON files under src/ into something a CMS can show: a collection
// of items, each with typed fields. Nothing here is configured — the shape is
// inferred from the data that's already in the file, so a designer can edit
// content without knowing it's JSON.

const IMAGE_RE = /\.(png|jpe?g|gif|webp|avif|svg|ico)$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}|$)/;
const COLOR_RE = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type CmsFieldType =
  | 'code'
  | 'objects'
  | 'object'
  | 'list'
  | 'boolean'
  | 'number'
  | 'color'
  | 'email'
  | 'phone'
  | 'link'
  | 'image'
  | 'date'
  | 'longtext'
  | 'text'
  | 'empty';

export type CmsExpr = { [EXPR_KEY]: string };

export type CmsValue = unknown;

export type CmsPlainObject = Record<string, CmsValue>;

export type CmsFileInput = {
  rel: string;
  name: string;
  dir?: string;
  error?: string | null;
  data?: CmsValue;
};

export type CmsCollection = {
  rel: string;
  name: string;
  dir?: string;
  label: string;
  error: string | null;
  items: CmsValue[];
  single: boolean;
  rootKey: string | null;
  raw?: CmsPlainObject;
};

export type CmsField = {
  key: string;
  label: string;
  type: CmsFieldType;
};

export type CmsPath = readonly string[];

export type CmsObjectTransform = (obj: CmsPlainObject) => CmsPlainObject;

const isPlainObject = (v: unknown): v is CmsPlainObject =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * A value the CMS carries as source rather than data: `{ __expr: "new
 * Date().getFullYear() - FOUNDED" }`. Anything in a data file or a page's
 * frontmatter that isn't a literal arrives this way, so it can still be seen
 * and edited — as code — instead of being invisible. Written back verbatim.
 * The same marker is produced and consumed in electron/jsCollections.js.
 */
export const EXPR_KEY = '__expr' as const;
export const isExpr = (v: unknown): v is CmsExpr =>
  isPlainObject(v) && typeof v[EXPR_KEY] === 'string';

// Field types, most specific first. When items disagree about a field (one has
// a short string, another a paragraph) the earlier type wins.
const TYPE_RANK: CmsFieldType[] = [
  'code',
  'objects',
  'object',
  'list',
  'boolean',
  'number',
  'color',
  'email',
  'phone',
  'link',
  'image',
  'date',
  'longtext',
  'text',
  'empty',
];

export function inferType(value: CmsValue): CmsFieldType {
  if (isExpr(value)) return 'code';
  if (value === null || value === undefined || value === '') return 'empty';
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number') return 'number';
  if (Array.isArray(value)) {
    if (value.length && value.every(isPlainObject)) return 'objects';
    return 'list';
  }
  if (isPlainObject(value)) return 'object';
  const s = String(value);
  if (IMAGE_RE.test(s)) return 'image';
  if (COLOR_RE.test(s)) return 'color';
  if (DATE_RE.test(s)) return 'date';
  if (s.startsWith('mailto:') || EMAIL_RE.test(s)) return 'email';
  if (s.startsWith('tel:')) return 'phone';
  // Only absolute URLs — a relative path is as likely to be a slug or a
  // filename as a link, and a URL input would fight the user over it.
  if (/^https?:\/\//.test(s)) return 'link';
  if (s.length > 80 || s.includes('\n')) return 'longtext';
  return 'text';
}

// Human label for a file or key: "site-settings.json" → "Site settings",
// "featuredImage" → "Featured image".
export function labelize(raw: unknown): string {
  const base = String(raw).replace(/\.json$/i, '');
  const words = base
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
  if (!words) return base;
  return words.charAt(0).toUpperCase() + words.slice(1).toLowerCase();
}

// How a file maps onto a collection:
//   [ {...}, {...} ]              → a list of items
//   { "posts": [ {...} ] }        → the same, remembering the wrapper key
//   { "title": "...", ... }       → one item (a settings file)
// Files whose object has several arrays stay a single item, so each array
// shows up as its own repeater field rather than guessing which one is "the"
// collection.
export function collectionOf(file: CmsFileInput): CmsCollection {
  const base = {
    rel: file.rel,
    name: file.name,
    // Only when present — `dir` is optional, and exactOptionalPropertyTypes
    // won't let it be set to undefined.
    ...(file.dir !== undefined ? { dir: file.dir } : {}),
    label: labelize(file.name),
    error: file.error || null,
  };
  const data = file.data;
  if (file.error || data === undefined) return { ...base, items: [], single: false, rootKey: null };

  if (Array.isArray(data)) {
    return { ...base, rootKey: null, items: data, single: false };
  }
  if (isPlainObject(data)) {
    const arrayKeys = Object.keys(data).filter((k) => Array.isArray(data[k]));
    const onlyKey = arrayKeys[0];
    const nested = onlyKey ? data[onlyKey] : undefined;
    if (arrayKeys.length === 1 && onlyKey && Array.isArray(nested) && nested.every(isPlainObject)) {
      // `raw` keeps the wrapper's other keys so writing back doesn't drop them.
      return {
        ...base,
        rootKey: onlyKey,
        raw: data,
        items: nested,
        single: false,
      };
    }
    return { ...base, rootKey: null, items: [data], single: true };
  }
  // A bare string/number at the top level: one item holding that value.
  return { ...base, rootKey: null, items: [data], single: true };
}

// Puts edited items back in the shape the file had.
export function reassemble(collection: CmsCollection, items: CmsValue[]): CmsValue {
  if (collection.single) return items[0] ?? {};
  if (collection.rootKey) return { ...(collection.raw || {}), [collection.rootKey]: items };
  return items;
}

// The fields of a collection: the union of every item's keys, in the order
// they first appear, with a type inferred from the values present.
export function fieldsOf(items: CmsValue[]): CmsField[] {
  const order: string[] = [];
  const types = new Map<string, CmsFieldType>();
  for (const item of items) {
    if (!isPlainObject(item)) continue;
    for (const [key, value] of Object.entries(item)) {
      if (!types.has(key)) {
        order.push(key);
        types.set(key, inferType(value));
      } else {
        const seen = types.get(key)!;
        const next = inferType(value);
        if (next !== 'empty' && (seen === 'empty' || TYPE_RANK.indexOf(next) < TYPE_RANK.indexOf(seen))) {
          types.set(key, next);
        }
      }
    }
  }
  return order.map((key) => ({ key, label: labelize(key), type: types.get(key)! }));
}

const TITLE_KEYS = ['name', 'title', 'label', 'heading', 'headline', 'question', 'slug', 'id', 'key'];

// What to call an item in the list. Falls back to the first short string.
export function titleOf(item: CmsValue, index: number): string {
  if (!isPlainObject(item)) {
    // A list of plain values labels itself; blank ones still need a handle.
    const own = String(item ?? '').trim();
    return own || `Item ${index + 1}`;
  }
  for (const key of TITLE_KEYS) {
    const v = item[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  for (const v of Object.values(item)) {
    if (typeof v === 'string' && v.trim() && v.length <= 60) return v.trim();
  }
  return `Item ${index + 1}`;
}

// A blank value of the same shape, so "New item" arrives with the collection's
// fields already in place instead of an empty object.
export function blankLike(value: CmsValue): CmsValue {
  const type = inferType(value);
  if (type === 'boolean') return false;
  if (type === 'number') return 0;
  if (type === 'objects') return [];
  if (type === 'list') return [];
  if (type === 'object' && isPlainObject(value)) {
    const out: CmsPlainObject = {};
    for (const [k, v] of Object.entries(value)) out[k] = blankLike(v);
    return out;
  }
  return '';
}

export function blankItem(items: CmsValue[]): CmsValue {
  const template = items.find(isPlainObject);
  if (!template) {
    // A collection of plain values (["Halcyon", "Verdant"]) gets another
    // value of the same kind, not an empty object.
    const sample = items.find((i) => i !== null && i !== undefined);
    return sample === undefined ? {} : blankLike(sample);
  }
  const out: CmsPlainObject = {};
  for (const field of fieldsOf(items)) {
    const sample = items.find((i) => isPlainObject(i) && i[field.key] !== undefined);
    out[field.key] = blankLike(sample && isPlainObject(sample) ? sample[field.key] : '');
  }
  return out;
}

// A typed-in field name becomes a JS-friendly key, so the code that reads the
// file gets `client.jobTitle` rather than `client["Job title"]`.
export function keyFor(name: unknown): string {
  const words = String(name)
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return '';
  return words
    .map((w, i) => (i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join('');
}

export function emptyValueFor(type: CmsFieldType | string): CmsValue {
  if (type === 'code') return { [EXPR_KEY]: '' };
  if (type === 'boolean') return false;
  if (type === 'number') return 0;
  if (type === 'list' || type === 'objects') return [];
  if (type === 'object') return {};
  return '';
}

// Copies an item, giving slug-ish fields a distinct value so duplicates don't
// collide on routes that use them.
export function duplicateItem(item: CmsValue): CmsValue {
  const copy: CmsValue = JSON.parse(JSON.stringify(item));
  if (isPlainObject(copy)) {
    for (const key of ['slug', 'id']) {
      if (typeof copy[key] === 'string' && copy[key]) copy[key] = `${copy[key]}-copy`;
    }
    for (const key of ['name', 'title']) {
      if (typeof copy[key] === 'string' && copy[key]) {
        copy[key] = `${copy[key]} copy`;
        break;
      }
    }
  }
  return copy;
}

export { isPlainObject };

// ---------------------------------------------------------------------------
// Schema edits — the collection's shape, changed across every item at once.
// A `path` addresses a level: [] is the item itself, ['team'] the objects
// inside each item's `team` array (or its `team` group).
// ---------------------------------------------------------------------------

// Every object living at `path`, for reading the fields defined there.
export function objectsAt(items: CmsValue[], path: CmsPath): CmsPlainObject[] {
  let current = items.filter(isPlainObject);
  for (const key of path) {
    const next: CmsPlainObject[] = [];
    for (const obj of current) {
      const value = obj[key];
      if (Array.isArray(value)) next.push(...value.filter(isPlainObject));
      else if (isPlainObject(value)) next.push(value);
    }
    current = next;
  }
  return current;
}

export const fieldsAt = (items: CmsValue[], path: CmsPath): CmsField[] =>
  fieldsOf(objectsAt(items, path));

function transformAt(value: CmsValue, path: CmsPath, fn: CmsObjectTransform): CmsValue {
  if (!path.length) return isPlainObject(value) ? fn(value) : value;
  if (!isPlainObject(value)) return value;
  const [key, ...rest] = path;
  if (key === undefined) return value;
  const child = value[key];
  if (child === undefined) return value;
  return {
    ...value,
    [key]: Array.isArray(child)
      ? child.map((c) => transformAt(c, rest, fn))
      : transformAt(child, rest, fn),
  };
}

export function applyToItems(items: CmsValue[], path: CmsPath, fn: CmsObjectTransform): CmsValue[] {
  return items.map((item) => transformAt(item, path, fn));
}

// Renaming rebuilds the object so the field keeps its position in the file.
export const renameKey =
  (from: string, to: string): CmsObjectTransform =>
  (obj) => {
    if (!(from in obj) || from === to) return obj;
    const out: CmsPlainObject = {};
    for (const [k, v] of Object.entries(obj)) out[k === from ? to : k] = v;
    return out;
  };

export const dropKey =
  (key: string): CmsObjectTransform =>
  (obj) => {
    if (!(key in obj)) return obj;
    const out = { ...obj };
    delete out[key];
    return out;
  };

export const putKey =
  (key: string, type: CmsFieldType | string): CmsObjectTransform =>
  (obj) =>
    key in obj ? obj : { ...obj, [key]: emptyValueFor(type) };

export const orderKeys =
  (keys: readonly string[]): CmsObjectTransform =>
  (obj) => {
    const out: CmsPlainObject = {};
    for (const k of keys) if (k in obj) out[k] = obj[k];
    for (const k of Object.keys(obj)) if (!(k in out)) out[k] = obj[k];
    return out;
  };
