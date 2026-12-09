// @vitest-environment node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { placement } from '../../scripts/legal-path.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const script = path.join(repo, 'scripts/new-feature.mjs');

let dir = '';

afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  dir = '';
});

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function featurePath(...parts: string[]) {
  return path.join(dir, 'electron-renderer', 'features', ...parts);
}

const notesReadme = [
  '# notes',
  '',
  'This directory owns the notes feature.',
  '',
  'A file here does not import another feature directory, `electron`, or `electron-main`.',
  '',
].join('\n');

const notesFeature = "export const featureId = 'notes';\n";

const notesRegistry = [
  "import { featureId as featureNotes } from '../features/notes/feature.ts';",
  '',
  'export const registeredFeatureIds = [featureNotes] as const;',
  '',
].join('\n');

describe('new-feature', () => {
  it('writes a legal feature directory and registers the name', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'new-feature-'));
    const result = run(['notes', '--root', dir]);

    expect(result.status).toBe(0);
    const readme = fs.readFileSync(featurePath('notes', 'README.md'), 'utf8');
    expect(readme).toBe(notesReadme);
    expect(readme).toContain('does not import another feature');
    expect(readme).toContain('electron-main');
    expect(fs.readFileSync(featurePath('notes', 'feature.ts'), 'utf8')).toBe(notesFeature);
    expect(fs.readFileSync(path.join(dir, 'electron-renderer', 'app', 'loadFeatures.ts'), 'utf8')).toBe(notesRegistry);
    expect(placement('electron-renderer/features/notes/feature.ts')).toEqual({ legal: true });
  });

  it('a second run exits 0 and keeps the registry import once', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'new-feature-'));
    expect(run(['notes', '--root', dir]).status).toBe(0);
    const registryPath = path.join(dir, 'electron-renderer', 'app', 'loadFeatures.ts');
    const first = fs.readFileSync(registryPath, 'utf8');

    const again = run(['notes', '--root', dir]);

    expect(again.status).toBe(0);
    const second = fs.readFileSync(registryPath, 'utf8');
    expect(second).toBe(first);
    const imports = second.split('\n').filter((line) => line.includes("from '../features/notes/feature.ts'"));
    expect(imports).toEqual([
      "import { featureId as featureNotes } from '../features/notes/feature.ts';",
    ]);
  });

  it('an invalid name exits 1 and creates no feature directory', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'new-feature-'));
    const result = run(['Notes', '--root', dir]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('invalid feature name');
    expect(fs.existsSync(featurePath())).toBe(false);
  });

  it('rejects a panel file outside features and names that directory', () => {
    const place = placement('electron-renderer/panels/handmade.tsx');

    expect(place.legal).toBe(false);
    if (!('advice' in place) || place.legal) {
      throw new Error('handmade panel was legal');
    }
    expect(place.advice).toContain('electron-renderer/features');
  });

  it('a pre-existing feature without the canonical file exits 1 and leaves the registry', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'new-feature-'));
    fs.mkdirSync(featurePath('git'), { recursive: true });
    fs.writeFileSync(featurePath('git', 'history.tsx'), 'export const history = true;\n');
    const registryPath = path.join(dir, 'electron-renderer', 'app', 'loadFeatures.ts');
    const empty = 'export const registeredFeatureIds = [] as const;\n';
    fs.mkdirSync(path.dirname(registryPath), { recursive: true });
    fs.writeFileSync(registryPath, empty);

    const result = run(['git', '--root', dir]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('feature.ts');
    expect(fs.existsSync(featurePath('git', 'feature.ts'))).toBe(false);
    expect(fs.readFileSync(registryPath, 'utf8')).toBe(empty);
  });
});
