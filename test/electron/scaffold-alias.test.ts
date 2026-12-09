// @vitest-environment node
// Seam: a project created by the shared in-app scaffolder resolves `@/…` to `src`.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, test } from 'vitest';
import ts from 'typescript';
import { createServer, type ViteDevServer } from 'vite';
import { scaffoldProject } from '../../electron-main/project/scaffold.ts';
import { generateWpProjectFiles } from '../../electron-main/wp/wpProjectScaffolder.ts';

function writeAstroConfigStub(dir: string): void {
  const astroDir = path.join(dir, 'node_modules', 'astro');
  fs.mkdirSync(path.join(astroDir, 'config'), { recursive: true });
  fs.writeFileSync(
    path.join(astroDir, 'package.json'),
    JSON.stringify({ name: 'astro', type: 'module' }),
  );
  fs.writeFileSync(
    path.join(astroDir, 'config.js'),
    'export function defineConfig(config) { return config; }\n',
  );
}

type StringAlias = { find: string | RegExp; replacement: string };

function readAliases(mod: unknown): StringAlias[] | undefined {
  if (typeof mod !== 'object' || mod === null) return undefined;
  const exported = Reflect.get(mod, 'default');
  if (typeof exported !== 'object' || exported === null) return undefined;
  const vite = Reflect.get(exported, 'vite');
  if (typeof vite !== 'object' || vite === null) return undefined;
  const resolve = Reflect.get(vite, 'resolve');
  if (typeof resolve !== 'object' || resolve === null) return undefined;
  const alias = Reflect.get(resolve, 'alias');
  if (!Array.isArray(alias)) return undefined;
  const out: StringAlias[] = [];
  for (const entry of alias) {
    if (typeof entry !== 'object' || entry === null) return undefined;
    const find = Reflect.get(entry, 'find');
    const replacement = Reflect.get(entry, 'replacement');
    if (!(typeof find === 'string' || find instanceof RegExp)) return undefined;
    if (typeof replacement !== 'string') return undefined;
    out.push({ find, replacement });
  }
  return out;
}

async function viteAliasTarget(dir: string, specifier: string): Promise<string | null> {
  writeAstroConfigStub(dir);
  const loaded: unknown = await import(pathToFileURL(path.join(dir, 'astro.config.mjs')).href);
  const alias = readAliases(loaded);
  if (!alias) return null;
  let server: ViteDevServer | undefined;
  try {
    server = await createServer({
      root: dir,
      configFile: false,
      logLevel: 'silent',
      server: { middlewareMode: true },
      resolve: { alias },
    });
    const resolved = await server.pluginContainer.resolveId(
      specifier,
      path.join(dir, 'src', 'pages', 'index.astro'),
    );
    return resolved?.id ?? null;
  } finally {
    await server?.close();
  }
}

function tsAliasTarget(dir: string, specifier: string): string | undefined {
  const configPath = path.join(dir, 'tsconfig.json');
  const read = ts.readConfigFile(configPath, ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, dir, undefined, configPath);
  const resolved = ts.resolveModuleName(
    specifier,
    path.join(dir, 'src', 'pages', 'index.astro'),
    parsed.options,
    ts.sys,
  );
  return resolved.resolvedModule?.resolvedFileName;
}

async function expectSrcAlias(dir: string): Promise<void> {
  fs.writeFileSync(path.join(dir, 'src', 'marker.ts'), 'export const marker = true;\n');
  const marker = fs.realpathSync(path.join(dir, 'src', 'marker.ts'));
  const viaVite = await viteAliasTarget(dir, '@/marker.ts');
  const viaTypeScript = tsAliasTarget(dir, '@/marker.ts');
  expect(viaVite && fs.realpathSync(viaVite)).toBe(marker);
  expect(viaTypeScript && fs.realpathSync(viaTypeScript)).toBe(marker);
}

describe('in-app scaffold @ alias', () => {
  let dir: string;

  afterEach(() => {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  test('a scaffolded project resolves @/ to src', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atom-scaffold-alias-'));
    scaffoldProject(dir, 'my-site');
    await expectSrcAlias(dir);

    const astroPackage = await viteAliasTarget(dir, '@astrojs/compiler');
    const srcRoot = fs.realpathSync(path.join(dir, 'src'));
    const withoutMacPrivatePrefix = (file: string) =>
      file.startsWith('/private/') ? file.slice('/private'.length) : file;
    if (astroPackage) {
      const normalized = withoutMacPrivatePrefix(astroPackage);
      const root = withoutMacPrivatePrefix(srcRoot);
      expect(normalized === root || normalized.startsWith(`${root}${path.sep}`)).toBe(false);
    }
  });

  test('the WordPress layer leaves that alias in place', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atom-scaffold-alias-wp-'));
    scaffoldProject(dir, 'wp-site');
    const files = generateWpProjectFiles({
      name: 'wp-site',
      url: 'https://example.com',
      contentTypes: [],
      pages: [],
    });
    expect(files['astro.config.mjs']).toBeUndefined();
    expect(files['tsconfig.json']).toBeUndefined();
    for (const [rel, content] of Object.entries(files)) {
      const filePath = path.join(dir, rel);
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, content);
    }
    await expectSrcAlias(dir);
  });
});
