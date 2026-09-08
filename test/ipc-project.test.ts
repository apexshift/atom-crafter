// @vitest-environment node
// Unit tests for the ipc.project.* typed seam wrappers.

import { describe, test, expect, beforeEach } from 'vitest';
import { ipc } from '../src/ipc';
import { ipcFake, makeProjectFakes } from '../src/ipcFake';

beforeEach(() => {
  (globalThis as any).window = { avb: { ...ipcFake } };
});

describe('ipc.project — invoke normalisation', () => {
  test('successful invoke returns { ok: true, value }', async () => {
    (window as any).avb.scanProject = () => Promise.resolve({ pages: [], components: [] });
    const result = await ipc.project.scan('/home/user/my-site');
    expect(result).toEqual({ ok: true, value: { pages: [], components: [] } });
  });

  test('thrown error returns { ok: false, error: { code, message } }', async () => {
    (window as any).avb.scanProject = () => Promise.reject(new Error('not found'));
    const result = await ipc.project.scan('/home/user/missing');
    expect(result).toEqual({ ok: false, error: { code: 'project/unknown', message: 'not found' } });
  });

  test('hasNodeModules returns boolean value', async () => {
    (window as any).avb.hasNodeModules = () => Promise.resolve(true);
    const result = await ipc.project.hasNodeModules('/home/user/my-site');
    expect(result).toEqual({ ok: true, value: true });
  });

  test('installDeps error is normalised', async () => {
    (window as any).avb.installDeps = () => Promise.reject(new Error('npm not found'));
    const result = await ipc.project.installDeps('/home/user/my-site');
    expect(result).toEqual({ ok: false, error: { code: 'project/unknown', message: 'npm not found' } });
  });

  test('watch resolves without error', async () => {
    (window as any).avb.watchProject = () => Promise.resolve(undefined);
    const result = await ipc.project.watch('/home/user/my-site');
    expect(result).toEqual({ ok: true, value: undefined });
  });

  test('pending returns project path on success', async () => {
    (window as any).avb.pendingProject = () => Promise.resolve('/home/user/my-site');
    const result = await ipc.project.pending();
    expect(result).toEqual({ ok: true, value: '/home/user/my-site' });
  });

  test('close resolves without error', async () => {
    (window as any).avb.closeProject = () => Promise.resolve(undefined);
    const result = await ipc.project.close(null);
    expect(result).toEqual({ ok: true, value: undefined });
  });
});

describe('makeProjectFakes', () => {
  test('override one stub without touching the others', async () => {
    const stubs = makeProjectFakes({
      scanProject: () => Promise.resolve({ pages: [{ name: 'index.astro' }] }),
    });
    expect(await stubs.scanProject()).toEqual({ pages: [{ name: 'index.astro' }] });
    expect(await stubs.hasNodeModules()).toBeUndefined();
  });
});
