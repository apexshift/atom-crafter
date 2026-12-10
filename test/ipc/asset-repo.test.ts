// Unit tests for AssetRepository factory.

import { describe, expect, test, vi } from 'vitest';
import { makeAssetRepo } from '../../electron-renderer/platform/assetRepo';
import type { AssetsListResult, AssetsMutationResult, AssetsUploadResult, AssetsMoveRequest, AssetsRenameRequest, AssetsRelRequest, AssetsMkdirRequest, AssetsReadTextRequest, AssetsWriteTextRequest, AssetsDimensionsRequest, AssetsDimensionsResult, AssetsDestRequest, AssetsUploadRequest } from '../../electron-renderer/platform/ipc';

const ok = <T>(value: T) => ({ ok: true as const, value });

function makeApi() {
  return {
    list:        vi.fn(async (_p?: string) => ok<AssetsListResult>({ entries: [], missing: false })),
    pickUpload:  vi.fn(async (_p: AssetsDestRequest) => ok<AssetsUploadResult>({ added: 0 })),
    upload:      vi.fn(async (_p: AssetsUploadRequest) => ok<AssetsUploadResult>({ added: 0 })),
    move:        vi.fn(async (_p: AssetsMoveRequest) => ok<AssetsMutationResult>({ ok: true })),
    rename:      vi.fn(async (_p: AssetsRenameRequest) => ok<AssetsMutationResult>({ ok: true })),
    delete:      vi.fn(async (_p: AssetsRelRequest) => ok<AssetsMutationResult>({ ok: true })),
    mkdir:       vi.fn(async (_p: AssetsMkdirRequest) => ok<AssetsMutationResult>({ ok: true })),
    readText:    vi.fn(async (_p: AssetsReadTextRequest) => ok({ text: '' })),
    writeText:   vi.fn(async (_p: AssetsWriteTextRequest) => ok<AssetsMutationResult>({ ok: true })),
    dimensions:  vi.fn(async (_p: AssetsDimensionsRequest) => ok<AssetsDimensionsResult>({ dims: { w: 0, h: 0 } })),
    getFilePath: vi.fn((_f: File) => '/abs/path.jpg'),
    onChanged:   vi.fn((_cb: () => void) => () => {}),
  };
}

describe('makeAssetRepo', () => {
  test('list passes projectPath to api', async () => {
    const api = makeApi();
    const repo = makeAssetRepo(api);
    await repo.list('/proj');
    expect(api.list).toHaveBeenCalledWith('/proj');
  });

  test('list works without a path', async () => {
    const api = makeApi();
    const repo = makeAssetRepo(api);
    await repo.list();
    expect(api.list).toHaveBeenCalledWith(undefined);
  });

  test('delete passes payload to api', async () => {
    const api = makeApi();
    const repo = makeAssetRepo(api);
    const payload = { projectPath: '/proj', rel: 'public/photo.jpg' };
    await repo.delete(payload);
    expect(api.delete).toHaveBeenCalledWith(payload);
  });

  test('move passes payload to api', async () => {
    const api = makeApi();
    const repo = makeAssetRepo(api);
    const payload = { projectPath: '/proj', fromRel: 'public/a.jpg', toDirRel: 'public/sub' };
    await repo.move(payload);
    expect(api.move).toHaveBeenCalledWith(payload);
  });

  test('getFilePath passes file to api', () => {
    const api = makeApi();
    const repo = makeAssetRepo(api);
    const file = new File([''], 'photo.jpg');
    const result = repo.getFilePath(file);
    expect(api.getFilePath).toHaveBeenCalledWith(file);
    expect(result).toBe('/abs/path.jpg');
  });

  test('onChanged subscribes and returns unsubscribe fn', () => {
    const api = makeApi();
    const repo = makeAssetRepo(api);
    const cb = vi.fn();
    const off = repo.onChanged(cb);
    expect(api.onChanged).toHaveBeenCalledWith(cb);
    expect(typeof off).toBe('function');
  });
});
