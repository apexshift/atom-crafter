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
      include: ['src/**/*', 'electron/**/*', 'shared/**/*', 'frame/**/*'],
    }),
  );
  writeFile('frame/.gitkeep', '');
  writeFile(
    'src/probe.ts',
    "import type { BrowserWindow } from 'electron';\nexport type Probe = BrowserWindow;\n",
  );
  writeFile(
    'src/folder.ts',
    "import type { MainProbe } from '../electron/main.ts';\nexport type FolderProbe = MainProbe;\n",
  );
  writeFile(
    'electron/main.ts',
    "import type { BrowserWindow } from 'electron';\nexport type MainProbe = BrowserWindow;\n",
  );
  writeFile(
    'shared/leak.ts',
    "import type { Probe } from '../src/probe.ts';\nexport type Leak = Probe;\n",
  );
  writeFile(
    'src/ui/widget.ts',
    "import type { Panel } from '../panels/panel.ts';\nexport type Widget = Panel;\n",
  );
  writeFile('src/panels/panel.ts', 'export type Panel = { id: string };\n');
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
    roots: ['src', 'electron', 'shared', 'frame'],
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
      include: ['src/**/*', 'electron/**/*', 'shared/**/*', 'frame/**/*'],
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
    roots: ['src', 'frame'],
  });
}

describe('dependency cruise', () => {
  it('rejects a type-only import of electron from src, and the other forbidden edges', () => {
    writeTree();
    const result = cruise(path.join(dir, 'scripts', 'known.json'));

    expect(result.status).not.toBe(0);
    expect(result.output).toMatch(/src-not-to-electron: src\/probe\.ts → node_modules\/\.pnpm\/electron@1\.0\.0\/node_modules\/electron\//);
    expect(result.output).toMatch(/src-not-to-electron: src\/folder\.ts → electron\/main\.ts/);
    expect(result.output).not.toMatch(/electron\/main\.ts → /);
    expect(result.output).toMatch(/electron-shared-not-to-src: shared\/leak\.ts → src\/probe\.ts/);
    expect(result.output).toMatch(/ui-not-to-panels-ipc-app: src\/ui\/widget\.ts → src\/panels\/panel\.ts/);
  }, 20_000);

  it('ignores a known type-only edge and still fails a new one', () => {
    writeTree();
    const knownPath = path.join(dir, 'scripts', 'known.json');
    const recorded = spawnSync(
      process.execPath,
      [
        dependencyCruiseBin,
        'src',
        'electron',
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
      'src/again.ts',
      "import type { app } from 'electron';\nexport type Again = typeof app;\n",
    );
    const added = cruise(knownPath);
    expect(added.status).not.toBe(0);
    expect(added.output).toMatch(/src-not-to-electron: src\/again\.ts → /);
  }, 20_000);

  it('rejects a non-owner import of a saved-state setter', () => {
    writeTree();
    writeFile('electron/settings.ts', 'export const sound = false;\n');
    writeFile('electron/recents.ts', 'export const recents: string[] = [];\n');
    writeFile('electron/project/projectMeta.ts', 'export const meta = true;\n');
    writeFile(
      'electron/app/main.ts',
      "import { sound } from '../settings.ts';\nexport const mainSound = sound;\n",
    );
    writeFile(
      'electron/design-system/designSystemProject.ts',
      "import { meta } from '../project/projectMeta.ts';\nexport const project = meta;\n",
    );
    writeFile(
      'electron/leak-settings.ts',
      "import { sound } from './settings.ts';\nimport { recents } from './recents.ts';\nimport { meta } from './project/projectMeta.ts';\nexport const leak = { sound, recents, meta };\n",
    );
    writeFile('src/git/useGitStore.ts', 'export const git = true;\n');
    writeFile(
      'src/page/usePageStore.ts',
      "import { git } from '../git/useGitStore.ts';\nexport const page = git;\n",
    );

    const result = cruise(path.join(dir, 'scripts', 'known.json'));

    expect(result.status).not.toBe(0);
    expect(result.output).toMatch(/app-settings-setters-only-owner: electron\/leak-settings\.ts → electron\/settings\.ts/);
    expect(result.output).toMatch(/recents-setters-only-owner: electron\/leak-settings\.ts → electron\/recents\.ts/);
    expect(result.output).toMatch(
      /project-meta-setters-only-owner: electron\/leak-settings\.ts → electron\/project\/projectMeta\.ts/,
    );
    expect(result.output).toMatch(
      /zustand-setters-only-owner: src\/page\/usePageStore\.ts → src\/git\/useGitStore\.ts/,
    );
    expect(result.output).not.toMatch(/electron\/app\/main\.ts → electron\/settings\.ts/);
    expect(result.output).not.toMatch(/designSystemProject\.ts → electron\/project\/projectMeta\.ts/);
  }, 20_000);

  it('keeps frame/ off electron, src, and Node, and keeps electron/ off frame/ except preload', () => {
    writeTree();
    writeFile(
      'frame/bridge.ts',
      "import { app } from 'electron';\nimport fs from 'node:fs';\nimport type { Probe } from '../src/probe.ts';\nexport type Bridge = Probe;\nexport const bridge = { app, fs };\n",
    );
    writeFile('frame/api.ts', 'export const frameApi = true;\n');
    writeFile(
      'electron/leak-frame.ts',
      "import { frameApi } from '../frame/api.ts';\nexport const leak = frameApi;\n",
    );
    writeFile(
      'electron/preload/nested.ts',
      "import { frameApi } from '../../frame/api.ts';\nexport const nested = frameApi;\n",
    );
    writeFile(
      'electron/preload.ts',
      "import { frameApi } from '../frame/api.ts';\nexport const preload = frameApi;\n",
    );

    const result = cruise(path.join(dir, 'scripts', 'known.json'));

    expect(result.status).not.toBe(0);
    expect(result.output).toMatch(
      /frame-not-to-electron-or-src: frame\/bridge\.ts → node_modules\/\.pnpm\/electron@1\.0\.0\/node_modules\/electron\//,
    );
    expect(result.output).toMatch(/frame-not-to-electron-or-src: frame\/bridge\.ts → src\/probe\.ts/);
    expect(result.output).toMatch(/frame-not-to-node: frame\/bridge\.ts → fs/);
    expect(result.output).toMatch(/electron-not-to-frame: electron\/leak-frame\.ts → frame\/api\.ts/);
    expect(result.output).toMatch(/electron-not-to-frame: electron\/preload\/nested\.ts → frame\/api\.ts/);
    expect(result.output).not.toMatch(/electron-not-to-frame: electron\/preload\.ts/);
  }, 20_000);

  it('rejects a cross-feature import and a ui import of a feature, and allows the same feature', () => {
    writeFeatureFixture();
    writeFile('src/features/a/a.ts', 'export const a = 1;\n');
    writeFile('src/features/a/inner.ts', 'export const inner = 1;\n');
    writeFile(
      'src/features/a/same.ts',
      "import { a } from './a.ts';\nimport { inner } from './inner.ts';\nexport const same = a + inner;\n",
    );
    writeFile(
      'src/features/a/nested/deep.ts',
      "import { inner } from '../inner.ts';\nexport const deep = inner;\n",
    );
    writeFile('src/features/a-extra/extra.ts', 'export const extra = 1;\n');
    writeFile('src/features/b/b.ts', 'export const b = 1;\nexport type FeatureB = number;\n');
    writeFile(
      'src/features/a/from-b.ts',
      "import { b } from '../b/b.ts';\nexport const fromB = b;\n",
    );
    writeFile(
      'src/features/a/type-from-b.ts',
      "import type { FeatureB } from '../b/b.ts';\nexport type FromB = FeatureB;\n",
    );
    writeFile(
      'src/features/a/from-extra.ts',
      "import { extra } from '../a-extra/extra.ts';\nexport const fromExtra = extra;\n",
    );
    writeFile(
      'src/ui/from-feature.ts',
      "import { a } from '../features/a/a.ts';\nexport const widget = a;\n",
    );
    writeFile(
      'src/panels/host.ts',
      "import { a } from '../features/a/a.ts';\nimport { b } from '../features/b/b.ts';\nexport const host = { a, b };\n",
    );
    writeFile(
      'src/style-panel/view.ts',
      "import { a } from '../features/a/a.ts';\nexport const view = a;\n",
    );

    const result = cruiseFeatures();

    expect(result.status).not.toBe(0);
    expect(result.output).toMatch(
      /features-not-to-other-features: src\/features\/a\/from-b\.ts → src\/features\/b\/b\.ts/,
    );
    expect(result.output).toMatch(
      /features-not-to-other-features: src\/features\/a\/type-from-b\.ts → src\/features\/b\/b\.ts/,
    );
    expect(result.output).toMatch(
      /features-not-to-other-features: src\/features\/a\/from-extra\.ts → src\/features\/a-extra\/extra\.ts/,
    );
    expect(result.output).toMatch(
      /ui-not-to-features: src\/ui\/from-feature\.ts → src\/features\/a\/a\.ts/,
    );
    expect(result.output).not.toMatch(/features-not-to-other-features: src\/features\/a\/same\.ts/);
    expect(result.output).not.toMatch(/features-not-to-other-features: src\/features\/a\/nested\/deep\.ts/);
    expect(result.output).not.toMatch(/src\/panels\/host\.ts → /);
    expect(result.output).not.toMatch(/src\/style-panel\/view\.ts → /);
  }, 20_000);

  it('accepts an empty features directory and a feature that only imports itself', () => {
    writeFeatureFixture();
    writeFile('src/features/.gitkeep', '');
    writeFile('src/ok.ts', 'export const ok = true;\n');
    writeFile('src/ui/plain.ts', "import { ok } from '../ok.ts';\nexport const plain = ok;\n");
    writeFile('src/panels/panel.ts', 'export const panel = true;\n');
    writeFile('src/style-panel/view.ts', 'export const view = true;\n');

    const empty = cruiseFeatures();
    expect(empty.status).toBe(0);
    expect(empty.output).not.toMatch(/features-not-to-other-features|ui-not-to-features/);

    writeFile('src/features/pages/page.ts', 'export const page = 1;\n');
    writeFile(
      'src/features/pages/use-page.ts',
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
        'electron/preload.ts',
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
    expect(sources).toContain('electron/preload.ts');
    expect(sources).toContain('frame/morphClient.ts');
  }, 20_000);
});
