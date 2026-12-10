// @vitest-environment node
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { boundaryViolations } from '../../scripts/feature-import-boundary.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

describe('feature import boundary', () => {
  it('allows app to import many features and rejects that from any other directory', () => {
    const app = boundaryViolations([
      {
        path: 'electron-renderer/app/loadManagerBodies.ts',
        specs: ['../features/pages/pages.tsx', '../features/git/history.tsx'],
      },
    ]);
    const panels = boundaryViolations([
      {
        path: 'electron-renderer/panels/host.ts',
        specs: ['../features/pages/pages.tsx', '../features/git/history.tsx'],
      },
    ]);
    const one = boundaryViolations([
      { path: 'electron-renderer/page/usePageModel.ts', specs: ['../features/pages/PagesPanel.tsx'] },
    ]);
    const inside = boundaryViolations([
      {
        path: 'electron-renderer/features/git/history.tsx',
        specs: ['../features/pages/pages.tsx', '../features/assets/assets.tsx'],
      },
    ]);

    expect(app).toEqual([]);
    expect(one).toEqual([]);
    expect(inside).toEqual([]);
    expect(panels).toEqual([
      'electron-renderer/panels/host.ts imports 2 features (git, pages). Only electron-renderer/app may import many features.',
    ]);
  });

  it('passes on this repo', () => {
    const result = spawnSync(process.execPath, ['scripts/feature-import-boundary.mjs'], {
      cwd: repo,
      encoding: 'utf8',
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('only app imports many features');
  });
});
