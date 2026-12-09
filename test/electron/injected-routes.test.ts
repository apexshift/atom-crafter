// @vitest-environment node
// Pages that aren't files here.
// Ported from test/injected-routes.js

import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';

type InjectedRoute = { route: string; from: string; params: string[] };
type InjectedRoutesModule = {
  readInjectedRoutes: (dir: string) => InjectedRoute[];
  packageOf: (entrypoint: string) => string | null;
};
const require = createRequire(import.meta.url);
function requireInjectedRoutes(): InjectedRoutesModule {
  const _m = require('../../electron-main/project/injectedRoutes.ts');
  if (typeof _m !== 'object') throw new Error('expected object');
  if (_m === null) throw new Error('expected non-null');
  return _m as InjectedRoutesModule;
}
const { readInjectedRoutes, packageOf } = requireInjectedRoutes();
const ASTRO_ROUTES = [
  { pattern: '/', origin: 'external', entrypoint: 'node_modules/@fivedogs/presencia-core/src/paginas/index.astro', params: [] },
  { pattern: '/contacto', origin: 'external', entrypoint: 'node_modules/@fivedogs/presencia-core/src/paginas/contacto.astro', params: [] },
  { pattern: '/blog/[...id]', origin: 'external', entrypoint: 'node_modules/@fivedogs/presencia-core/src/paginas/blog/[...id].astro', params: ['id'] },
  { pattern: '/404', origin: 'internal', entrypoint: 'astro/404', params: [] },
  { pattern: '/__atom/paths', origin: 'external', entrypoint: '/tmp/.atom/paths.js', params: [] },
];

describe('injected-routes — pages that aren\'t files here', () => {
  let dir: string;
  let cacheDir: string;
  let empty: string;
  const read = readInjectedRoutes;

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-routes-'));
    cacheDir = path.join(dir, 'node_modules', '.atom');
    fs.mkdirSync(cacheDir, { recursive: true });
    empty = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-routes-none-'));
  });

  afterAll(() => {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
    if (empty) fs.rmSync(empty, { recursive: true, force: true });
  });

  test('the injected pages are found', () => {
    fs.writeFileSync(path.join(cacheDir, 'routes.json'), JSON.stringify(ASTRO_ROUTES));
    const routes = read(dir);
    expect(routes.length === 3, ['the injected pages are found', `${routes.length} routes`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(routes.map((r) => r.route).join(',') === '/,/contacto,/blog/[...id]', ['and are the ones the library ships', routes.map((r) => r.route).join(',')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!routes.some((r) => r.route === '/404'), ["Astro's own internals are left out", JSON.stringify(routes.map((r) => r.route))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!routes.some((r) => r.route.startsWith('/__atom')), "and so are AtomCrafter's own endpoints").toBe(true);
    expect(routes.every((r) => r.from === '@fivedogs/presencia-core'), ['each says which package it came from', JSON.stringify(routes.map((r) => r.from))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(routes[2].params.join(',') === 'id', ['a dynamic one keeps its params', JSON.stringify(routes[2].params)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test("a project's own pages are files the editor already knows about, and must not be listed twice", () => {
    fs.writeFileSync(
      path.join(cacheDir, 'routes.json'),
      JSON.stringify([
        { pattern: '/', origin: 'project', entrypoint: 'src/pages/index.astro', params: [] },
        { pattern: '/from-a-package', origin: 'external', entrypoint: 'node_modules/thing/src/p.astro', params: [] },
      ])
    );
    const routes = read(dir);
    expect(routes.length === 1 && routes[0].route === '/from-a-package', ['a page of your own is not listed as injected', JSON.stringify(routes)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(routes[0].from === 'thing', ['and the package name survives a scoped-less path', routes[0].from].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a project with no list, or an unreadable one, reads as none', () => {
    expect(read(empty).length === 0, 'a project with no list reads as none').toBe(true);
    fs.writeFileSync(path.join(cacheDir, 'routes.json'), 'not json');
    expect(read(dir).length === 0, 'and so does an unreadable one').toBe(true);
  });

  test('the package name is what the panel groups these under', () => {
    expect(packageOf('node_modules/@fivedogs/presencia-core/src/paginas/x.astro') === '@fivedogs/presencia-core', 'a scoped package is named in full').toBe(true);
    expect(packageOf('node_modules/presencia/src/x.astro') === 'presencia', 'an unscoped one too').toBe(true);
    expect(packageOf('/tmp/.atom/paths.js') === null, 'and a path outside a package names none').toBe(true);
  });
});
