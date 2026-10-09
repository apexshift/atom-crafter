// Unit tests for PageRepository factory — verifies the seam works with a fake IPC slice.
// Tests that each repo method calls the underlying API with the correct arguments.

import { describe, expect, test, vi } from 'vitest';
import { makePageRepo } from '../src/repos/pageRepo';
import type { PageOkResult, PageReadResult, PageCreateResult, PageMoveResult } from '../src/ipc/ipc';
import type { PageWriteRequest, PageWriteRawRequest, PageCreateRequest, PageMoveRequest, PageImportPathForRequest, PageImportPathForResult, PageRebaseImportRequest, PageRebaseImportResult, PageDynamicPathsRequest, PageDynamicPathsResult, PageFolderDirRequest, PageFolderRenameRequest } from '../src/ipc/ipc';

const ok = <T>(value: T) => ({ ok: true as const, value });

function makeApi() {
  return {
    read:           vi.fn(async (_p: string) => ok<PageReadResult>({ source: 'src', model: null, editable: false })),
    write:          vi.fn(async (_p: PageWriteRequest) => ok<PageOkResult>({ ok: true })),
    writeRaw:       vi.fn(async (_p: PageWriteRawRequest) => ok<PageOkResult>({ ok: true })),
    create:         vi.fn(async (_p: PageCreateRequest) => ok<PageCreateResult>({ path: '/new.astro' })),
    delete:         vi.fn(async (_p: string) => ok<PageOkResult>({ ok: true })),
    move:           vi.fn(async (_p: PageMoveRequest) => ok<PageMoveResult>({ newPath: '/moved.astro' })),
    importPathFor:  vi.fn(async (_p: PageImportPathForRequest) => ok<PageImportPathForResult>({ importPath: '../comp.astro' })),
    rebaseImport:   vi.fn(async (_p: PageRebaseImportRequest) => ok<PageRebaseImportResult>({ importPath: '../comp.astro' })),
    dynamicPaths:   vi.fn(async (_p: PageDynamicPathsRequest) => ok<PageDynamicPathsResult>({ paths: [] })),
    createFolder:   vi.fn(async (_p: PageFolderDirRequest) => ok<PageOkResult>({ ok: true })),
    renameFolder:   vi.fn(async (_p: PageFolderRenameRequest) => ok<PageOkResult>({ ok: true })),
    deleteFolder:   vi.fn(async (_p: PageFolderDirRequest) => ok<PageOkResult>({ ok: true })),
    onMaybeChanged: vi.fn((_cb: () => void) => () => {}),
  };
}

describe('makePageRepo', () => {
  test('read delegates to api.read', async () => {
    const api = makeApi();
    const repo = makePageRepo(api);
    await repo.read('/project/index.astro');
    expect(api.read).toHaveBeenCalledWith('/project/index.astro');
  });

  test('write delegates to api.write', async () => {
    const api = makeApi();
    const repo = makePageRepo(api);
    const payload = { pagePath: '/p.astro', model: { nodes: [] } } as unknown as PageWriteRequest;
    await repo.write(payload);
    expect(api.write).toHaveBeenCalledWith(payload);
  });

  test('writeRaw delegates to api.writeRaw', async () => {
    const api = makeApi();
    const repo = makePageRepo(api);
    const payload = { pagePath: '/p.astro', source: '---\n---\n<div/>' } as PageWriteRawRequest;
    await repo.writeRaw(payload);
    expect(api.writeRaw).toHaveBeenCalledWith(payload);
  });

  test('delete delegates to api.delete', async () => {
    const api = makeApi();
    const repo = makePageRepo(api);
    await repo.delete('/p.astro');
    expect(api.delete).toHaveBeenCalledWith('/p.astro');
  });

  test('onMaybeChanged subscribes and returns the unsubscribe fn', () => {
    const api = makeApi();
    const repo = makePageRepo(api);
    const cb = vi.fn();
    const off = repo.onMaybeChanged(cb);
    expect(api.onMaybeChanged).toHaveBeenCalledWith(cb);
    expect(typeof off).toBe('function');
  });
});
