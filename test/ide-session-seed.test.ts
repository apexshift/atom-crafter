// @vitest-environment node
// IDE entry always opens the canvas page (the file being edited in Visual)
// as the active tab; the rest of the session is restored around it.

import { describe, test, expect, vi } from 'vitest';
import { createIdeModeController } from '../src/ide/ideModeController.ts';

const PAGE = '/proj/src/pages/index.astro';

function makeController(
  overrides: Partial<Parameters<typeof createIdeModeController>[0]> = {},
) {
  return createIdeModeController({
    flushVisual: vi.fn().mockResolvedValue(undefined),
    reloadPageModel: vi.fn().mockResolvedValue(undefined),
    readFile: vi.fn().mockResolvedValue('page'),
    writeFile: vi.fn().mockResolvedValue(undefined),
    mkdir: vi.fn().mockResolvedValue(undefined),
    rename: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
    readSession: vi.fn().mockReturnValue(null),
    writeSession: vi.fn(),
    ...overrides,
  });
}

describe('IDE entry — the canvas page is always open and active', () => {
  test('a session whose tabs were all closed reopens the canvas page', async () => {
    const writeSession = vi.fn();
    const controller = makeController({
      readSession: vi.fn().mockReturnValue({ tabs: [], active: null, treeWidth: 300 }),
      writeSession,
    });

    await controller.enterIde({ seedPath: PAGE });

    expect(controller.getBuffers().map((b) => b.path)).toEqual([PAGE]);
    expect(controller.getActiveBuffer()?.path).toBe(PAGE);
    // The rest of the session (tree width) is still restored.
    expect(controller.getTreeWidth()).toBe(300);
    expect(writeSession.mock.calls.at(-1)?.[0]).toEqual({ tabs: [PAGE], active: PAGE, treeWidth: 300 });
  });

  test('closing the tab, leaving, and coming back reopens it', async () => {
    let stored: unknown = null;
    const controller = makeController({
      readSession: vi.fn(() => stored as never),
      writeSession: vi.fn((s) => {
        stored = s;
      }),
    });

    await controller.enterIde({ seedPath: PAGE });
    await controller.closeTab(PAGE);
    expect(controller.getBuffers()).toEqual([]);
    await controller.leaveIde();

    await controller.enterIde({ seedPath: PAGE });
    expect(controller.getActiveBuffer()?.path).toBe(PAGE);
  });

  test('with other tabs restored, the page is added at the end and made active', async () => {
    const writeSession = vi.fn();
    const controller = makeController({
      readSession: vi.fn().mockReturnValue({ tabs: ['/proj/src/a.ts'], active: '/proj/src/a.ts' }),
      writeSession,
    });

    await controller.enterIde({ seedPath: PAGE });

    expect(controller.getBuffers().map((b) => b.path)).toEqual(['/proj/src/a.ts', PAGE]);
    expect(controller.getActiveBuffer()?.path).toBe(PAGE);
    expect(writeSession.mock.calls.at(-1)?.[0]).toEqual({ tabs: ['/proj/src/a.ts', PAGE], active: PAGE });
  });

  test('a page already among the restored tabs keeps its place and becomes active', async () => {
    const controller = makeController({
      readSession: vi.fn().mockReturnValue({ tabs: [PAGE, '/proj/src/a.ts'], active: '/proj/src/a.ts' }),
    });

    await controller.enterIde({ seedPath: PAGE });

    expect(controller.getBuffers().map((b) => b.path)).toEqual([PAGE, '/proj/src/a.ts']);
    expect(controller.getActiveBuffer()?.path).toBe(PAGE);
  });

  test('a missing page leaves the restored tabs and their active tab alone', async () => {
    const readFile = vi.fn(async (path: string) => {
      if (path === PAGE) throw new Error('ENOENT');
      return 'A';
    });
    const controller = makeController({
      readFile,
      readSession: vi.fn().mockReturnValue({ tabs: ['/proj/src/a.ts'], active: '/proj/src/a.ts' }),
    });

    await controller.enterIde({ seedPath: PAGE });

    expect(controller.getBuffers().map((b) => b.path)).toEqual(['/proj/src/a.ts']);
    expect(controller.getActiveBuffer()?.path).toBe('/proj/src/a.ts');
  });
});
