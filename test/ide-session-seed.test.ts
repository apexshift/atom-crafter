// @vitest-environment node
// IDE session restore vs the canvas page seed: closing every tab and coming
// back to IDE reopens the page being edited, rather than an empty editor.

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

describe('IDE entry — seed when the session has no tabs', () => {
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

  test('restored tabs are kept as they were — the page is not forced in', async () => {
    const controller = makeController({
      readSession: vi.fn().mockReturnValue({ tabs: ['/proj/src/a.ts'], active: '/proj/src/a.ts' }),
    });

    await controller.enterIde({ seedPath: PAGE });

    expect(controller.getBuffers().map((b) => b.path)).toEqual(['/proj/src/a.ts']);
  });
});
