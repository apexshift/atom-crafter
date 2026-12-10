// Unit tests for StyleRepository factory.

import { describe, expect, test, vi } from 'vitest';
import { makeStyleRepo } from '../../electron-renderer/platform/styleRepo';
import type { StyleFilesResult, StyleReadResult, StyleWriteResult } from '../../electron-renderer/platform/ipc';
import { parseDigest } from '../../shared/domain/paths.ts';

const ok = <T>(value: T) => ({ ok: true as const, value });

function sampleDigest() {
  const parsed = parseDigest('ab'.repeat(32));
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.value;
}

function makeApi() {
  return {
    listFiles:      vi.fn(async (_p?: string) => ok<StyleFilesResult>({ files: [] })),
    listAstroFiles: vi.fn(async (_p?: string) => ok<StyleFilesResult>({ files: [] })),
    readFile:       vi.fn(async (_p: string) => ok<StyleReadResult>({ css: '' })),
    writeFile:      vi.fn(async (_p: { filePath: string; css: string; baseDigest: string | null }) => ok<StyleWriteResult>({ ok: true, digest: sampleDigest() })),
  };
}

describe('makeStyleRepo', () => {
  test('listFiles passes projectPath to api', async () => {
    const api = makeApi();
    const repo = makeStyleRepo(api);
    await repo.listFiles('/proj');
    expect(api.listFiles).toHaveBeenCalledWith('/proj');
  });

  test('listFiles works without a path', async () => {
    const api = makeApi();
    const repo = makeStyleRepo(api);
    await repo.listFiles();
    expect(api.listFiles).toHaveBeenCalledWith(undefined);
  });

  test('listAstroFiles passes projectPath to api', async () => {
    const api = makeApi();
    const repo = makeStyleRepo(api);
    await repo.listAstroFiles('/proj');
    expect(api.listAstroFiles).toHaveBeenCalledWith('/proj');
  });

  test('readFile passes filePath to api', async () => {
    const api = makeApi();
    const repo = makeStyleRepo(api);
    await repo.readFile('/proj/electron-renderer/app/styles.css');
    expect(api.readFile).toHaveBeenCalledWith('/proj/electron-renderer/app/styles.css');
  });

  test('writeFile passes payload to api', async () => {
    const api = makeApi();
    const repo = makeStyleRepo(api);
    await repo.writeFile({ filePath: '/proj/electron-renderer/app/styles.css', css: 'body {}', baseDigest: null });
    expect(api.writeFile).toHaveBeenCalledWith({ filePath: '/proj/electron-renderer/app/styles.css', css: 'body {}', baseDigest: null });
  });

  test('forwards the result from api unchanged', async () => {
    const api = makeApi();
    api.readFile.mockResolvedValue(ok({ css: 'h1 { color: red }' }));
    const repo = makeStyleRepo(api);
    const result = await repo.readFile('/f.css');
    expect(result).toEqual({ ok: true, value: { css: 'h1 { color: red }' } });
  });
});
