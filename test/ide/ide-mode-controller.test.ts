// @vitest-environment node
// IDE mode controller seam (#590/#591): enter/leave + buffer dirty/save, tabs,
// session, panel state. File tree CRUD: ide-mode-controller-file-tree.test.ts.
// Fake I/O only — no Monaco, no App mount.

import { describe, test, expect, vi } from 'vitest';
import { makeController } from '../helpers/ideModeController.ts';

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

    const result = await controller.leaveIde();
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
    const result = await controller.leaveIde();

    expect(result).toEqual({ ok: false, reason: 'reload', error: 'parse failed' });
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

describe('IDE mode controller — tabs (#592)', () => {
  test('openTab closes the existing buffer and opens the new one (single-file limit)', async () => {
    const readFile = vi.fn(async (path: string) => {
      if (path.endsWith('a.ts')) return 'A';
      if (path.endsWith('b.ts')) return 'B';
      throw new Error('ENOENT');
    });
    const controller = makeController({ readFile });
    await controller.enterIde({ seedPath: '/proj/a.ts' });

    const result = await controller.openTab('/proj/b.ts');

    expect(result).toEqual({ ok: true });
    expect(controller.getBuffers().map((b) => b.path)).toEqual(['/proj/b.ts']);
    expect(controller.getActiveBuffer()?.path).toBe('/proj/b.ts');
    expect(controller.getActiveBuffer()?.text).toBe('B');
  });

  test('openTab auto-saves a dirty buffer before replacing it', async () => {
    const writeFile = vi.fn().mockResolvedValue(undefined);
    const readFile = vi.fn(async (path: string) =>
      path.endsWith('a.ts') ? 'A' : 'B',
    );
    const controller = makeController({ readFile, writeFile });
    await controller.enterIde({ seedPath: '/proj/a.ts' });
    controller.setActiveText('edited');

    const result = await controller.openTab('/proj/b.ts');

    expect(result).toEqual({ ok: true });
    expect(writeFile).toHaveBeenCalledWith('/proj/a.ts', 'edited');
    expect(controller.getBuffers().map((b) => b.path)).toEqual(['/proj/b.ts']);
    expect(controller.getActiveBuffer()?.path).toBe('/proj/b.ts');
  });

  test('openTab on an already-open path only activates it', async () => {
    const readFile = vi.fn(async () => 'A');
    const controller = makeController({ readFile });
    await controller.enterIde({ seedPath: '/proj/a.ts' });
    readFile.mockClear();

    await controller.openTab('/proj/a.ts');

    expect(readFile).not.toHaveBeenCalled();
    expect(controller.getActiveBuffer()?.path).toBe('/proj/a.ts');
    expect(controller.getBuffers()).toHaveLength(1);
  });

  test('activateTab on the open buffer does not re-read', async () => {
    const readFile = vi.fn(async () => 'A');
    const controller = makeController({ readFile });
    await controller.enterIde({ seedPath: '/proj/a.ts' });
    readFile.mockClear();

    controller.activateTab('/proj/a.ts');

    expect(readFile).not.toHaveBeenCalled();
    expect(controller.getActiveBuffer()?.path).toBe('/proj/a.ts');
  });

  test('closeTab on a clean buffer removes it and leaves no active buffer', async () => {
    const controller = makeController({
      readFile: vi.fn(async () => 'A'),
    });
    await controller.enterIde({ seedPath: '/proj/a.ts' });

    const result = await controller.closeTab('/proj/a.ts');

    expect(result).toEqual({ ok: true });
    expect(controller.getBuffers()).toEqual([]);
    expect(controller.getActiveBuffer()).toBeNull();
  });

  test('closeTab on a dirty buffer without action reports dirty and keeps the tab', async () => {
    const controller = makeController({
      readFile: vi.fn().mockResolvedValue('original'),
    });
    await controller.enterIde({ seedPath: '/proj/a.ts' });
    controller.setActiveText('edited');

    const result = await controller.closeTab('/proj/a.ts');

    expect(result).toEqual({ ok: false, reason: 'dirty' });
    expect(controller.getBuffers()).toHaveLength(1);
    expect(controller.getActiveBuffer()?.dirty).toBe(true);
  });

  test('closeTab with action save writes then closes', async () => {
    const writeFile = vi.fn().mockResolvedValue(undefined);
    const controller = makeController({
      readFile: vi.fn().mockResolvedValue('original'),
      writeFile,
    });
    await controller.enterIde({ seedPath: '/proj/a.ts' });
    controller.setActiveText('edited');

    const result = await controller.closeTab('/proj/a.ts', { action: 'save' });

    expect(result).toEqual({ ok: true });
    expect(writeFile).toHaveBeenCalledWith('/proj/a.ts', 'edited');
    expect(controller.getBuffers()).toEqual([]);
    expect(controller.getActiveBuffer()).toBeNull();
  });

  test('closeTab with action discard closes without writing', async () => {
    const writeFile = vi.fn();
    const controller = makeController({
      readFile: vi.fn().mockResolvedValue('original'),
      writeFile,
    });
    await controller.enterIde({ seedPath: '/proj/a.ts' });
    controller.setActiveText('edited');

    const result = await controller.closeTab('/proj/a.ts', { action: 'discard' });

    expect(result).toEqual({ ok: true });
    expect(writeFile).not.toHaveBeenCalled();
    expect(controller.getBuffers()).toEqual([]);
    expect(controller.getActiveBuffer()).toBeNull();
  });
});

describe('IDE mode controller — session state (#592)', () => {
  test('writes session on enter seed and never stores buffer text', async () => {
    const writeSession = vi.fn();
    const controller = makeController({
      readFile: vi.fn().mockResolvedValue('secret body'),
      writeSession,
    });

    await controller.enterIde({ seedPath: '/proj/a.ts' });

    expect(writeSession).toHaveBeenCalled();
    const last = writeSession.mock.calls.at(-1)?.[0];
    expect(last).toEqual({
      tabs: ['/proj/a.ts'],
      active: '/proj/a.ts',
    });
    expect(JSON.stringify(last)).not.toContain('secret body');
  });

  test('writes session on open / activate / close', async () => {
    const writeSession = vi.fn();
    const controller = makeController({
      readFile: vi.fn(async (path: string) =>
        path.endsWith('a.ts') ? 'A' : 'B',
      ),
      writeSession,
    });
    await controller.enterIde({ seedPath: '/proj/a.ts' });
    writeSession.mockClear();

    // Opening b.ts replaces a.ts (single-file limit).
    await controller.openTab('/proj/b.ts');
    expect(writeSession.mock.calls.at(-1)?.[0]).toEqual({
      tabs: ['/proj/b.ts'],
      active: '/proj/b.ts',
    });

    await controller.closeTab('/proj/b.ts');
    expect(writeSession.mock.calls.at(-1)?.[0]).toEqual({
      tabs: [],
      active: null,
    });
  });

  test('restore opens stored tabs, drops missing paths, activates fallback', async () => {
    const readFile = vi.fn(async (path: string) => {
      if (path === '/proj/gone.ts') throw new Error('ENOENT');
      if (path === '/proj/a.ts') return 'A';
      if (path === '/proj/b.ts') return 'B';
      throw new Error('ENOENT');
    });
    const writeSession = vi.fn();
    const controller = makeController({
      readFile,
      readSession: vi.fn().mockReturnValue({
        tabs: ['/proj/a.ts', '/proj/gone.ts', '/proj/b.ts'],
        active: '/proj/gone.ts',
      }),
      writeSession,
    });

    await controller.enterIde({ seedPath: '/proj/seed.ts' });

    // The seed is always tried (IDE opens the canvas page); here it is missing.
    expect(readFile).toHaveBeenCalledWith('/proj/seed.ts');
    expect(controller.getBuffers().map((b) => b.path)).toEqual([
      '/proj/a.ts',
      '/proj/b.ts',
    ]);
    expect(controller.getActiveBuffer()?.path).toBe('/proj/a.ts');
    expect(writeSession.mock.calls.at(-1)?.[0]).toEqual({
      tabs: ['/proj/a.ts', '/proj/b.ts'],
      active: '/proj/a.ts',
    });
  });

  test('restore with all paths missing yields empty editor', async () => {
    const controller = makeController({
      readFile: vi.fn().mockRejectedValue(new Error('ENOENT')),
      readSession: vi.fn().mockReturnValue({
        tabs: ['/proj/gone.ts'],
        active: '/proj/gone.ts',
      }),
    });

    await controller.enterIde({ seedPath: '/proj/seed.ts' });

    expect(controller.getMode()).toBe('ide');
    expect(controller.getBuffers()).toEqual([]);
    expect(controller.getActiveBuffer()).toBeNull();
  });
});

describe('IDE mode controller — panel state (#601)', () => {
  test('getPanelOpen returns false by default', async () => {
    const controller = makeController();
    await controller.enterIde({ seedPath: null });
    expect(controller.getPanelOpen()).toBe(false);
  });

  test('setPanelOpen / getPanelOpen round-trips and persists to session', async () => {
    const writeSession = vi.fn();
    const controller = makeController({ writeSession });
    await controller.enterIde({ seedPath: null });
    writeSession.mockClear();

    controller.setPanelOpen(true);

    expect(controller.getPanelOpen()).toBe(true);
    expect(writeSession).toHaveBeenCalledTimes(1);
    expect(writeSession.mock.calls[0][0]).toMatchObject({ panelOpen: true });
  });

  test('setPanelOpen is idempotent — no writeSession when value unchanged', async () => {
    const writeSession = vi.fn();
    const controller = makeController({ writeSession });
    await controller.enterIde({ seedPath: null });
    controller.setPanelOpen(true);
    writeSession.mockClear();

    controller.setPanelOpen(true);

    expect(writeSession).not.toHaveBeenCalled();
  });

  test('getPanelHeight returns null by default', async () => {
    const controller = makeController();
    await controller.enterIde({ seedPath: null });
    expect(controller.getPanelHeight()).toBeNull();
  });

  test('setPanelHeight / getPanelHeight round-trips and persists to session', async () => {
    const writeSession = vi.fn();
    const controller = makeController({ writeSession });
    await controller.enterIde({ seedPath: null });
    writeSession.mockClear();

    controller.setPanelHeight(240);

    expect(controller.getPanelHeight()).toBe(240);
    expect(writeSession).toHaveBeenCalledTimes(1);
    expect(writeSession.mock.calls[0][0]).toMatchObject({ panelHeight: 240 });
  });

  test('setPanelHeight is idempotent — no writeSession when value unchanged', async () => {
    const writeSession = vi.fn();
    const controller = makeController({ writeSession });
    await controller.enterIde({ seedPath: null });
    controller.setPanelHeight(240);
    writeSession.mockClear();

    controller.setPanelHeight(240);

    expect(writeSession).not.toHaveBeenCalled();
  });

  test('session restore populates panelOpen and panelHeight', async () => {
    const controller = makeController({
      readSession: vi.fn().mockReturnValue({
        tabs: [],
        active: null,
        panelOpen: true,
        panelHeight: 300,
      }),
    });

    await controller.enterIde({ seedPath: null });

    expect(controller.getPanelOpen()).toBe(true);
    expect(controller.getPanelHeight()).toBe(300);
  });

  test('session restore with absent panel fields uses defaults', async () => {
    const controller = makeController({
      readSession: vi.fn().mockReturnValue({ tabs: [], active: null }),
    });

    await controller.enterIde({ seedPath: null });

    expect(controller.getPanelOpen()).toBe(false);
    expect(controller.getPanelHeight()).toBeNull();
  });
});
