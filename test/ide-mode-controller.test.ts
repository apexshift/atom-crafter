// @vitest-environment node
// IDE mode controller seam (#590): enter flushes Visual; clean leave reloads
// then flips mode. Fake I/O only — no Monaco, no App mount.

import { describe, test, expect, vi } from 'vitest';
import { createIdeModeController } from '../src/ide/ideModeController.ts';

describe('IDE mode controller — enter', () => {
  test('successful Visual flush enters IDE mode', async () => {
    const flushVisual = vi.fn().mockResolvedValue(undefined);
    const reloadPageModel = vi.fn().mockResolvedValue(undefined);
    const controller = createIdeModeController({ flushVisual, reloadPageModel });

    expect(controller.getMode()).toBe('visual');

    const result = await controller.enterIde();

    expect(result).toEqual({ ok: true });
    expect(flushVisual).toHaveBeenCalledTimes(1);
    expect(controller.getMode()).toBe('ide');
    expect(reloadPageModel).not.toHaveBeenCalled();
  });

  test('failed Visual flush stays in Visual and reports the error', async () => {
    const flushVisual = vi.fn().mockRejectedValue(new Error('disk full'));
    const reloadPageModel = vi.fn().mockResolvedValue(undefined);
    const controller = createIdeModeController({ flushVisual, reloadPageModel });

    const result = await controller.enterIde();

    expect(result).toEqual({ ok: false, error: 'disk full' });
    expect(controller.getMode()).toBe('visual');
    expect(reloadPageModel).not.toHaveBeenCalled();
  });
});

describe('IDE mode controller — clean leave', () => {
  test('awaits page-model reload then flips to Visual', async () => {
    const flushVisual = vi.fn().mockResolvedValue(undefined);
    const reloadPageModel = vi.fn().mockResolvedValue(undefined);
    const controller = createIdeModeController({ flushVisual, reloadPageModel });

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
    const flushVisual = vi.fn().mockResolvedValue(undefined);
    const reloadPageModel = vi.fn().mockRejectedValue(new Error('parse failed'));
    const controller = createIdeModeController({ flushVisual, reloadPageModel });

    await controller.enterIde();
    const result = await controller.leaveClean();

    expect(result).toEqual({ ok: false, error: 'parse failed' });
    expect(controller.getMode()).toBe('ide');
  });
});
