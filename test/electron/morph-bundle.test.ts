// The preview iframe loads morph as a Vite virtual module inside the *project's*
// Vite server (#767). A tsc emit that still `import`s ../shared/canvasProtocol.js
// fails there — that relative path is not inside the Astro project. The morph
// client must be the Vite-bundled ESM file (vite.morph.config.mjs), same as prod.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { describe, expect, test } from 'vitest';

const require = createRequire(import.meta.url);
const ROOT = path.join(__dirname, '..', '..');
const viteBin = path.join(path.dirname(require.resolve('vite/package.json')), 'bin', 'vite.js');

describe('morph client bundle', () => {
  test('dev supervisor Vite-watches morph, and tsc no longer emits it', () => {
    const src = fs.readFileSync(path.join(ROOT, 'scripts', 'dev-electron.mjs'), 'utf8');
    expect(src).toContain('vite.morph.config.mjs');
    expect(src).toContain('tsconfig.main.json');
    // Morph must not be on the tsc watch line — that emit clobbers the Vite bundle.
    expect(src).not.toMatch(/tsc[^]*tsconfig\.morphClient\.json/);
    expect(src).not.toContain("'tsconfig.main.json', 'tsconfig.morphClient.json'");
  });

  test('tsconfig.morphClient.json typechecks without emitting over the Vite bundle', () => {
    const cfg: unknown = JSON.parse(fs.readFileSync(path.join(ROOT, 'tsconfig.morphClient.json'), 'utf8'));
    const opts =
      typeof cfg === 'object' && cfg !== null && 'compilerOptions' in cfg
        && typeof (cfg as { compilerOptions: unknown }).compilerOptions === 'object'
        && (cfg as { compilerOptions: Record<string, unknown> }).compilerOptions !== null
        ? (cfg as { compilerOptions: Record<string, unknown> }).compilerOptions
        : {};
    expect(opts['noEmit']).toBe(true);
  });

  test('vite morph bundle has no relative canvasProtocol import', { timeout: 30000 }, () => {
    const morphPath = path.join(ROOT, 'dist', 'electron-main', 'morphClient.js');
    const built = spawnSync(
      process.execPath,
      [viteBin, 'build', '--config', 'vite.morph.config.mjs'],
      { cwd: ROOT, encoding: 'utf8' },
    );
    expect(built.status, built.stderr || built.stdout).toBe(0);
    expect(fs.existsSync(morphPath)).toBe(true);
    const src = fs.readFileSync(morphPath, 'utf8');
    expect(src).not.toMatch(/from\s+['"]\.\.\/shared\/canvasProtocol\.js['"]/);
    expect(src).toMatch(/\bCOMMENT\b/);
    expect(src).toMatch(/\bEVENT\b/);
    const listens =
      /import\.meta(?:\.hot|\[["']hot["']\])\s*\.on\(\s*EVENT\.pageChanged/.test(src) ||
      /\.on\(\s*["']atom:page-changed["']/.test(src);
    expect(listens, 'the preview page hears atom:page-changed and patches the class onto the live element').toBe(true);
  });
});
