// @vitest-environment node
// IDE File tree scope: project content (src, public, docs) by default, all
// files behind an advanced toggle persisted in IDE session state.

import { describe, test, expect, vi } from 'vitest';
import {
  scopeRels,
  isScopeRoot,
  SCOPED_ROOTS,
} from '../../electron-renderer/features/ide/fileTreeModel.ts';
import { createIdeModeController } from '../../electron-renderer/features/ide/ideModeController.ts';

const LISTING = [
  'astro.config.mjs',
  'package.json',
  'src/pages/index.astro',
  'public/favicon.svg',
  'docs/guide.md',
  'scripts/build.mjs',
  'srcfoo/x.ts',
  '.github/workflows/ci.yml',
];

describe('scopeRels', () => {
  test('project content keeps only paths under src, public, and docs', () => {
    expect(scopeRels(LISTING, false)).toEqual([
      'src/pages/index.astro',
      'public/favicon.svg',
      'docs/guide.md',
    ]);
  });

  test('all files keeps the whole listing', () => {
    expect(scopeRels(LISTING, true)).toEqual(LISTING);
  });

  test('scope roots are exactly the three top-level folders', () => {
    expect(SCOPED_ROOTS).toEqual(['src', 'public', 'docs']);
    expect(isScopeRoot('src')).toBe(true);
    expect(isScopeRoot('docs')).toBe(true);
    expect(isScopeRoot('src/pages')).toBe(false);
    expect(isScopeRoot('scripts')).toBe(false);
  });
});

describe('IDE mode controller — show all files', () => {
  function makeController(
    overrides: Partial<Parameters<typeof createIdeModeController>[0]> = {},
  ) {
    return createIdeModeController({
      flushVisual: vi.fn().mockResolvedValue(undefined),
      reloadPageModel: vi.fn().mockResolvedValue(undefined),
      readFile: vi.fn().mockResolvedValue('A'),
      writeFile: vi.fn().mockResolvedValue(undefined),
      mkdir: vi.fn().mockResolvedValue(undefined),
      rename: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
      readSession: vi.fn().mockReturnValue(null),
      writeSession: vi.fn(),
      ...overrides,
    });
  }

  test('defaults to project content and persists the toggle', async () => {
    const writeSession = vi.fn();
    const controller = makeController({ writeSession });
    await controller.enterIde({ seedPath: '/proj/src/a.astro' });

    expect(controller.getShowAllFiles()).toBe(false);
    expect(writeSession.mock.calls.at(-1)?.[0]).not.toHaveProperty('showAllFiles');

    controller.setShowAllFiles(true);

    expect(controller.getShowAllFiles()).toBe(true);
    expect(writeSession.mock.calls.at(-1)?.[0]).toEqual({
      tabs: ['/proj/src/a.astro'],
      active: '/proj/src/a.astro',
      showAllFiles: true,
    });
  });

  test('restores the toggle from session', async () => {
    const controller = makeController({
      readSession: vi.fn().mockReturnValue({ tabs: [], active: null, showAllFiles: true }),
    });
    await controller.enterIde();
    expect(controller.getShowAllFiles()).toBe(true);
  });
});
