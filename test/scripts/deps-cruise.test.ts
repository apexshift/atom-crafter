// @vitest-environment node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  dependencyCruiseBin,
  repoCruiseOptions,
  runDependencyCruise,
} from '../../scripts/deps-cruise.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const configPath = path.join(repoRoot, '.dependency-cruiser.cjs');

let dir: string;

afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

function writeFile(rel: string, contents: string) {
  const full = path.join(dir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, contents);
}

function writeTree() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deps-cruise-'));
  writeFile(
    'tsconfig.deps.json',
    JSON.stringify({
      compilerOptions: {
        target: 'ESNext',
        module: 'ESNext',
        moduleResolution: 'bundler',
        strict: true,
        jsx: 'react-jsx',
        noEmit: true,
      },
      include: ['electron-renderer/**/*', 'electron-main/**/*', 'shared/**/*', 'frame/**/*'],
    }),
  );
  writeFile('frame/.gitkeep', '');
  writeFile(
    'electron-renderer/probe.ts',
    "import type { BrowserWindow } from 'electron';\nexport type Probe = BrowserWindow;\n",
  );
  writeFile(
    'electron-renderer/folder.ts',
    "import type { MainProbe } from '../electron-main/main.ts';\nexport type FolderProbe = MainProbe;\n",
  );
  writeFile(
    'electron-main/main.ts',
    "import type { BrowserWindow } from 'electron';\nexport type MainProbe = BrowserWindow;\n",
  );
  writeFile(
    'shared/leak.ts',
    "import type { Probe } from '../electron-renderer/probe.ts';\nexport type Leak = Probe;\n",
  );
  writeFile(
    'electron-renderer/primitives/ui/widget.ts',
    "import type { Panel } from '../../platform/panel.ts';\nexport type Widget = Panel;\n",
  );
  writeFile('electron-renderer/platform/panel.ts', 'export type Panel = { id: string };\n');
  writeFile('scripts/known.json', '[]\n');
  const electronPkg = path.join(
    dir,
    'node_modules/.pnpm/electron@1.0.0/node_modules/electron',
  );
  fs.mkdirSync(electronPkg, { recursive: true });
  fs.writeFileSync(
    path.join(electronPkg, 'package.json'),
    JSON.stringify({ name: 'electron', main: 'index.js', types: 'electron.d.ts' }),
  );
  fs.writeFileSync(path.join(electronPkg, 'index.js'), 'export {}\n');
  fs.writeFileSync(path.join(electronPkg, 'electron.d.ts'), 'export type BrowserWindow = { id: number };\nexport function app(): void;\n');
  fs.symlinkSync(electronPkg, path.join(dir, 'node_modules/electron'));
}

function cruise(knownPath: string) {
  return runDependencyCruise({
    cwd: dir,
    configPath,
    knownPath,
    roots: ['electron-renderer', 'electron-main', 'shared', 'frame'],
  });
}

function writeFeatureFixture() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deps-cruise-'));
  writeFile(
    'tsconfig.deps.json',
    JSON.stringify({
      compilerOptions: {
        target: 'ESNext',
        module: 'ESNext',
        moduleResolution: 'bundler',
        strict: true,
        noEmit: true,
      },
      include: ['electron-renderer/**/*', 'electron-main/**/*', 'shared/**/*', 'frame/**/*'],
    }),
  );
  writeFile('frame/.gitkeep', '');
  writeFile('scripts/known.json', '[]\n');
}

function cruiseFeatures() {
  return runDependencyCruise({
    cwd: dir,
    configPath,
    knownPath: path.join(dir, 'scripts', 'known.json'),
    roots: ['electron-renderer', 'frame'],
  });
}

describe('dependency cruise', () => {
  it('rejects a type-only import of electron from src, and the other forbidden edges', () => {
    writeTree();
    const result = cruise(path.join(dir, 'scripts', 'known.json'));

    expect(result.status).not.toBe(0);
    expect(result.output).toMatch(/src-not-to-electron: electron-renderer\/probe\.ts → node_modules\/\.pnpm\/electron@1\.0\.0\/node_modules\/electron\//);
    expect(result.output).toMatch(/src-not-to-electron: electron-renderer\/folder\.ts → electron-main\/main\.ts/);
    expect(result.output).not.toMatch(/electron-main\/main\.ts → /);
    expect(result.output).toMatch(/electron-shared-not-to-src: shared\/leak\.ts → electron-renderer\/probe\.ts/);
    expect(result.output).toMatch(/ui-not-to-platform-or-app: electron-renderer\/primitives\/ui\/widget\.ts → electron-renderer\/platform\/panel\.ts/);
  }, 20_000);

  it('ignores a known type-only edge and still fails a new one', () => {
    writeTree();
    const knownPath = path.join(dir, 'scripts', 'known.json');
    const recorded = spawnSync(
      process.execPath,
      [
        dependencyCruiseBin,
        'electron-renderer',
        'electron-main',
        'shared',
        'frame',
        '--config',
        configPath,
        '--baseline',
        knownPath,
        '--baseline-mode',
        'full',
        '--output-type',
        'err',
      ],
      { cwd: dir, encoding: 'utf8' },
    );
    expect(recorded.status).toBe(0);

    const ignored = cruise(knownPath);
    expect(ignored.status).toBe(0);

    writeFile(
      'electron-renderer/again.ts',
      "import type { app } from 'electron';\nexport type Again = typeof app;\n",
    );
    const added = cruise(knownPath);
    expect(added.status).not.toBe(0);
    expect(added.output).toMatch(/src-not-to-electron: electron-renderer\/again\.ts → /);
  }, 20_000);

  it('rejects a non-owner import of a saved-state setter', () => {
    writeTree();
    writeFile('electron-main/app/settings.ts', 'export const sound = false;\n');
    writeFile('electron-main/app/recents.ts', 'export const recents: string[] = [];\n');
    writeFile('electron-main/documents/projectMeta.ts', 'export const meta = true;\n');
    writeFile(
      'electron-main/app/main.ts',
      "import { sound } from './settings.ts';\nexport const mainSound = sound;\n",
    );
    writeFile(
      'electron-main/design-system/designSystemProject.ts',
      "import { meta } from '../documents/projectMeta.ts';\nexport const project = meta;\n",
    );
    writeFile(
      'electron-main/leak-settings.ts',
      "import { sound } from './app/settings.ts';\nimport { recents } from './app/recents.ts';\nimport { meta } from './documents/projectMeta.ts';\nexport const leak = { sound, recents, meta };\n",
    );
    writeFile(
      'electron-main/project/scaffold.ts',
      "import { meta } from '../documents/projectMeta.ts';\nexport const scaffold = meta;\n",
    );
    writeFile(
      'electron-main/project/layerUpgrade.ts',
      "import { meta } from '../documents/projectMeta.ts';\nexport const upgrade = meta;\n",
    );
    writeFile('electron-renderer/client/git/useGitStore.ts', 'export const git = true;\n');
    writeFile(
      'electron-renderer/page/usePageStore.ts',
      "import { git } from '../client/git/useGitStore.ts';\nexport const page = git;\n",
    );

    const result = cruise(path.join(dir, 'scripts', 'known.json'));

    expect(result.status).not.toBe(0);
    expect(result.output).toMatch(/app-settings-setters-only-owner: electron-main\/leak-settings\.ts → electron-main\/app\/settings\.ts/);
    expect(result.output).toMatch(/recents-setters-only-owner: electron-main\/leak-settings\.ts → electron-main\/app\/recents\.ts/);
    expect(result.output).toMatch(
      /project-meta-setters-only-owner: electron-main\/leak-settings\.ts → electron-main\/documents\/projectMeta\.ts/,
    );
    expect(result.output).toMatch(
      /zustand-setters-only-owner: electron-renderer\/page\/usePageStore\.ts → electron-renderer\/client\/git\/useGitStore\.ts/,
    );
    expect(result.output).not.toMatch(/electron-main\/app\/main\.ts → electron-main\/app\/settings\.ts/);
    expect(result.output).not.toMatch(/designSystemProject\.ts → electron-main\/documents\/projectMeta\.ts/);
    expect(result.output).not.toMatch(/scaffold\.ts → electron-main\/documents\/projectMeta\.ts/);
    expect(result.output).not.toMatch(/layerUpgrade\.ts → electron-main\/documents\/projectMeta\.ts/);
  }, 20_000);

  it('keeps frame/ off electron, src, and Node, and keeps electron-main/ off frame/ except preload', () => {
    writeTree();
    writeFile(
      'frame/bridge.ts',
      "import { app } from 'electron';\nimport fs from 'node:fs';\nimport type { Probe } from '../electron-renderer/probe.ts';\nexport type Bridge = Probe;\nexport const bridge = { app, fs };\n",
    );
    writeFile('frame/api.ts', 'export const frameApi = true;\n');
    writeFile(
      'electron-main/leak-frame.ts',
      "import { frameApi } from '../frame/api.ts';\nexport const leak = frameApi;\n",
    );
    writeFile(
      'electron-main/preload/nested.ts',
      "import { frameApi } from '../../frame/api.ts';\nexport const nested = frameApi;\n",
    );
    writeFile(
      'electron-main/preload.ts',
      "import { frameApi } from '../frame/api.ts';\nexport const preload = frameApi;\n",
    );

    const result = cruise(path.join(dir, 'scripts', 'known.json'));

    expect(result.status).not.toBe(0);
    expect(result.output).toMatch(
      /frame-not-to-electron-or-src: frame\/bridge\.ts → node_modules\/\.pnpm\/electron@1\.0\.0\/node_modules\/electron\//,
    );
    expect(result.output).toMatch(/frame-not-to-electron-or-src: frame\/bridge\.ts → electron-renderer\/probe\.ts/);
    expect(result.output).toMatch(/frame-not-to-node: frame\/bridge\.ts → fs/);
    expect(result.output).toMatch(/electron-not-to-frame: electron-main\/leak-frame\.ts → frame\/api\.ts/);
    expect(result.output).toMatch(/electron-not-to-frame: electron-main\/preload\/nested\.ts → frame\/api\.ts/);
    expect(result.output).not.toMatch(/electron-not-to-frame: electron-main\/preload\.ts/);
  }, 20_000);

  it('rejects a cross-feature import and a ui import of a feature, and allows the same feature', () => {
    writeFeatureFixture();
    writeFile('electron-renderer/features/a/a.ts', 'export const a = 1;\n');
    writeFile('electron-renderer/features/a/inner.ts', 'export const inner = 1;\n');
    writeFile(
      'electron-renderer/features/a/same.ts',
      "import { a } from './a.ts';\nimport { inner } from './inner.ts';\nexport const same = a + inner;\n",
    );
    writeFile(
      'electron-renderer/features/a/nested/deep.ts',
      "import { inner } from '../inner.ts';\nexport const deep = inner;\n",
    );
    writeFile('electron-renderer/features/a-extra/extra.ts', 'export const extra = 1;\n');
    writeFile('electron-renderer/features/b/b.ts', 'export const b = 1;\nexport type FeatureB = number;\n');
    writeFile(
      'electron-renderer/features/a/from-b.ts',
      "import { b } from '../b/b.ts';\nexport const fromB = b;\n",
    );
    writeFile(
      'electron-renderer/features/a/type-from-b.ts',
      "import type { FeatureB } from '../b/b.ts';\nexport type FromB = FeatureB;\n",
    );
    writeFile(
      'electron-renderer/features/a/from-extra.ts',
      "import { extra } from '../a-extra/extra.ts';\nexport const fromExtra = extra;\n",
    );
    writeFile(
      'electron-renderer/primitives/ui/from-feature.ts',
      "import { a } from '../../features/a/a.ts';\nexport const widget = a;\n",
    );
    writeFile(
      'electron-renderer/panels/host.ts',
      "import { a } from '../features/a/a.ts';\nimport { b } from '../features/b/b.ts';\nexport const host = { a, b };\n",
    );
    writeFile(
      'electron-renderer/style-panel/view.ts',
      "import { a } from '../features/a/a.ts';\nexport const view = a;\n",
    );

    const result = cruiseFeatures();

    expect(result.status).not.toBe(0);
    expect(result.output).toMatch(
      /features-not-to-other-features: electron-renderer\/features\/a\/from-b\.ts → electron-renderer\/features\/b\/b\.ts/,
    );
    expect(result.output).toMatch(
      /features-not-to-other-features: electron-renderer\/features\/a\/type-from-b\.ts → electron-renderer\/features\/b\/b\.ts/,
    );
    expect(result.output).toMatch(
      /features-not-to-other-features: electron-renderer\/features\/a\/from-extra\.ts → electron-renderer\/features\/a-extra\/extra\.ts/,
    );
    expect(result.output).toMatch(
      /ui-not-to-features: electron-renderer\/primitives\/ui\/from-feature\.ts → electron-renderer\/features\/a\/a\.ts/,
    );
    expect(result.output).not.toMatch(/features-not-to-other-features: electron-renderer\/features\/a\/same\.ts/);
    expect(result.output).not.toMatch(/features-not-to-other-features: electron-renderer\/features\/a\/nested\/deep\.ts/);
    expect(result.output).not.toMatch(/electron-renderer\/panels\/host\.ts → /);
    expect(result.output).not.toMatch(/electron-renderer\/style-panel\/view\.ts → /);
  }, 20_000);

  it('rejects a platform import of a feature and allows app to import many', () => {
    writeFeatureFixture();
    writeFile('electron-renderer/features/a/a.ts', 'export const a = 1;\n');
    writeFile('electron-renderer/features/b/b.ts', 'export const b = 1;\n');
    writeFile(
      'electron-renderer/platform/ipc.ts',
      "import { a } from '../features/a/a.ts';\nexport const ipc = a;\n",
    );
    writeFile(
      'electron-renderer/app/host.ts',
      "import { a } from '../features/a/a.ts';\nimport { b } from '../features/b/b.ts';\nexport const host = { a, b };\n",
    );

    const result = cruiseFeatures();

    expect(result.status).not.toBe(0);
    expect(result.output).toMatch(
      /platform-not-to-features: electron-renderer\/platform\/ipc\.ts → electron-renderer\/features\/a\/a\.ts/,
    );
    expect(result.output).not.toMatch(/electron-renderer\/app\/host\.ts → /);
  }, 20_000);

  it('rejects a primitives import of a feature, of app, and of electron-main', () => {
    writeFeatureFixture();
    writeFile('electron-renderer/features/a/a.ts', 'export const a = 1;\n');
    writeFile('electron-renderer/app/shell.ts', 'export const shell = 1;\n');
    writeFile('electron-main/host.ts', 'export const host = 1;\n');
    writeFile(
      'electron-renderer/primitives/ui/from-feature.ts',
      "import { a } from '../../features/a/a.ts';\nexport const button = a;\n",
    );
    writeFile(
      'electron-renderer/primitives/icons/from-app.ts',
      "import { shell } from '../../app/shell.ts';\nexport const mark = shell;\n",
    );
    writeFile(
      'electron-renderer/primitives/ListField.ts',
      "import { host } from '../../electron-main/host.ts';\nexport const field = host;\n",
    );
    writeFile(
      'electron-renderer/app/composer.ts',
      "import { a } from '../features/a/a.ts';\nexport const composer = a;\n",
    );

    const result = runDependencyCruise({
      cwd: dir,
      configPath,
      knownPath: path.join(dir, 'scripts', 'known.json'),
      roots: ['electron-renderer', 'electron-main', 'frame'],
    });

    expect(result.status).not.toBe(0);
    expect(result.output).toMatch(
      /primitives-not-to-features-app-main: electron-renderer\/primitives\/ui\/from-feature\.ts → electron-renderer\/features\/a\/a\.ts/,
    );
    expect(result.output).toMatch(
      /primitives-not-to-features-app-main: electron-renderer\/primitives\/icons\/from-app\.ts → electron-renderer\/app\/shell\.ts/,
    );
    expect(result.output).toMatch(
      /primitives-not-to-features-app-main: electron-renderer\/primitives\/ListField\.ts → electron-main\/host\.ts/,
    );
    expect(result.output).not.toMatch(/primitives-not-to-features-app-main: electron-renderer\/app\/composer\.ts/);
  }, 20_000);

  it('accepts an empty features directory and a feature that only imports itself', () => {
    writeFeatureFixture();
    writeFile('electron-renderer/features/.gitkeep', '');
    writeFile('electron-renderer/ok.ts', 'export const ok = true;\n');
    writeFile('electron-renderer/primitives/ui/plain.ts', "import { ok } from '../../ok.ts';\nexport const plain = ok;\n");
    writeFile('electron-renderer/panels/panel.ts', 'export const panel = true;\n');
    writeFile('electron-renderer/style-panel/view.ts', 'export const view = true;\n');

    const empty = cruiseFeatures();
    expect(empty.status).toBe(0);
    expect(empty.output).not.toMatch(/features-not-to-other-features|ui-not-to-features/);

    writeFile('electron-renderer/features/pages/page.ts', 'export const page = 1;\n');
    writeFile(
      'electron-renderer/features/pages/use-page.ts',
      "import { page } from './page.ts';\nexport const used = page;\n",
    );
    const same = cruiseFeatures();
    expect(same.status).toBe(0);
  }, 20_000);

  it('cruises preload and morphClient', () => {
    const options = repoCruiseOptions();
    const listed = spawnSync(
      process.execPath,
      [
        dependencyCruiseBin,
        'electron-main/preload.ts',
        'frame/morphClient.ts',
        '--config',
        options.configPath,
        '--output-type',
        'json',
        '--max-depth',
        '1',
      ],
      { cwd: options.cwd, encoding: 'utf8' },
    );
    const parsed: { modules: { source: string }[] } = JSON.parse(listed.stdout ?? '');
    const sources = parsed.modules.map((mod) => mod.source);
    expect(sources).toContain('electron-main/preload.ts');
    expect(sources).toContain('frame/morphClient.ts');
  }, 20_000);
});
