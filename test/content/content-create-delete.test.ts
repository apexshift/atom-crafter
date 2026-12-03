// @vitest-environment node
// createEntry: slug generation, schema scaffolding, format inference.
// deleteEntry: covered by the IPC handler via stampSelfWrite + shell.trashItem
//   (smoke-tested manually; shell.trashItem needs Electron's main process).

import fs from 'fs';
import path from 'path';
import os from 'os';
import { describe, test, expect, beforeEach, afterEach } from 'vitest';
import { createEntry, writeEntry } from '../../electron/content/contentEntries.ts';
import type { ContentCollection } from '../../electron/content/contentConfig.ts';

function globCollection(base: string, pattern = '**/*.md', overrides: Partial<ContentCollection> = {}): ContentCollection {
  return {
    name: 'posts',
    editable: true,
    loader: { kind: 'glob', base, pattern },
    ...overrides,
  };
}

let tmp: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-create-'));
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('createEntry — slug generation', () => {
  test('creates untitled-1.md in an empty collection dir', () => {
    const col = globCollection(tmp);
    const result = createEntry(tmp, col);
    expect(result.id).toBe('untitled-1');
    expect(result.file).toMatch(/untitled-1\.md$/);
    expect(fs.existsSync(path.join(tmp, 'untitled-1.md'))).toBe(true);
  });

  test('increments to untitled-2 when untitled-1 already exists', () => {
    fs.writeFileSync(path.join(tmp, 'untitled-1.md'), '');
    const col = globCollection(tmp);
    const result = createEntry(tmp, col);
    expect(result.id).toBe('untitled-2');
  });

  test('skips occupied slots and finds the first free one', () => {
    fs.writeFileSync(path.join(tmp, 'untitled-1.md'), '');
    fs.writeFileSync(path.join(tmp, 'untitled-2.md'), '');
    fs.writeFileSync(path.join(tmp, 'untitled-3.md'), '');
    const col = globCollection(tmp);
    const result = createEntry(tmp, col);
    expect(result.id).toBe('untitled-4');
  });
});

describe('createEntry — format inference', () => {
  test('infers mdx extension from existing entries', () => {
    fs.writeFileSync(path.join(tmp, 'hello.mdx'), '');
    const col = globCollection(tmp, '**/*.{md,mdx}');
    const result = createEntry(tmp, col);
    expect(result.file).toMatch(/\.mdx$/);
  });

  test('explicit format option overrides inference', () => {
    fs.writeFileSync(path.join(tmp, 'hello.mdx'), '');
    const col = globCollection(tmp, '**/*.{md,mdx}');
    const result = createEntry(tmp, col, { format: 'md' });
    expect(result.file).toMatch(/\.md$/);
  });

  test('falls back to md for an empty collection', () => {
    const col = globCollection(tmp);
    const result = createEntry(tmp, col);
    expect(result.file).toMatch(/\.md$/);
  });
});

describe('createEntry — schema scaffolding', () => {
  test('writes frontmatter for required string fields', () => {
    const col = globCollection(tmp, '**/*.md', {
      schema: {
        type: 'object',
        required: ['title'],
        properties: { title: { type: 'string' } },
      },
    });
    const result = createEntry(tmp, col);
    const text = fs.readFileSync(path.join(tmp, result.file.split('/').pop()!), 'utf8');
    expect(text).toMatch(/title:/);
  });

  test('uses the schema default value when one is provided', () => {
    const col = globCollection(tmp, '**/*.md', {
      schema: {
        type: 'object',
        required: ['status'],
        properties: { status: { type: 'string', default: 'draft' } },
      },
    });
    const result = createEntry(tmp, col);
    const text = fs.readFileSync(path.join(tmp, result.file.split('/').pop()!), 'utf8');
    expect(text).toMatch(/status:\s*draft/);
  });

  test('creates an empty file when collection has no schema', () => {
    const col = globCollection(tmp);
    const result = createEntry(tmp, col);
    const text = fs.readFileSync(path.join(tmp, result.file.split('/').pop()!), 'utf8');
    expect(text).toBe('');
  });
});

describe('writeEntry', () => {
  test('replaces one field and leaves the body', () => {
    fs.writeFileSync(path.join(tmp, 'post.md'), '---\ntitle: Hi\n---\n\nbody\n');
    const result = writeEntry(tmp, { file: 'post.md' }, [{ path: ['title'], value: 'Hello' }]);
    const text = fs.readFileSync(path.join(tmp, 'post.md'), 'utf8');
    expect(result).toEqual({ ok: true, changed: true });
    expect(text).toContain('title: Hello');
    expect(text).toContain('\nbody\n');
  });

  test('leaves a file outside the project unchanged', () => {
    const name = `escape-${path.basename(tmp)}.md`;
    const outside = path.join(path.dirname(tmp), name);
    const before = '---\ntitle: Hi\n---\n\nbody\n';
    fs.writeFileSync(outside, before);
    try {
      expect(() => writeEntry(tmp, { file: `../${name}` }, [{ path: ['title'], value: 'No' }])).toThrow(/outside the project/i);
      expect(fs.readFileSync(outside, 'utf8')).toBe(before);
    } finally {
      fs.rmSync(outside, { force: true });
    }
  });
});

describe('createEntry — non-glob collection', () => {
  test('throws for a file-loader collection', () => {
    const col: ContentCollection = {
      name: 'data',
      editable: true,
      loader: { kind: 'file', file: 'src/data.json' },
    };
    expect(() => createEntry(tmp, col)).toThrow(/does not support entry creation/);
  });
});

describe('createEntry — return shape', () => {
  test('file is relative to projectPath, id is path-under-base without extension', () => {
    const base = path.join(tmp, 'src', 'content', 'posts');
    const col = globCollection(base);
    const result = createEntry(tmp, col);
    expect(result.file).not.toContain(tmp);
    expect(result.file).toMatch(/^src\/content\/posts\//);
    expect(result.id).toBe('untitled-1');
  });
});
