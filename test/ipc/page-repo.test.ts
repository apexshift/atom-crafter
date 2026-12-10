// Unit tests for PageRepository factory — verifies the seam works with a fake IPC slice.
// Tests that each repo method calls the underlying API with the correct arguments.

import { describe, expect, test, vi } from 'vitest';
import { makePageRepo } from '../../electron-renderer/platform/pageRepo';
import type { IpcError, Result } from '../../electron-renderer/platform/ipc';
import type { PageOkResult, PageWriteResult, PageWriteRawResult, PageReadResult, PageCreateResult, PageMoveResult, PageRenameResult, PageOrderResult } from '../../electron-renderer/platform/ipc';
import { parseDigest } from '../../shared/domain/paths.ts';
import type { PageWriteRequest, PageWriteRawRequest, PageCreateRequest, PageMoveRequest, PageRenameRequest, PageReorderRequest, PageGetOrderRequest, PageImportPathForRequest, PageImportPathForResult, PageRebaseImportRequest, PageRebaseImportResult, PageDynamicPathsRequest, PageDynamicPathsResult, PageFolderDirRequest, PageFolderRenameRequest } from '../../electron-renderer/platform/ipc';

const ok = <T>(value: T) => ({ ok: true as const, value });

function sampleDigest() {
  const parsed = parseDigest('ab'.repeat(32));
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.value;
}

function makeApi() {
  return {
    read:           vi.fn(async (_p: string): Promise<Result<PageReadResult, IpcError>> => ok<PageReadResult>({ source: 'src', model: null, editable: false })),
    write:          vi.fn(async (_p: PageWriteRequest) => ok<PageWriteResult>({ ok: true, source: '', digest: sampleDigest() })),
    writeRaw:       vi.fn(async (_p: PageWriteRawRequest) => ok<PageWriteRawResult>({ ok: true, digest: sampleDigest() })),
    create:         vi.fn(async (_p: PageCreateRequest) => ok<PageCreateResult>({ pagePath: '/new.astro' })),
    delete:         vi.fn(async (_p: string) => ok<PageOkResult>({ ok: true })),
    move:           vi.fn(async (_p: PageMoveRequest) => ok<PageMoveResult>({ newPath: '/moved.astro' })),
    rename:         vi.fn(async (_p: PageRenameRequest): Promise<PageRenameResult> => ({ ok: true, value: { renamedFile: '/team.astro', updatedFiles: [] } })),
    reorder:        vi.fn(async (_p: PageReorderRequest) => ok<PageOrderResult>({ order: ['a.astro'] })),
    getOrder:       vi.fn(async (_p?: PageGetOrderRequest) => ok<PageOrderResult>({ order: [] })),
    importPathFor:  vi.fn(async (_p: PageImportPathForRequest) => ok<PageImportPathForResult>({ relative: '../comp.astro', srcRelative: null })),
    rebaseImport:   vi.fn(async (_p: PageRebaseImportRequest) => ok<PageRebaseImportResult>({ path: '../comp.astro' })),
    dynamicPaths:   vi.fn(async (_p: PageDynamicPathsRequest) => ok<PageDynamicPathsResult>({ entries: [] })),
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

  test('read narrows an editable page through the Node decoder', async () => {
    const api = makeApi();
    const model = { nodes: [{ id: 't', kind: 'text', value: 'hi' }], imports: [] };
    api.read.mockResolvedValueOnce(ok<PageReadResult>({ editable: true, model, source: 'hi' }));
    const r = await makePageRepo(api).read('/p.astro');
    if (!r.ok || !r.value.editable) throw new Error('expected an editable read');
    expect(r.value.model).toBe(model);
    const first = r.value.model.nodes[0];
    expect(first?.kind === 'text' && first.value).toBe('hi');
  });

  test('read falls back to code when the model holds an unrepresentable node', async () => {
    const api = makeApi();
    const model = { nodes: [{ id: 'x', kind: 'portal' }], imports: [] };
    api.read.mockResolvedValueOnce(ok<PageReadResult>({ editable: true, model, source: '<x/>' }));
    const r = await makePageRepo(api).read('/p.astro');
    if (!r.ok) throw new Error('expected ok');
    expect(r.value.editable).toBe(false);
    expect(r.value.source).toBe('<x/>');
    expect(r.value.reason).toMatch(/portal/);
  });

  test('read passes a non-editable (code) page through unchanged', async () => {
    const api = makeApi();
    api.read.mockResolvedValueOnce(ok<PageReadResult>({ editable: false, source: 'src', reason: 'bail' }));
    const r = await makePageRepo(api).read('/p.astro');
    if (!r.ok) throw new Error('expected ok');
    expect(r.value).toEqual({ editable: false, source: 'src', reason: 'bail' });
  });

  test('read passes an IPC failure through', async () => {
    const api = makeApi();
    const failed = { ok: false as const, error: { code: 'page/unknown' as const, message: 'boom' } };
    api.read.mockResolvedValueOnce(failed);
    expect(await makePageRepo(api).read('/p.astro')).toBe(failed);
  });

  test('write delegates to api.write', async () => {
    const api = makeApi();
    const repo = makePageRepo(api);
    const payload: PageWriteRequest = { pagePath: '/p.astro', intents: [{ kind: 'set-page', model: { imports: [], nodes: [] } }], baseDigest: null };
    await repo.write(payload);
    expect(api.write).toHaveBeenCalledWith(payload);
  });

  test('writeRaw delegates to api.writeRaw', async () => {
    const api = makeApi();
    const repo = makePageRepo(api);
    const payload: PageWriteRawRequest = { pagePath: '/p.astro', source: '---\n---\n<div/>', baseDigest: null };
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
