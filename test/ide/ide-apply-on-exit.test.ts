// @vitest-environment node
// IDE mode controller — Apply-on-exit (#595, ADR 0013): dirty leave offers
// Apply / Discard / Cancel. Fake I/O only — no Monaco, no App mount.

import { describe, test, expect, vi } from 'vitest';
import { createIdeModeController } from '../../electron-renderer/features/ide/ideModeController.ts';

function makeController(
  overrides: Partial<Parameters<typeof createIdeModeController>[0]> = {},
) {
  return createIdeModeController({
    flushVisual: vi.fn().mockResolvedValue(undefined),
    reloadPageModel: vi.fn().mockResolvedValue(undefined),
    readFile: vi.fn().mockResolvedValue(''),
    writeFile: vi.fn().mockResolvedValue(undefined),
    mkdir: vi.fn().mockResolvedValue(undefined),
    rename: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
    readSession: vi.fn().mockReturnValue(null),
    writeSession: vi.fn(),
    ...overrides,
  });
}

describe('IDE mode controller — Apply-on-exit (#595)', () => {
  const A = '/proj/src/a.astro';
  const B = '/proj/src/b.ts';

  async function dirtyController(
    overrides: Partial<Parameters<typeof createIdeModeController>[0]> = {},
  ) {
    const controller = makeController({
      readFile: vi.fn().mockResolvedValue('disk'),
      readSession: vi.fn().mockReturnValue({ tabs: [A, B], active: A }),
      ...overrides,
    });
    await controller.enterIde();
    controller.setActiveText('edited A');
    controller.activateTab(B);
    controller.setActiveText('edited B');
    return controller;
  }

  test('dirty leave without an action reports dirty paths and stays (Cancel)', async () => {
    const reloadPageModel = vi.fn().mockResolvedValue(undefined);
    const writeFile = vi.fn().mockResolvedValue(undefined);
    const controller = await dirtyController({ reloadPageModel, writeFile });

    const result = await controller.leaveIde();

    expect(result).toEqual({ ok: false, reason: 'dirty', dirtyPaths: [A, B] });
    expect(controller.getMode()).toBe('ide');
    expect(reloadPageModel).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
    expect(controller.getBuffers().map((b) => [b.path, b.text, b.dirty])).toEqual([
      [A, 'edited A', true],
      [B, 'edited B', true],
    ]);
  });

  test('Apply writes every dirty buffer, then reloads, then enters Visual', async () => {
    const order: string[] = [];
    const writeFile = vi.fn().mockImplementation(async (path: string) => {
      order.push(`write:${path}`);
    });
    const reloadPageModel = vi.fn().mockImplementation(async () => {
      order.push('reload');
    });
    const controller = await dirtyController({ writeFile, reloadPageModel });

    const result = await controller.leaveIde({ action: 'apply' });

    expect(result).toEqual({ ok: true });
    expect(writeFile).toHaveBeenCalledWith(A, 'edited A');
    expect(writeFile).toHaveBeenCalledWith(B, 'edited B');
    expect(order).toEqual([`write:${A}`, `write:${B}`, 'reload']);
    expect(controller.getMode()).toBe('visual');
    expect(controller.getLeaveError()).toBeNull();
  });

  test('Apply reload failure stays in IDE with a banner; disk is kept', async () => {
    const writeFile = vi.fn().mockResolvedValue(undefined);
    const reloadPageModel = vi.fn().mockRejectedValue(new Error('bad frontmatter'));
    const controller = await dirtyController({ writeFile, reloadPageModel });

    const result = await controller.leaveIde({ action: 'apply' });

    expect(result).toEqual({ ok: false, reason: 'reload', error: 'bad frontmatter' });
    expect(controller.getMode()).toBe('ide');
    expect(writeFile).toHaveBeenCalledTimes(2);
    expect(controller.getLeaveError()).toEqual({ message: 'bad frontmatter', applied: true });
    // Written buffers are now clean — what's on screen matches disk.
    expect(controller.hasDirtyBuffers()).toBe(false);
    expect(controller.getBuffers().map((b) => b.text)).toEqual(['edited A', 'edited B']);
  });

  test('Apply write failure stays in IDE and skips reload', async () => {
    const writeFile = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('EACCES'));
    const reloadPageModel = vi.fn().mockResolvedValue(undefined);
    const controller = await dirtyController({ writeFile, reloadPageModel });

    const result = await controller.leaveIde({ action: 'apply' });

    expect(result).toEqual({ ok: false, reason: 'write', error: 'EACCES' });
    expect(controller.getMode()).toBe('ide');
    expect(reloadPageModel).not.toHaveBeenCalled();
    expect(controller.getBuffers().filter((b) => b.dirty).map((b) => b.path)).toEqual([B]);
  });

  test('a later successful leave clears the banner; dismiss clears it too', async () => {
    const reloadPageModel = vi
      .fn()
      .mockRejectedValueOnce(new Error('bad frontmatter'))
      .mockResolvedValue(undefined);
    const controller = await dirtyController({ reloadPageModel });

    await controller.leaveIde({ action: 'apply' });
    expect(controller.getLeaveError()).toEqual({ message: 'bad frontmatter', applied: true });
    controller.dismissLeaveError();
    expect(controller.getLeaveError()).toBeNull();

    reloadPageModel.mockRejectedValueOnce(new Error('still bad'));
    await controller.leaveIde();
    expect(controller.getLeaveError()).toEqual({ message: 'still bad', applied: false });

    const result = await controller.leaveIde();
    expect(result).toEqual({ ok: true });
    expect(controller.getLeaveError()).toBeNull();
    expect(controller.getMode()).toBe('visual');
  });

  test('Discard drops dirty buffers without writing, reloads, then enters Visual', async () => {
    const writeFile = vi.fn().mockResolvedValue(undefined);
    const reloadPageModel = vi.fn().mockResolvedValue(undefined);
    const controller = await dirtyController({ writeFile, reloadPageModel });

    const result = await controller.leaveIde({ action: 'discard' });

    expect(result).toEqual({ ok: true });
    expect(writeFile).not.toHaveBeenCalled();
    expect(reloadPageModel).toHaveBeenCalledTimes(1);
    expect(controller.getMode()).toBe('visual');
    expect(controller.getBuffers()).toEqual([]);
  });

  test('Discard reload failure stays in IDE with a banner and keeps buffers', async () => {
    const reloadPageModel = vi.fn().mockRejectedValue(new Error('parse failed'));
    const controller = await dirtyController({ reloadPageModel });

    const result = await controller.leaveIde({ action: 'discard' });

    expect(result).toEqual({ ok: false, reason: 'reload', error: 'parse failed' });
    expect(controller.getMode()).toBe('ide');
    // Nothing was written — the banner must not claim disk is saved.
    expect(controller.getLeaveError()).toEqual({ message: 'parse failed', applied: false });
    expect(controller.getBuffers().filter((b) => b.dirty).map((b) => b.path)).toEqual([A, B]);
  });
});
