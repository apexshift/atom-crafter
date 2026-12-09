// @vitest-environment node
// sources.json reader/writer — Seam 4 tests (file tree shape assertions).
//
// Covers: read on missing file, read on corrupt file, round-trip write→read,
// addSource, updateSource, setEnabled, deleteSource, WpCollectionSchema persistence.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, test, expect } from 'vitest';
import {
  readSources,
  writeSources,
  addSource,
  updateSource,
  setEnabled,
  deleteSource,
} from '../../electron-main/wp/sourcesJson.ts';
import type { SourceEntry, SourcesFile, WpCollectionSchema } from '../../electron-main/wp/sourcesJson.ts';

// ── Fixtures ──────────────────────────────────────────────────────────────────

function makeEntry(overrides: Partial<SourceEntry> = {}): SourceEntry {
  return {
    id: 'site-1',
    type: 'wordpress',
    url: 'https://example.com',
    contentTypes: [{ restBase: 'posts', label: 'Posts' }],
    ...overrides,
  };
}

// ── Temp directory lifecycle ──────────────────────────────────────────────────

const tmpDirs: string[] = [];

function makeTmp(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atom-crafter-test-'));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tmpDirs.splice(0)) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // best-effort cleanup
    }
  }
});

// ── readSources ───────────────────────────────────────────────────────────────

describe('readSources', () => {
  test('returns empty file when sources.json does not exist', () => {
    const dir = makeTmp();
    expect(readSources(dir)).toEqual({ version: 1, sources: [] });
  });

  test('returns empty file when sources.json contains invalid JSON', () => {
    const dir = makeTmp();
    fs.mkdirSync(path.join(dir, '.atomcrafter'));
    fs.writeFileSync(path.join(dir, '.atomcrafter', 'sources.json'), 'not json', 'utf8');
    expect(readSources(dir)).toEqual({ version: 1, sources: [] });
  });

  test('returns empty file when JSON does not match schema', () => {
    const dir = makeTmp();
    fs.mkdirSync(path.join(dir, '.atomcrafter'));
    fs.writeFileSync(
      path.join(dir, '.atomcrafter', 'sources.json'),
      JSON.stringify({ version: 2, sources: [] }),
      'utf8',
    );
    expect(readSources(dir)).toEqual({ version: 1, sources: [] });
  });

  test('decodes entries: drops unaddressable ones and malformed parts, keeps the rest', () => {
    const dir = makeTmp();
    fs.mkdirSync(path.join(dir, '.atomcrafter'));
    fs.writeFileSync(
      path.join(dir, '.atomcrafter', 'sources.json'),
      JSON.stringify({
        version: 1,
        sources: [
          null,
          { type: 'wordpress', url: 'https://no-id.example', contentTypes: [] },
          { id: 'other', type: 'rss', url: 'https://x.example', contentTypes: [] },
          {
            id: 'site-1',
            type: 'wordpress',
            url: 'https://example.com',
            label: 42,
            enabled: 'yes',
            contentTypes: [{ restBase: 'posts', label: 'Posts' }, { restBase: 7 }, null],
            pages: [
              { id: 1, slug: 'home', title: 'Home', link: '/', parent: 0, children: [{ id: 'x' }] },
              { slug: 'no-id' },
            ],
            schemas: {
              posts: {
                inferredAt: '2026-01-01T00:00:00.000Z',
                mappings: [
                  { key: 'title', namespace: 'core', type: 'text', label: 'Title', included: true },
                  { key: 'body', namespace: 'core', type: 'code', label: 'Body', included: true },
                  { key: 'x', namespace: 'other', type: 'text', label: 'X', included: true },
                ],
              },
              broken: 'nope',
            },
          },
        ],
      }),
      'utf8',
    );
    expect(readSources(dir)).toEqual({
      version: 1,
      sources: [
        {
          id: 'site-1',
          type: 'wordpress',
          url: 'https://example.com',
          contentTypes: [{ restBase: 'posts', label: 'Posts' }],
          pages: [{ id: 1, slug: 'home', title: 'Home', link: '/', parent: 0, children: [] }],
          schemas: {
            posts: {
              inferredAt: '2026-01-01T00:00:00.000Z',
              mappings: [{ key: 'title', namespace: 'core', type: 'text', label: 'Title', included: true }],
            },
          },
        },
      ],
    });
  });

  test('returns parsed file when sources.json is valid', () => {
    const dir = makeTmp();
    const file: SourcesFile = { version: 1, sources: [makeEntry()] };
    fs.mkdirSync(path.join(dir, '.atomcrafter'));
    fs.writeFileSync(
      path.join(dir, '.atomcrafter', 'sources.json'),
      JSON.stringify(file, null, 2) + '\n',
      'utf8',
    );
    expect(readSources(dir)).toEqual(file);
  });
});

// ── writeSources ──────────────────────────────────────────────────────────────

describe('writeSources', () => {
  test('creates .atomcrafter/ directory when it does not exist', () => {
    const dir = makeTmp();
    writeSources(dir, { version: 1, sources: [] });
    expect(fs.existsSync(path.join(dir, '.atomcrafter', 'sources.json'))).toBe(true);
  });

  test('round-trips: write then read returns the same file', () => {
    const dir = makeTmp();
    const file: SourcesFile = { version: 1, sources: [makeEntry()] };
    writeSources(dir, file);
    expect(readSources(dir)).toEqual(file);
  });

  test('written file ends with a newline', () => {
    const dir = makeTmp();
    writeSources(dir, { version: 1, sources: [] });
    const raw = fs.readFileSync(path.join(dir, '.atomcrafter', 'sources.json'), 'utf8');
    expect(raw.endsWith('\n')).toBe(true);
  });
});

// ── addSource ─────────────────────────────────────────────────────────────────

describe('addSource', () => {
  test('appends a new entry and persists it', () => {
    const dir = makeTmp();
    const entry = makeEntry();
    addSource(dir, entry);
    expect(readSources(dir).sources).toHaveLength(1);
    expect(readSources(dir).sources[0]).toEqual(entry);
  });

  test('returns the updated file', () => {
    const dir = makeTmp();
    const result = addSource(dir, makeEntry());
    expect(result.sources).toHaveLength(1);
  });

  test('preserves existing entries when adding a second', () => {
    const dir = makeTmp();
    addSource(dir, makeEntry({ id: 'site-1' }));
    addSource(dir, makeEntry({ id: 'site-2', url: 'https://other.com' }));
    expect(readSources(dir).sources).toHaveLength(2);
  });
});

// ── updateSource ──────────────────────────────────────────────────────────────

describe('updateSource', () => {
  test('updates the matching entry by id', () => {
    const dir = makeTmp();
    addSource(dir, makeEntry({ id: 'site-1', label: 'Old' }));
    updateSource(dir, 'site-1', { label: 'New' });
    expect(readSources(dir).sources[0]?.label).toBe('New');
  });

  test('leaves other entries unchanged', () => {
    const dir = makeTmp();
    addSource(dir, makeEntry({ id: 'site-1' }));
    addSource(dir, makeEntry({ id: 'site-2', url: 'https://other.com' }));
    updateSource(dir, 'site-1', { label: 'Updated' });
    const sources = readSources(dir).sources;
    expect(sources[1]?.id).toBe('site-2');
    expect(sources[1]?.label).toBeUndefined();
  });

  test('returns the updated file', () => {
    const dir = makeTmp();
    addSource(dir, makeEntry({ id: 'site-1' }));
    const result = updateSource(dir, 'site-1', { label: 'Updated' });
    expect(result.sources[0]?.label).toBe('Updated');
  });

  test('is a no-op for an unknown id', () => {
    const dir = makeTmp();
    addSource(dir, makeEntry({ id: 'site-1' }));
    updateSource(dir, 'unknown', { label: 'Nope' });
    expect(readSources(dir).sources[0]?.label).toBeUndefined();
  });
});

// ── setEnabled ────────────────────────────────────────────────────────────────

describe('setEnabled', () => {
  test('sets enabled to false', () => {
    const dir = makeTmp();
    addSource(dir, makeEntry({ id: 'site-1', enabled: true }));
    setEnabled(dir, 'site-1', false);
    expect(readSources(dir).sources[0]?.enabled).toBe(false);
  });

  test('sets enabled to true', () => {
    const dir = makeTmp();
    addSource(dir, makeEntry({ id: 'site-1', enabled: false }));
    setEnabled(dir, 'site-1', true);
    expect(readSources(dir).sources[0]?.enabled).toBe(true);
  });
});

// ── deleteSource ──────────────────────────────────────────────────────────────

describe('deleteSource', () => {
  test('removes the entry with the given id', () => {
    const dir = makeTmp();
    addSource(dir, makeEntry({ id: 'site-1' }));
    deleteSource(dir, 'site-1');
    expect(readSources(dir).sources).toHaveLength(0);
  });

  test('returns the updated file', () => {
    const dir = makeTmp();
    addSource(dir, makeEntry({ id: 'site-1' }));
    const result = deleteSource(dir, 'site-1');
    expect(result.sources).toHaveLength(0);
  });

  test('leaves other entries intact', () => {
    const dir = makeTmp();
    addSource(dir, makeEntry({ id: 'site-1' }));
    addSource(dir, makeEntry({ id: 'site-2', url: 'https://other.com' }));
    deleteSource(dir, 'site-1');
    const sources = readSources(dir).sources;
    expect(sources).toHaveLength(1);
    expect(sources[0]?.id).toBe('site-2');
  });

  test('is a no-op for an unknown id', () => {
    const dir = makeTmp();
    addSource(dir, makeEntry({ id: 'site-1' }));
    deleteSource(dir, 'unknown');
    expect(readSources(dir).sources).toHaveLength(1);
  });
});

// ── WpCollectionSchema persistence ───────────────────────────────────────────

describe('WpCollectionSchema persistence', () => {
  const schema: WpCollectionSchema = {
    mappings: [
      { key: 'title', namespace: 'core', type: 'text', label: 'Title', included: true },
      { key: 'content', namespace: 'core', type: 'longtext', label: 'Content', included: true },
      { key: 'my_field', namespace: 'acf', type: 'text', label: 'My Field', included: false },
    ],
    inferredAt: '2026-11-04T12:00:00.000Z',
  };

  test('round-trips a SourceEntry with schemas through writeSources → readSources', () => {
    const dir = makeTmp();
    const entry = makeEntry({ schemas: { posts: schema } });
    const file: SourcesFile = { version: 1, sources: [entry] };
    writeSources(dir, file);
    expect(readSources(dir)).toEqual(file);
  });

  test('a SourceEntry without schemas reads without error (backward compat)', () => {
    const dir = makeTmp();
    const entry = makeEntry(); // no schemas field
    addSource(dir, entry);
    const sources = readSources(dir).sources;
    expect(sources).toHaveLength(1);
    expect(sources[0]?.schemas).toBeUndefined();
  });

  test('updateSource with a schemas patch persists the schema on next readSources', () => {
    const dir = makeTmp();
    addSource(dir, makeEntry({ id: 'site-1' }));
    updateSource(dir, 'site-1', { schemas: { posts: schema } });
    const sources = readSources(dir).sources;
    expect(sources[0]?.schemas).toEqual({ posts: schema });
  });
});
