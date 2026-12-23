// @vitest-environment node

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, test } from 'vitest';

const ROOT = path.join(import.meta.dirname, '..', '..');

const FRAME_MODULES = [
  'canvasDomEngine.ts',
  'canvasHideOverlay.ts',
  'columnGuidesOverlay.ts',
  'frameHeight.ts',
  'frameMode.ts',
  'hitTest.ts',
  'inbound.ts',
  'inlineEdit.ts',
  'layerPreview.ts',
  'morphClient.ts',
  'nodeBoxes.ts',
  'nodeMeasures.ts',
  'outlines.ts',
  'pageModel.ts',
  'pageQuery.ts',
  'pageReports.ts',
  'scrollIntoView.ts',
  'spacing.ts',
  'stylePreview.ts',
] as const;

const APP_MODULES = [
  'appPaths.ts',
  'autoUpdateSupport.ts',
  'main.ts',
  'menuTemplate.ts',
  'recents.ts',
  'settings.ts',
  'windowBounds.ts',
] as const;

const ELECTRON_ROOT = [
  'atomCrafter.ts',
  'ipcHandle.ts',
  'ipcParse.ts',
  'ipcRequests.ts',
  'mainRequests.ts',
  'preload.ts',
] as const;

const SPECIFIER = /\b(?:from|import)\s*(?:\(\s*)?['"]([^'"]+)['"]/g;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function namesIn(dir: string): string[] {
  return fs.readdirSync(dir).filter((name) => name !== 'README.md').sort();
}

function walkSources(dir: string): string[] {
  const found: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...walkSources(full));
    else if (entry.isFile() && /\.(?:ts|tsx|mjs|cjs|js)$/.test(entry.name)) found.push(full);
  }
  return found;
}

function frameSpecifiers(source: string): string[] {
  return [...source.matchAll(SPECIFIER)]
    .map((match) => match[1])
    .filter((spec): spec is string => spec !== undefined && spec.split('/').includes('frame'));
}

function viteLib(configName: string): { entry: string; fileName: string; outDir: string } {
  const href = pathToFileURL(path.join(ROOT, configName)).href;
  const script = `
    const cfg = (await import(${JSON.stringify(href)})).default;
    const fileName = cfg.build.lib.fileName;
    const resolved = typeof fileName === 'function' ? fileName('es', 'entry') : fileName;
    process.stdout.write(JSON.stringify({
      entry: cfg.build.lib.entry,
      fileName: resolved,
      outDir: cfg.build.outDir,
    }));
  `;
  const stdout = execFileSync(process.execPath, ['--input-type=module', '--eval', script], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const parsed: unknown = JSON.parse(stdout);
  if (!isRecord(parsed)) throw new Error(`${configName} did not print a build record`);
  const { entry, fileName, outDir } = parsed;
  if (typeof entry !== 'string' || typeof fileName !== 'string' || typeof outDir !== 'string') {
    throw new Error(`${configName} build fields are not strings`);
  }
  return { entry, fileName, outDir };
}

describe('stage 5 layout', () => {
  test('frame holds the sixteen canvas modules and morphClient, and the electron copies are gone', () => {
    expect(namesIn(path.join(ROOT, 'frame'))).toEqual([...FRAME_MODULES]);
    expect(fs.existsSync(path.join(ROOT, 'electron-main', 'canvas'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'electron-main', 'morphClient.ts'))).toBe(false);
  });

  test('electron-main/app holds the app modules, settings, and recents', () => {
    expect(namesIn(path.join(ROOT, 'electron-main', 'app'))).toEqual([...APP_MODULES]);
  });

  test('package main points at electron-main/app, and Vite still writes the preload and morph bundles beside each other', () => {
    const pkg: unknown = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    if (!isRecord(pkg) || typeof pkg['main'] !== 'string') throw new Error('package.json main is missing');
    expect(pkg['main']).toBe('dist/electron-main/app/main.js');
    expect(viteLib('vite.preload.config.mjs')).toEqual({
      entry: 'electron-main/preload.ts',
      fileName: 'preload.js',
      outDir: 'dist/electron-main',
    });
    expect(viteLib('vite.morph.config.mjs')).toEqual({
      entry: 'frame/morphClient.ts',
      fileName: 'morphClient.js',
      outDir: 'dist/electron-main',
    });
  });

  test('electron-main/preload.ts is the only electron file that imports frame', () => {
    const importers = walkSources(path.join(ROOT, 'electron-main'))
      .filter((file) => frameSpecifiers(fs.readFileSync(file, 'utf8')).length > 0)
      .map((file) => path.relative(ROOT, file).split(path.sep).join('/'));
    expect(importers).toEqual(['electron-main/preload.ts']);
  });

  test('the electron-main root holds only the six boundary modules', () => {
    const files = fs
      .readdirSync(path.join(ROOT, 'electron-main'), { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name !== 'README.md')
      .map((entry) => entry.name)
      .sort();
    expect(files).toEqual([...ELECTRON_ROOT]);
  });
});
