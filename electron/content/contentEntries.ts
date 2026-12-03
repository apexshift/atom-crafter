import fs from 'node:fs';
import path from 'node:path';
import { parseProjectRoot } from '../../shared/domain/paths.ts';
import { projectFs } from '../fs/projectFs.ts';
import * as frontmatter from '../formats/frontmatter.ts';
import * as jsonFormat from '../formats/json.ts';
import * as yamlFormat from '../formats/yaml.ts';
import * as tomlFormat from '../formats/toml.ts';
import * as csvFormat from '../formats/csv.ts';
import * as ndjsonFormat from '../formats/ndjson.ts';
import type { ContentCollection, ContentLoader } from './contentConfig.ts';

// Finding, reading and writing the entries of a content collection.
//
// Where an entry lives depends on the loader (see contentConfig.ts): a glob
// collection keeps one file per entry, a file collection keeps all of them
// inside one data file. What an entry *is* depends on the format that file is
// written in, and no two of those are edited the same way — so every write goes
// through ../formats, which patches the file rather than re-serializing it.
//
// The id is the other half of the problem. Astro derives it differently per
// collection — from the file path, from a field, from the key an object sits
// under — and an id is what every reference() in the project points at. So it
// is computed here, once, and the rules are named rather than assumed.

const MAX_BYTES = 2 * 1024 * 1024;

function writeProjectText(projectPath: string, abs: string, text: string): void {
  const root = path.resolve(projectPath);
  const parsed = parseProjectRoot(root);
  if (!parsed.ok) throw new Error(parsed.error.message);
  const rel = path.relative(root, path.resolve(abs)).split(path.sep).join('/');
  const written = projectFs.write(parsed.value, rel, Buffer.from(text, 'utf8'), {});
  if (!written.ok) throw new Error(written.error.message);
}

export type Locator = Array<string | number>;

export interface EntryEdit {
  path: Locator;
  value?: unknown;
  rename?: string;
}

export interface ContentEntry {
  id: string;
  file: string;
  format: string;
  locator: Locator;
  data: unknown;
  title: string;
  body?: string;
  hasBody?: boolean;
  keyed?: boolean;
  error?: string;
}

export interface ListEntriesResult {
  entries: ContentEntry[];
  readOnly: boolean;
  reason?: string | null;
  idsAreGuesses?: boolean;
  idNote?: string | null;
  shape?: string;
  parsed?: boolean;
  parserNote?: string | null;
}

interface FormatEdit {
  path: Locator;
  value: unknown;
  rename?: string;
}

interface EntryFormat {
  parseData: (text: string) => unknown;
  applyEdits: (text: string, edits: FormatEdit[], options?: { body?: string }) => string;
  DELETE: symbol;
}

const FORMATS: Record<string, EntryFormat> = {
  md: frontmatter,
  mdx: frontmatter,
  mdoc: frontmatter,
  markdown: frontmatter,
  json: jsonFormat,
  yaml: yamlFormat,
  yml: yamlFormat,
  toml: tomlFormat,
  csv: csvFormat,
  ndjson: ndjsonFormat,
};

const extensionOf = (file: string): string => (file.split('.').pop() || '').toLowerCase();
export const formatFor = (file: string): EntryFormat | null => FORMATS[extensionOf(file)] ?? null;
export const formatName = (file: string): string => {
  const ext = extensionOf(file);
  return FORMATS[ext] === frontmatter ? 'frontmatter' : ext;
};

const toPosix = (p: string): string => p.split(path.sep).join('/');
const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

function loaderOf(collection: ContentCollection): ContentLoader {
  const loader = collection.loader;
  if (loader && typeof loader === 'object') return loader;
  return { kind: 'none' };
}

// A glob pattern as a regular expression: `**` crosses folders, `*` does not,
// and `{a,b}` is a choice. Enough for the patterns a content config writes.
export function globToRegExp(pattern: string): RegExp {
  let out = '';
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '*') {
      if (pattern[i + 1] === '*') {
        out += pattern[i + 2] === '/' ? '(?:.*\\/)?' : '.*';
        i += pattern[i + 2] === '/' ? 2 : 1;
      } else out += '[^/]*';
    } else if (ch === '{') {
      const close = pattern.indexOf('}', i);
      out += `(?:${pattern
        .slice(i + 1, close >= 0 ? close : pattern.length)
        .split(',')
        .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('|')})`;
      i = close >= 0 ? close : pattern.length;
    } else if (ch === '?') out += '[^/]';
    else if (ch !== undefined) out += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${out}$`);
}

function walkFiles(dir: string, base: string = dir, out: string[] = []): string[] {
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, base, out);
    else out.push(toPosix(path.relative(base, full)));
  }
  return out;
}

// The title an entry shows in a list. Its own name if it has one, its id
// otherwise — an id is always something, which is more than can be said for a
// record whose fields are all optional.
const TITLE_KEYS = ['title', 'name', 'label', 'heading', 'question', 'siteName', 'quote'] as const;
function titleOf(data: unknown, id: string): string {
  if (isPlainObject(data)) {
    for (const key of TITLE_KEYS) {
      const value = data[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
  }
  return id;
}

/**
 * Every entry of one collection, as { id, file, format, locator, data, body }.
 * `locator` is the path to the record inside its file, empty for a collection
 * that keeps one file per entry.
 */
export function listEntries(projectPath: string, collection: ContentCollection): ListEntriesResult {
  const loader = loaderOf(collection);
  if (loader.kind === 'glob') return globEntries(projectPath, collection);
  if (loader.kind === 'file') return fileEntries(projectPath, collection);
  return { entries: [], readOnly: true, reason: readOnlyReason(collection) };
}

function readOnlyReason(collection: ContentCollection): string | null {
  const loader = loaderOf(collection);
  if (loader.kind === 'custom') {
    return `${collection.name} is built by a loader in this project, not stored in a file. Its entries are rebuilt from scratch on every sync, so anything written here would be overwritten.`;
  }
  return null;
}

function patternsOf(pattern: unknown): string[] {
  if (typeof pattern === 'string') return [pattern];
  if (Array.isArray(pattern)) return pattern.filter((p): p is string => typeof p === 'string');
  return [];
}

function globEntries(projectPath: string, collection: ContentCollection): ListEntriesResult {
  const loader = loaderOf(collection);
  const base = typeof loader.base === 'string' ? loader.base : '.';
  const root = path.resolve(projectPath, base.replace(/^\.\//, ''));
  const matchers = patternsOf(loader.pattern).map(globToRegExp);
  const files = walkFiles(root).filter((rel) => matchers.some((re) => re.test(rel)));
  files.sort();

  const entries: ContentEntry[] = [];
  for (const rel of files) {
    const abs = path.join(root, rel);
    const format = formatFor(rel);
    if (!format) continue;
    let text = '';
    try {
      if (fs.statSync(abs).size > MAX_BYTES) continue;
      text = fs.readFileSync(abs, 'utf8');
    } catch {
      continue;
    }
    const entry: ContentEntry = {
      // Astro's own rule: the path under the base, without its extension.
      id: rel.replace(/\.[^./]+$/, ''),
      file: toPosix(path.relative(projectPath, abs)),
      format: formatName(rel),
      locator: [],
      data: {},
      title: '',
    };
    try {
      if (format === frontmatter) {
        const parsed = frontmatter.parse(text);
        entry.data = parsed.data || {};
        entry.body = parsed.body;
        entry.hasBody = true;
      } else {
        entry.data = format.parseData(text);
      }
    } catch (err) {
      entry.error = String(err instanceof Error ? err.message : err);
      entry.data = {};
    }
    entry.title = titleOf(entry.data, entry.id);
    entries.push(entry);
  }

  const generated = !!loader.generateId;
  const result: ListEntriesResult = {
    entries,
    readOnly: false,
    // The id is not the file path, and nothing outside the loader knows the
    // rule it uses — so an id shown here is a guess, and renaming the file is
    // not what renames the entry.
    idsAreGuesses: generated,
  };
  if (generated) {
    result.idNote = `${collection.name} builds its ids in the loader, from the entry's own fields. The ids shown are the file paths, which is not what other collections reference.`;
  } else {
    result.idNote = null;
  }
  return result;
}

interface LocatedRecord {
  id: string;
  idKey: string | null;
  locator: Locator;
  record: Record<string, unknown>;
  keyed?: boolean;
}

interface LocateRecordsResult {
  shape: string;
  records: LocatedRecord[];
}

// Where the records are inside a data file, and what identifies each one.
//   [ { id: … } ]        → the id field, addressed by position
//   { key: { … } }       → the key itself
//   anything else        → any object with an id, wherever it sits, which is
//                          what a parser-shaped file looks like
export function locateRecords(data: unknown): LocateRecordsResult {
  if (Array.isArray(data)) {
    if (!data.length || !data.every(isPlainObject)) return { shape: 'array', records: [] };
    return {
      shape: 'array',
      records: data.map((record, index) => ({
        id: typeof record['id'] === 'string' ? record['id'] : String(index),
        idKey: typeof record['id'] === 'string' ? 'id' : null,
        locator: [index],
        record,
      })),
    };
  }
  if (!isPlainObject(data)) return { shape: 'unknown', records: [] };

  const keys = Object.keys(data).filter((k) => k !== '$schema');
  if (keys.length && keys.every((k) => {
    const child = data[k];
    return isPlainObject(child);
  })) {
    return {
      shape: 'keyed',
      records: keys.map((key) => {
        const record = data[key];
        if (!isPlainObject(record)) {
          return { id: key, idKey: null, keyed: true, locator: [key], record: {} };
        }
        return { id: key, idKey: null, keyed: true, locator: [key], record };
      }),
    };
  }

  // Nested: the file groups its records under something. Every object with a
  // string id counts, wherever it is — which is how a grouped file (categories
  // holding questions) comes apart without knowing what the grouping means.
  const records: LocatedRecord[] = [];
  const visit = (node: unknown, locator: Locator): void => {
    if (Array.isArray(node)) {
      node.forEach((item, index) => visit(item, [...locator, index]));
      return;
    }
    if (!isPlainObject(node)) return;
    if (typeof node['id'] === 'string' && locator.length) {
      records.push({ id: node['id'], idKey: 'id', locator, record: node });
      return;
    }
    for (const [key, value] of Object.entries(node)) visit(value, [...locator, key]);
  };
  visit(data, []);
  return { shape: records.length ? 'nested' : 'single', records };
}

function fileEntries(projectPath: string, collection: ContentCollection): ListEntriesResult {
  const loader = loaderOf(collection);
  const fileRel = typeof loader.file === 'string' ? loader.file : '';
  const rel = toPosix(fileRel).replace(/^\.\//, '');
  const abs = path.resolve(projectPath, rel);
  const format = formatFor(rel);
  if (!format) {
    return {
      entries: [],
      readOnly: true,
      reason: `AtomCrafter cannot read ${path.extname(rel)} data files yet.`,
    };
  }
  let text = '';
  try {
    if (fs.statSync(abs).size > MAX_BYTES) {
      return { entries: [], readOnly: true, reason: 'This file is too large to edit here.' };
    }
    text = fs.readFileSync(abs, 'utf8');
  } catch (err) {
    return {
      entries: [],
      readOnly: true,
      reason: `Could not read ${rel} — ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  let data: unknown;
  try {
    data = format.parseData(text);
  } catch (err) {
    return {
      entries: [],
      readOnly: true,
      reason: `${rel} could not be parsed — ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const { shape, records } = locateRecords(data);
  const entries: ContentEntry[] = records.map(({ id, locator, record, keyed }) => {
    const entry: ContentEntry = {
      id,
      file: rel,
      format: formatName(rel),
      locator,
      data: record,
      title: titleOf(record, id),
    };
    if (keyed) entry.keyed = true;
    return entry;
  });

  const parsed = !!loader.parser;
  const result: ListEntriesResult = {
    entries,
    readOnly: false,
    shape,
    // A parser stands between the file and the entries, so some of what an
    // entry holds was never in the file — and the fields it invented cannot be
    // written back through it.
    parsed,
  };
  if (parsed) {
    result.parserNote = `${collection.name} is parsed by a function in the content config before Astro sees it. Fields that are not in the file itself were made by that parser: they are shown, but editing one here would have nowhere to go.`;
  } else {
    result.parserNote = null;
  }
  return result;
}

/**
 * Applies edits to one entry. `edits` are { path, value } against the entry's
 * own data — the locator that puts it inside its file is added here — plus an
 * optional `body` for the formats that have one.
 */
export function writeEntry(
  projectPath: string,
  entry: { file: string; locator?: Locator },
  edits: EntryEdit[],
  { body }: { body?: string } = {}
): { ok: true; changed: boolean } {
  const abs = path.resolve(projectPath, entry.file);
  const format = formatFor(entry.file);
  if (!format) throw new Error(`AtomCrafter cannot write ${path.extname(entry.file)} files.`);
  const text = fs.readFileSync(abs, 'utf8');

  const locator = entry.locator || [];
  const prefixed: FormatEdit[] = edits.map((edit) => {
    // A rename names a key rather than setting a value, so it carries no value
    // at all — and must not be read as one being cleared.
    if (edit.rename !== undefined) {
      return { path: [...locator, ...edit.path], rename: edit.rename, value: undefined };
    }
    return {
      path: [...locator, ...edit.path],
      value: edit.value === undefined ? format.DELETE : edit.value,
    };
  });

  const next =
    format === frontmatter
      ? frontmatter.applyEdits(text, prefixed, body === undefined ? {} : { body })
      : format.applyEdits(text, prefixed);
  if (next === text) return { ok: true, changed: false };
  writeProjectText(projectPath, abs, next);
  return { ok: true, changed: true };
}

/**
 * How many entries a collection has, without reading them. The panel shows a
 * count next to every collection, and parsing a hundred markdown files to draw
 * a number is a cost with nothing to show for it.
 */
export function countEntries(projectPath: string, collection: ContentCollection): number {
  const loader = loaderOf(collection);
  if (loader.kind === 'glob') {
    const base = typeof loader.base === 'string' ? loader.base : '.';
    const root = path.resolve(projectPath, base.replace(/^\.\//, ''));
    const matchers = patternsOf(loader.pattern).map(globToRegExp);
    return walkFiles(root).filter((rel) => matchers.some((re) => re.test(rel))).length;
  }
  if (loader.kind === 'file') {
    try {
      return listEntries(projectPath, collection).entries.length;
    } catch {
      return 0;
    }
  }
  return 0;
}

export interface CreateEntryResult {
  file: string;
  id: string;
}

function inferExtension(root: string, loader: ContentLoader): string | null {
  const matchers = patternsOf(loader.pattern).map(globToRegExp);
  const files = walkFiles(root).filter((rel) => matchers.some((re) => re.test(rel)));
  if (!files.length) return null;
  const counts: Record<string, number> = {};
  for (const f of files) {
    const ext = extensionOf(f);
    if (FORMATS[ext]) counts[ext] = (counts[ext] || 0) + 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

function generateSlug(dir: string, ext: string): string {
  const existing = new Set(
    walkFiles(dir)
      .map((f) => f.split('/').pop() || '')
  );
  for (let n = 1; n <= 9999; n++) {
    const name = `untitled-${n}.${ext}`;
    if (!existing.has(name)) return name;
  }
  return `untitled-${Date.now()}.${ext}`;
}

function defaultsFromSchema(schema: unknown): Record<string, unknown> {
  if (!isPlainObject(schema)) return {};
  const properties = isPlainObject(schema['properties']) ? schema['properties'] : {};
  const required = Array.isArray(schema['required']) ? (schema['required'] as string[]) : [];
  const result: Record<string, unknown> = {};
  for (const key of required) {
    const prop = isPlainObject(properties[key]) ? (properties[key] as Record<string, unknown>) : {};
    if ('default' in prop) {
      result[key] = prop['default'];
    } else {
      const type = prop['type'];
      if (type === 'string') result[key] = '';
      else if (type === 'number' || type === 'integer') result[key] = 0;
      else if (type === 'boolean') result[key] = false;
      else if (type === 'array') result[key] = [];
    }
  }
  return result;
}

function scaffoldContent(ext: string, schema: unknown): string {
  const data = defaultsFromSchema(schema);
  const format = FORMATS[ext];
  if (!format) return '';
  const edits = Object.entries(data).map(([key, value]) => ({ path: [key], value }));
  if (format === frontmatter) {
    return frontmatter.applyEdits('', edits, {});
  }
  try {
    return format.applyEdits(ext === 'json' ? '{}' : '', edits);
  } catch {
    return ext === 'json' ? '{}' : '';
  }
}

/**
 * Creates a new entry file in a glob collection. Infers the file extension from
 * existing entries (or falls back to `md`), generates an `untitled-N` slug that
 * does not collide, scaffolds required schema fields, and writes the file.
 */
export function createEntry(
  projectPath: string,
  collection: ContentCollection,
  options: { format?: string } = {}
): CreateEntryResult {
  const loader = loaderOf(collection);
  if (loader.kind !== 'glob') throw new Error(`${collection.name} does not support entry creation.`);
  const base = typeof loader.base === 'string' ? loader.base : '.';
  const root = path.resolve(projectPath, base.replace(/^\.\//, ''));
  const ext = options.format || inferExtension(root, loader) || 'md';
  const slug = generateSlug(root, ext);
  const content = scaffoldContent(ext, collection.schema);
  fs.mkdirSync(root, { recursive: true });
  const abs = path.join(root, slug);
  writeProjectText(projectPath, abs, content);
  const file = toPosix(path.relative(projectPath, abs));
  const id = toPosix(path.relative(root, abs)).replace(/\.[^./]+$/, '');
  return { file, id };
}

/**
 * The files a content collection already owns. They are edited through their
 * schema, not as loose JSON, so the file-based editor leaves them alone rather
 * than offering a second way in with different rules.
 */
export function coveredPaths(collections: ContentCollection[]): { files: string[]; dirs: string[] } {
  const files: string[] = [];
  const dirs: string[] = [];
  for (const collection of collections) {
    const loader = loaderOf(collection);
    if (loader.kind === 'file' && typeof loader.file === 'string') {
      files.push(toPosix(loader.file).replace(/^\.\//, ''));
    }
    if (loader.kind === 'glob' && typeof loader.base === 'string') {
      dirs.push(toPosix(loader.base).replace(/^\.\//, '').replace(/\/$/, ''));
    }
  }
  return { files, dirs };
}
