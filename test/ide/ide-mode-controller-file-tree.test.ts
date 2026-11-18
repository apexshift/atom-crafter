// @vitest-environment node
// IDE mode controller: File tree CRUD (#594) — create / rename / delete on disk
// and what happens to open tabs.
// Fake I/O only — no Monaco, no App mount.

import { describe, test, expect, vi } from 'vitest';
import { makeController } from '../helpers/ideModeController.ts';

describe('IDE mode controller — File tree CRUD (#594)', () => {
  test('createFile writes an empty file and opens it as the active tab', async () => {
    const files = new Map<string, string>();
    const writeFile = vi.fn(async (path: string, text: string) => {
      files.set(path, text);
    });
    const readFile = vi.fn(async (path: string) => {
      if (!files.has(path)) throw new Error('ENOENT');
      return files.get(path)!;
    });
    const controller = makeController({ readFile, writeFile });
    await controller.enterIde({ seedPath: null });

    const result = await controller.createFile('/proj/src/new.ts');

    expect(result).toEqual({ ok: true });
    expect(writeFile).toHaveBeenCalledWith('/proj/src/new.ts', '');
    expect(controller.getActiveBuffer()?.path).toBe('/proj/src/new.ts');
    expect(controller.getActiveBuffer()?.text).toBe('');
    expect(controller.getActiveBuffer()?.dirty).toBe(false);
  });

  test('createFolder creates a directory without opening a tab', async () => {
    const mkdir = vi.fn().mockResolvedValue(undefined);
    const controller = makeController({ mkdir });
    await controller.enterIde({ seedPath: null });

    const result = await controller.createFolder('/proj/src/lib');

    expect(result).toEqual({ ok: true });
    expect(mkdir).toHaveBeenCalledWith('/proj/src/lib');
    expect(controller.getBuffers()).toEqual([]);
  });

  test('renamePath renames on disk and retargets an open tab, keeping dirty text', async () => {
    const rename = vi.fn().mockResolvedValue(undefined);
    const controller = makeController({
      readFile: vi.fn().mockResolvedValue('original'),
      rename,
    });
    await controller.enterIde({ seedPath: '/proj/a.ts' });
    controller.setActiveText('edited');

    const result = await controller.renamePath('/proj/a.ts', '/proj/b.ts');

    expect(result).toEqual({ ok: true });
    expect(rename).toHaveBeenCalledWith('/proj/a.ts', '/proj/b.ts');
    expect(controller.getBuffers().map((b) => b.path)).toEqual(['/proj/b.ts']);
    expect(controller.getActiveBuffer()?.path).toBe('/proj/b.ts');
    expect(controller.getActiveBuffer()?.text).toBe('edited');
    expect(controller.getActiveBuffer()?.dirty).toBe(true);
  });

  test('renamePath retargets the open buffer when it is under a renamed folder prefix', async () => {
    const rename = vi.fn().mockResolvedValue(undefined);
    const controller = makeController({
      readFile: vi.fn(async () => 'A'),
      rename,
    });
    await controller.enterIde({ seedPath: '/proj/src/a.ts' });

    const result = await controller.renamePath('/proj/src', '/proj/app');

    expect(result).toEqual({ ok: true });
    expect(rename).toHaveBeenCalledWith('/proj/src', '/proj/app');
    expect(controller.getBuffers().map((b) => b.path)).toEqual(['/proj/app/a.ts']);
    expect(controller.getActiveBuffer()?.path).toBe('/proj/app/a.ts');
  });

  test('deletePath without discard reports dirty and keeps the file', async () => {
    const remove = vi.fn();
    const controller = makeController({
      readFile: vi.fn().mockResolvedValue('original'),
      remove,
    });
    await controller.enterIde({ seedPath: '/proj/a.ts' });
    controller.setActiveText('edited');

    const result = await controller.deletePath('/proj/a.ts');

    expect(result).toEqual({ ok: false, reason: 'dirty' });
    expect(remove).not.toHaveBeenCalled();
    expect(controller.getBuffers()).toHaveLength(1);
  });

  test('deletePath with discardDirty removes disk entry and closes the tab', async () => {
    const remove = vi.fn().mockResolvedValue(undefined);
    const controller = makeController({
      readFile: vi.fn().mockResolvedValue('original'),
      remove,
    });
    await controller.enterIde({ seedPath: '/proj/a.ts' });
    await controller.openTab('/proj/b.ts');
    controller.activateTab('/proj/a.ts');
    controller.setActiveText('edited');

    const result = await controller.deletePath('/proj/a.ts', { discardDirty: true });

    expect(result).toEqual({ ok: true });
    expect(remove).toHaveBeenCalledWith('/proj/a.ts');
    expect(controller.getBuffers().map((b) => b.path)).toEqual(['/proj/b.ts']);
    expect(controller.getActiveBuffer()?.path).toBe('/proj/b.ts');
  });

  test('deletePath on a folder closes open tabs under that prefix', async () => {
    const remove = vi.fn().mockResolvedValue(undefined);
    const controller = makeController({
      readFile: vi.fn(async (path: string) =>
        path.endsWith('a.ts') ? 'A' : 'B',
      ),
      remove,
    });
    await controller.enterIde({ seedPath: '/proj/src/a.ts' });
    await controller.openTab('/proj/keep.ts');

    const result = await controller.deletePath('/proj/src', { discardDirty: true });

    expect(result).toEqual({ ok: true });
    expect(remove).toHaveBeenCalledWith('/proj/src');
    expect(controller.getBuffers().map((b) => b.path)).toEqual(['/proj/keep.ts']);
  });
});

