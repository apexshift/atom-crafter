// @vitest-environment node
// IDE mode controller seam (#590/#591): enter/leave + buffer dirty/save.
// Fake I/O only — no Monaco, no App mount.

import { describe, test, expect, vi } from 'vitest';
import { createIdeModeController } from '../src/ide/ideModeController.ts';

function makeController(
  overrides: Partial<Parameters<typeof createIdeModeController>[0]> = {},
) {
  return createIdeModeController({
    flushVisual: vi.fn().mockResolvedValue(undefined),
    reloadPageModel: vi.fn().mockResolvedValue(undefined),
    readFile: vi.fn().mockResolvedValue(''),
    writeFile: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  });
}

describe('IDE mode controller — enter', () => {
  test('successful Visual flush enters IDE mode', async () => {
    const flushVisual = vi.fn().mockResolvedValue(undefined);
    const controller = makeController({ flushVisual });

    expect(controller.getMode()).toBe('visual');

    const result = await controller.enterIde();

    expect(result).toEqual({ ok: true });
    expect(flushVisual).toHaveBeenCalledTimes(1);
    expect(controller.getMode()).toBe('ide');
  });

  test('failed Visual flush stays in Visual and reports the error', async () => {
    const flushVisual = vi.fn().mockRejectedValue(new Error('disk full'));
    const controller = makeController({ flushVisual });

    const result = await controller.enterIde();

    expect(result).toEqual({ ok: false, error: 'disk full' });
    expect(controller.getMode()).toBe('visual');
  });
});

describe('IDE mode controller — clean leave', () => {
  test('awaits page-model reload then flips to Visual', async () => {
    const reloadPageModel = vi.fn().mockResolvedValue(undefined);
    const controller = makeController({ reloadPageModel });

    await controller.enterIde();
    expect(controller.getMode()).toBe('ide');

    const order: string[] = [];
    reloadPageModel.mockImplementation(async () => {
      order.push('reload');
      expect(controller.getMode()).toBe('ide');
    });
    const unsub = controller.subscribe(() => {
      if (controller.getMode() === 'visual') order.push('mode-flip');
    });

    const result = await controller.leaveClean();
    unsub();

    expect(result).toEqual({ ok: true });
    expect(reloadPageModel).toHaveBeenCalledTimes(1);
    expect(controller.getMode()).toBe('visual');
    expect(order).toEqual(['reload', 'mode-flip']);
  });

  test('reload failure stays in IDE and reports the error', async () => {
    const reloadPageModel = vi.fn().mockRejectedValue(new Error('parse failed'));
    const controller = makeController({ reloadPageModel });

    await controller.enterIde();
    const result = await controller.leaveClean();

    expect(result).toEqual({ ok: false, error: 'parse failed' });
    expect(controller.getMode()).toBe('ide');
  });
});

describe('IDE mode controller — seed buffer (#591)', () => {
  test('opens the canvas page as the sole buffer on enter', async () => {
    const readFile = vi.fn().mockResolvedValue('---\n---\n<p>Hi</p>');
    const controller = makeController({ readFile });

    await controller.enterIde({ seedPath: '/proj/src/pages/index.astro' });

    const active = controller.getActiveBuffer();
    expect(readFile).toHaveBeenCalledWith('/proj/src/pages/index.astro');
    expect(active).toEqual({
      path: '/proj/src/pages/index.astro',
      text: '---\n---\n<p>Hi</p>',
      dirty: false,
      language: 'astro',
    });
    expect(controller.getBuffers()).toHaveLength(1);
  });

  test('missing seed path yields an empty editor', async () => {
    const readFile = vi.fn().mockRejectedValue(new Error('ENOENT'));
    const controller = makeController({ readFile });

    await controller.enterIde({ seedPath: '/proj/src/pages/gone.astro' });

    expect(controller.getMode()).toBe('ide');
    expect(controller.getActiveBuffer()).toBeNull();
    expect(controller.getBuffers()).toEqual([]);
  });

  test('absent seed path yields an empty editor without reading', async () => {
    const readFile = vi.fn();
    const controller = makeController({ readFile });

    await controller.enterIde({ seedPath: null });

    expect(readFile).not.toHaveBeenCalled();
    expect(controller.getActiveBuffer()).toBeNull();
  });
});

describe('IDE mode controller — dirty + save-active (#591)', () => {
  test('edits mark the active buffer dirty', async () => {
    const controller = makeController({
      readFile: vi.fn().mockResolvedValue('original'),
    });
    await controller.enterIde({ seedPath: '/proj/a.ts' });

    controller.setActiveText('edited');

    expect(controller.getActiveBuffer()?.dirty).toBe(true);
    expect(controller.getActiveBuffer()?.text).toBe('edited');
    expect(controller.hasDirtyBuffers()).toBe(true);
  });

  test('Cmd+S writes the active file, clears dirty, and stays in IDE', async () => {
    const writeFile = vi.fn().mockResolvedValue(undefined);
    const reloadPageModel = vi.fn();
    const controller = makeController({
      readFile: vi.fn().mockResolvedValue('original'),
      writeFile,
      reloadPageModel,
    });
    await controller.enterIde({ seedPath: '/proj/a.ts' });
    controller.setActiveText('edited');

    const result = await controller.saveActive();

    expect(result).toEqual({ ok: true });
    expect(writeFile).toHaveBeenCalledWith('/proj/a.ts', 'edited');
    expect(controller.getActiveBuffer()?.dirty).toBe(false);
    expect(controller.getMode()).toBe('ide');
    expect(reloadPageModel).not.toHaveBeenCalled();
  });

  test('save-active with no dirty buffer is a no-op success', async () => {
    const writeFile = vi.fn();
    const controller = makeController({
      readFile: vi.fn().mockResolvedValue('same'),
      writeFile,
    });
    await controller.enterIde({ seedPath: '/proj/a.ts' });

    const result = await controller.saveActive();

    expect(result).toEqual({ ok: true });
    expect(writeFile).not.toHaveBeenCalled();
  });

  test('save-active write failure keeps dirty and reports the error', async () => {
    const writeFile = vi.fn().mockRejectedValue(new Error('EACCES'));
    const controller = makeController({
      readFile: vi.fn().mockResolvedValue('original'),
      writeFile,
    });
    await controller.enterIde({ seedPath: '/proj/a.ts' });
    controller.setActiveText('edited');

    const result = await controller.saveActive();

    expect(result).toEqual({ ok: false, error: 'EACCES' });
    expect(controller.getActiveBuffer()?.dirty).toBe(true);
    expect(controller.getMode()).toBe('ide');
  });
});
