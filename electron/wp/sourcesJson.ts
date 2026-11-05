// sources.json reader/writer — pure FS layer for the WordPress headless connector.
//
// All file I/O goes through Node's `fs` module directly. No IPC, no Electron,
// no UI. The caller (wp.ts) stamps markSelfWrite before calling any write
// operation so the file watcher does not treat app writes as external edits.

import path from 'node:path';
import fs from 'node:fs';
import type { PageNode } from './wpRestClient.ts';
import type { CmsFieldType } from '../../src/schema/cmsSchema.ts';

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

function isSourcesFile(value: unknown): value is SourcesFile {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Record<string, unknown>)['version'] === 1 &&
    Array.isArray((value as Record<string, unknown>)['sources'])
  );
}

export function readSources(projectPath: string): SourcesFile {
  try {
    const raw = fs.readFileSync(sourcesPath(projectPath), 'utf8');
    const parsed: unknown = JSON.parse(raw);
    return isSourcesFile(parsed) ? parsed : emptyFile();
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
