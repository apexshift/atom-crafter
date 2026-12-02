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
      include: ['src/**/*', 'electron/**/*', 'shared/**/*'],
    }),
  );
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
    roots: ['src', 'electron', 'shared'],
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
  });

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
  });

  it('cruises preload and morphClient', () => {
    const options = repoCruiseOptions();
    const listed = spawnSync(
      process.execPath,
      [
        dependencyCruiseBin,
        'electron/preload.ts',
        'electron/morphClient.ts',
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
    expect(sources).toContain('electron/morphClient.ts');
  });
});
