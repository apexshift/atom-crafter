import { describe, it, expect, beforeAll } from 'vitest';
import { build } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..', '..');
const LEAK = /[/\\]src[/\\]catalogue[/\\]|\.examples\.[tj]sx?$|[/\\]ipcFake\.[tj]s$|(^|[/\\])catalogue\.html$/;

let emitted: string[] = [];
let moduleIds: string[] = [];

beforeAll(async () => {
  const result = await build({ root, logLevel: 'silent', build: { write: false } });
  if (!('output' in result) && !Array.isArray(result)) throw new Error('Unexpected build result (watcher)');
  const results = Array.isArray(result) ? result : [result];
  const outputs = results.flatMap((r) => ('output' in r ? r.output : []));
  emitted = outputs.map((o) => o.fileName);
  moduleIds = outputs.flatMap((o) => (o.type === 'chunk' ? o.moduleIds : []));
}, 240_000);

function leaks(list: string[]): string[] {
  return list.filter((f) => LEAK.test(f));
}

describe('production build ships no dev-only widget catalogue', () => {
  it('emits no catalogue page or examples file', () => {
    const bad = leaks(emitted);
    expect(bad, `Dev-only file(s) leaked into the production build output: ${bad.join(', ')}`).toEqual([]);
  });

  it('keeps the catalogue, examples modules and fake bridge out of the module graph', () => {
    expect(moduleIds.length).toBeGreaterThan(0);
    const bad = leaks(moduleIds);
    expect(bad, `Dev-only module(s) leaked into the production module graph: ${bad.join(', ')}`).toEqual([]);
  });

  it('does not package catalogue files via electron-builder "files"', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const patterns: string[] = pkg.build.files;
    const bad = patterns.filter((p) => !p.startsWith('!') && /catalogue|examples|ipcFake/.test(p));
    expect(bad, `Packager file list includes dev-only pattern(s): ${bad.join(', ')}`).toEqual([]);
    // Packaged renderer output is dist/**; the build emission checks above cover its contents.
    expect(patterns).toContain('dist/**/*');
  });
});
