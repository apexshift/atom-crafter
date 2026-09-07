// @vitest-environment node
// Pages that aren't files here.
// Ported from test/injected-routes.js

import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { readInjectedRoutes, packageOf } = require('../electron/injectedRoutes.js') as {
  readInjectedRoutes: (dir: string) => any[];
  packageOf: (entrypoint: string) => string | null;
};

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? ` — ${detail}` : ''}`).toBe(true);

const ASTRO_ROUTES = [
  { pattern: '/', origin: 'external', entrypoint: 'node_modules/@fivedogs/presencia-core/src/paginas/index.astro', params: [] },
  { pattern: '/contacto', origin: 'external', entrypoint: 'node_modules/@fivedogs/presencia-core/src/paginas/contacto.astro', params: [] },
  { pattern: '/blog/[...id]', origin: 'external', entrypoint: 'node_modules/@fivedogs/presencia-core/src/paginas/blog/[...id].astro', params: ['id'] },
  { pattern: '/404', origin: 'internal', entrypoint: 'astro/404', params: [] },
  { pattern: '/__avb/paths', origin: 'external', entrypoint: '/tmp/.avb/paths.js', params: [] },
];

describe('injected-routes — pages that aren\'t files here', () => {
  let dir: string;
  let avbDir: string;
  let empty: string;
  const read = readInjectedRoutes;

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-routes-'));
    avbDir = path.join(dir, 'node_modules', '.avb');
    fs.mkdirSync(avbDir, { recursive: true });
    empty = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-routes-none-'));
  });

  afterAll(() => {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
    if (empty) fs.rmSync(empty, { recursive: true, force: true });
  });

  test('the injected pages are found', () => {
    fs.writeFileSync(path.join(avbDir, 'routes.json'), JSON.stringify(ASTRO_ROUTES));
    const routes = read(dir);
    check('the injected pages are found', routes.length === 3, `${routes.length} routes`);
    check('and are the ones the library ships', routes.map((r: any) => r.route).join(',') === '/,/contacto,/blog/[...id]', routes.map((r: any) => r.route).join(','));
    check("Astro's own internals are left out", !routes.some((r: any) => r.route === '/404'), JSON.stringify(routes.map((r: any) => r.route)));
    check("and so are Stacki's own endpoints", !routes.some((r: any) => r.route.startsWith('/__avb')));
    check(
      'each says which package it came from',
      routes.every((r: any) => r.from === '@fivedogs/presencia-core'),
      JSON.stringify(routes.map((r: any) => r.from))
    );
    check('a dynamic one keeps its params', routes[2].params.join(',') === 'id', JSON.stringify(routes[2].params));
  });

  test("a project's own pages are files the editor already knows about, and must not be listed twice", () => {
    fs.writeFileSync(
      path.join(avbDir, 'routes.json'),
      JSON.stringify([
        { pattern: '/', origin: 'project', entrypoint: 'src/pages/index.astro', params: [] },
        { pattern: '/from-a-package', origin: 'external', entrypoint: 'node_modules/thing/src/p.astro', params: [] },
      ])
    );
    const routes = read(dir);
    check('a page of your own is not listed as injected', routes.length === 1 && routes[0].route === '/from-a-package', JSON.stringify(routes));
    check('and the package name survives a scoped-less path', routes[0].from === 'thing', routes[0].from);
  });

  test('a project with no list, or an unreadable one, reads as none', () => {
    check('a project with no list reads as none', read(empty).length === 0);
    fs.writeFileSync(path.join(avbDir, 'routes.json'), 'not json');
    check('and so does an unreadable one', read(dir).length === 0);
  });

  test('the package name is what the panel groups these under', () => {
    check('a scoped package is named in full', packageOf('node_modules/@fivedogs/presencia-core/src/paginas/x.astro') === '@fivedogs/presencia-core');
    check('an unscoped one too', packageOf('node_modules/presencia/src/x.astro') === 'presencia');
    check('and a path outside a package names none', packageOf('/tmp/.avb/paths.js') === null);
  });
});
