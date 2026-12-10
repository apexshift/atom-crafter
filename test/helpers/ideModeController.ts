// A controller wired to fake I/O (every dependency a resolved vi.fn), for the
// IDE mode controller test files. Override any dependency per test.

import { vi } from 'vitest';
import { createIdeModeController } from '../../electron-renderer/features/ide/ideModeController.ts';

export function makeController(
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
