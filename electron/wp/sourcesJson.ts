// sources.json reader/writer — pure FS layer for the WordPress headless connector.
//
// All file I/O goes through Node's `fs` module directly. No IPC, no Electron,
// no UI. The caller (wp.ts) stamps markSelfWrite before calling any write
// operation so the file watcher does not treat app writes as external edits.

import path from 'node:path';
import fs from 'node:fs';
import type { PageNode } from './wpRestClient.ts';
import type { CmsFieldType } from '../../shared/cmsFieldType.ts';

export type { PageNode };

export interface WpContentTypeRef {
  restBase: string;
  label: string;
}

export type WpFieldNamespace = 'core' | 'acf';

export interface WpFieldMapping {
  key: string;
  namespace: WpFieldNamespace;
  type: Exclude<CmsFieldType, 'code'>;
  label: string;
  included: boolean;
}

export interface WpCollectionSchema {
  mappings: WpFieldMapping[];
  inferredAt: string; // ISO 8601 timestamp
}

export interface SourceEntry {
  id: string;
  type: 'wordpress';
  url: string;
  label?: string;
  enabled?: boolean;
  contentTypes: WpContentTypeRef[];
  pages?: PageNode[];
  schemas?: Record<string, WpCollectionSchema>;
}

export interface SourcesFile {
  version: 1;
  sources: SourceEntry[];
}

const SOURCES_REL = path.join('.atomcrafter', 'sources.json');

function sourcesPath(projectPath: string): string {
  return path.join(projectPath, SOURCES_REL);
}

function emptyFile(): SourcesFile {
  return { version: 1, sources: [] };
}

// ── Decoding ──────────────────────────────────────────────────────────────────
// sources.json is user-editable and every write is read-modify-write, so the
// decoders are lenient: a bad item inside a list is dropped, an optional field
// of the wrong type is treated as absent, and only an entry that can't be
// addressed at all (no id / url, not a WordPress source) is dropped whole.

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Every type a field mapping may carry: all of CmsFieldType except 'code'. */
const MAPPABLE_TYPES = [
  'objects', 'object', 'list', 'boolean', 'number', 'color', 'email',
  'phone', 'link', 'image', 'date', 'longtext', 'text', 'empty',
] as const satisfies readonly Exclude<CmsFieldType, 'code'>[];
// Fails to compile if CmsFieldType grows a member this list doesn't name.
const allMappableTypesListed: Exclude<CmsFieldType, 'code'> extends (typeof MAPPABLE_TYPES)[number]
  ? true
  : never = true;
void allMappableTypesListed;

function isMappableType(value: unknown): value is WpFieldMapping['type'] {
  return MAPPABLE_TYPES.some((t) => t === value);
}

/** Drops the items `decode` rejects; a non-array decodes to []. */
function decodeList<T>(value: unknown, decode: (item: unknown) => T | null): T[] {
  if (!Array.isArray(value)) return [];
  const out: T[] = [];
  for (const item of value) {
    const decoded = decode(item);
    if (decoded !== null) out.push(decoded);
  }
  return out;
}

function decodeContentTypeRef(value: unknown): WpContentTypeRef | null {
  if (!isRecord(value)) return null;
  const { restBase, label } = value;
  if (typeof restBase !== 'string' || typeof label !== 'string') return null;
  return { restBase, label };
}

/** A list of `{ restBase, label }` refs; malformed items dropped, non-array → []. */
export function decodeContentTypes(value: unknown): WpContentTypeRef[] {
  return decodeList(value, decodeContentTypeRef);
}

function decodePageNode(value: unknown): PageNode | null {
  if (!isRecord(value)) return null;
  const { id, slug, title, link, parent, children } = value;
  if (typeof id !== 'number' || typeof slug !== 'string') return null;
  return {
    id,
    slug,
    title: typeof title === 'string' ? title : String(id),
    link: typeof link === 'string' ? link : '',
    parent: typeof parent === 'number' ? parent : 0,
    children: decodeList(children, decodePageNode),
  };
}

function decodeFieldMapping(value: unknown): WpFieldMapping | null {
  if (!isRecord(value)) return null;
  const { key, namespace, type, label, included } = value;
  if (typeof key !== 'string' || typeof label !== 'string') return null;
  if (namespace !== 'core' && namespace !== 'acf') return null;
  if (!isMappableType(type)) return null; // includes the retired 'code' type
  return { key, namespace, type, label, included: included === true };
}

export function decodeCollectionSchema(value: unknown): WpCollectionSchema | null {
  if (!isRecord(value)) return null;
  const { mappings, inferredAt } = value;
  if (typeof inferredAt !== 'string') return null;
  return { mappings: decodeList(mappings, decodeFieldMapping), inferredAt };
}

/**
 * Decodes one stored (or IPC-supplied) WordPress source. Returns null when
 * the entry can't be addressed: no string id or url, or not a WordPress source.
 */
export function decodeSourceEntry(value: unknown): SourceEntry | null {
  if (!isRecord(value)) return null;
  const { id, type, url, label, enabled, contentTypes, pages, schemas } = value;
  if (typeof id !== 'string' || typeof url !== 'string' || type !== 'wordpress') return null;
  const entry: SourceEntry = {
    id,
    type,
    url,
    contentTypes: decodeContentTypes(contentTypes),
  };
  if (typeof label === 'string') entry.label = label;
  if (typeof enabled === 'boolean') entry.enabled = enabled;
  if (pages !== undefined) entry.pages = decodeList(pages, decodePageNode);
  if (isRecord(schemas)) {
    const decoded: Record<string, WpCollectionSchema> = {};
    for (const [restBase, schema] of Object.entries(schemas)) {
      const d = decodeCollectionSchema(schema);
      if (d) decoded[restBase] = d;
    }
    entry.schemas = decoded;
  }
  return entry;
}

function decodeSourcesFile(value: unknown): SourcesFile | null {
  if (!isRecord(value) || value['version'] !== 1) return null;
  if (!Array.isArray(value['sources'])) return null;
  return { version: 1, sources: decodeList(value['sources'], decodeSourceEntry) };
}

export function readSources(projectPath: string): SourcesFile {
  try {
    const raw = fs.readFileSync(sourcesPath(projectPath), 'utf8');
    const parsed: unknown = JSON.parse(raw);
    return decodeSourcesFile(parsed) ?? emptyFile();
  } catch {
    return emptyFile();
  }
}

export function writeSources(projectPath: string, file: SourcesFile): void {
  const p = sourcesPath(projectPath);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(file, null, 2) + '\n', 'utf8');
}

export function addSource(projectPath: string, entry: SourceEntry): SourcesFile {
  const file = readSources(projectPath);
  const updated: SourcesFile = { ...file, sources: [...file.sources, entry] };
  writeSources(projectPath, updated);
  return updated;
}

export function updateSource(
  projectPath: string,
  id: string,
  patch: Partial<Omit<SourceEntry, 'id'>>,
): SourcesFile {
  const file = readSources(projectPath);
  const updated: SourcesFile = {
    ...file,
    sources: file.sources.map((s) => (s.id === id ? { ...s, ...patch } : s)),
  };
  writeSources(projectPath, updated);
  return updated;
}

export function setEnabled(projectPath: string, id: string, enabled: boolean): SourcesFile {
  return updateSource(projectPath, id, { enabled });
}

export function deleteSource(projectPath: string, id: string): SourcesFile {
  const file = readSources(projectPath);
  const updated: SourcesFile = { ...file, sources: file.sources.filter((s) => s.id !== id) };
  writeSources(projectPath, updated);
  return updated;
}
