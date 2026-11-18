// Electron 44 sandboxed preload cannot require() relative local files.
// dist/electron/preload.js must be the Vite CJS bundle, never tsc emit of
// electron/preload.ts (that leaves `require("./canvas/canvasDomEngine.js")`).
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { describe, expect, test } from 'vitest';

const require = createRequire(import.meta.url);
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const ROOT = path.join(__dirname, '..', '..');

describe('sandboxed preload bundle', () => {
  test('dev supervisor tsc-watches main and Vite-watches preload, not tsc preload', () => {
    const src = fs.readFileSync(path.join(ROOT, 'scripts', 'dev-electron.mjs'), 'utf8');
    expect(src).toContain('tsconfig.main.json');
    expect(src).toContain('vite.preload.config.mjs');
    expect(src).not.toContain('tsconfig.preload.json');
  });

  test('preload watcher spawns the vite package CLI through node, like tsc', () => {
    const src = fs.readFileSync(path.join(ROOT, 'scripts', 'dev-electron.mjs'), 'utf8');
    expect(src).toContain("join(dirname(_require.resolve('vite/package.json')), 'bin', 'vite.js')");
    expect(src).not.toContain("'..', '.bin', 'vite'");
    expect(src).toMatch(/spawn\(\s*process\.execPath,\s*\[[^\]]*viteBin/);
    const viteJs = path.join(path.dirname(require.resolve('vite/package.json')), 'bin', 'vite.js');
    expect(fs.existsSync(viteJs)).toBe(true);
  });

  test('production build bundles preload and morph with Vite, then tsc main only', () => {
    const pkg: unknown = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const build = isRecord(pkg) && isRecord(pkg['scripts']) ? pkg['scripts']['build'] : undefined;
    expect(typeof build).toBe('string');
    expect(build).toContain('vite.preload.config.mjs');
    expect(build).toContain('vite.morph.config.mjs');
    expect(build).not.toContain('tsconfig.preload.json');
    expect(build).not.toMatch(/tsc -b tsconfig\.main\.json.*tsconfig\.morphClient/);
  });

  test('tsconfig.preload.json typechecks without emitting over the Vite bundle', () => {
    const cfg: unknown = JSON.parse(fs.readFileSync(path.join(ROOT, 'tsconfig.preload.json'), 'utf8'));
    const opts = isRecord(cfg) && isRecord(cfg['compilerOptions']) ? cfg['compilerOptions'] : {};
    expect(opts['noEmit']).toBe(true);
  });
});
