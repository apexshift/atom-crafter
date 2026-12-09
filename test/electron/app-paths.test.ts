// @vitest-environment node

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const loader: { install: () => void; restore: () => void } = require('../loadElectronTs.cjs');

type AppPaths = {
  appRoot: () => string;
  preloadPath: () => string;
  morphClientPath: () => string;
  MODULE_EXT: string;
};

function isAppPaths(value: unknown): value is AppPaths {
  if (typeof value !== 'object' || value === null) return false;
  if (!('appRoot' in value) || typeof value.appRoot !== 'function') return false;
  if (!('preloadPath' in value) || typeof value.preloadPath !== 'function') return false;
  if (!('morphClientPath' in value) || typeof value.morphClientPath !== 'function') return false;
  return 'MODULE_EXT' in value && typeof value.MODULE_EXT === 'string';
}

function loadAppPaths(id: string): AppPaths {
  const loaded: unknown = require(id);
  if (!isAppPaths(loaded)) throw new Error(`expected app paths from ${id}`);
  return loaded;
}

function packageName(root: string): string {
  const parsed: unknown = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  if (typeof parsed !== 'object' || parsed === null || !('name' in parsed) || typeof parsed.name !== 'string') {
    throw new Error('package.json has no name');
  }
  return parsed.name;
}

function expectAppRoot(paths: AppPaths, ext: string): void {
  const root = paths.appRoot();
  expect(root, 'appRoot is the directory that contains package.json').toBe(ROOT);
  expect(packageName(root)).toBe('atomcrafter');
  expect(paths.preloadPath()).toBe(path.join(root, 'dist', 'electron-main', 'preload.js'));
  expect(paths.morphClientPath()).toBe(path.join(root, 'dist', 'electron-main', 'morphClient.js'));
  expect(paths.MODULE_EXT).toBe(ext);
}

describe('app paths', () => {
  beforeAll(() => {
    loader.install();
  });

  afterAll(() => {
    loader.restore();
  });

  test('a source run resolves the directory that contains package.json', () => {
    expectAppRoot(loadAppPaths(path.join(ROOT, 'electron-main', 'app', 'appPaths.ts')), '.ts');
  });

  test('a dist run resolves the directory that contains package.json', () => {
    const outConfig = path.join(ROOT, 'dist', 'app-paths-pin.tsconfig.json');
    fs.mkdirSync(path.dirname(outConfig), { recursive: true });
    fs.writeFileSync(
      outConfig,
      `${JSON.stringify({
        extends: '../tsconfig.main.json',
        include: ['../electron-main/app/appPaths.ts'],
        compilerOptions: {
          incremental: false,
          composite: false,
          rootDir: '..',
          outDir: '.',
        },
      })}\n`,
    );
    const tsc = path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
    execFileSync(process.execPath, [tsc, '-p', outConfig, '--pretty', 'false'], {
      cwd: ROOT,
      stdio: 'inherit',
    });
    expectAppRoot(loadAppPaths(path.join(ROOT, 'dist', 'electron-main', 'app', 'appPaths.js')), '.js');
  }, 60_000);
});
