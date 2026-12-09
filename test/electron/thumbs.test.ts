// @vitest-environment node
// Project thumbnails: what gets photographed, and when it goes stale.
//
// Electron BrowserWindow is mocked so this runs under `vitest run` in Node.
// Pixel-colour checks still need a real capture and stay skipped.

import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
type NodeModule = typeof import('module') & { prototype: { require: (id: string) => unknown } };
function requireModule(): NodeModule {
  const _m = require('module');
  if (typeof _m !== 'object' && typeof _m !== 'function') throw new Error('expected object');
  if (_m === null) throw new Error('expected non-null');
  return _m as NodeModule;
}
const Module = requireModule();

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

const executeCalls: string[] = [];

class MockWebContents {
  #listeners = new Map<string, Function[]>();

  once(event: string, fn: Function) {
    const list = this.#listeners.get(event) || [];
    list.push(fn);
    this.#listeners.set(event, list);
  }

  emit(event: string, ...args: unknown[]) {
    const list = this.#listeners.get(event) || [];
    this.#listeners.set(event, []);
    for (const fn of list) fn(...args);
  }

  async executeJavaScript(code: string) {
    executeCalls.push(code);
    return '';
  }

  async capturePage() {
    return {
      isEmpty: () => false,
      resize: () => ({ toPNG: () => PNG }),
    };
  }
}

class BrowserWindow {
  webContents = new MockWebContents();
  #destroyed = false;

  async loadURL(url: string) {
    if (/127\.0\.0\.1:45999/.test(url)) {
      this.webContents.emit('did-fail-load', {}, -102, 'ERR_CONNECTION_REFUSED');
      throw new Error('ERR_CONNECTION_REFUSED');
    }
    this.webContents.emit('did-finish-load');
  }

  isDestroyed() {
    return this.#destroyed;
  }

  destroy() {
    this.#destroyed = true;
  }
}

const { install: installTsLoader, restore: restoreTsLoader }: {
  install: () => void;
  restore: () => void;
} = require('../loadElectronTs.cjs');
installTsLoader();
const electronStub = { BrowserWindow, app: { on() {}, whenReady: async () => {} }, nativeImage: {} };
const realRequire = Module.prototype.require;
Module.prototype.require = function (this: unknown, id: string) {
  return id === 'electron' ? electronStub : realRequire.call(this, id);
};
type ThumbsModule = {
  capture: (userData: string, projectDir: string, url: string) => Promise<{ ok: boolean; error?: string }>;
  isStale: (userData: string, projectDir: string) => boolean;
  forget: (userData: string, projectDir: string) => void;
  thumbPathFor: (userData: string, projectDir: string) => string;
};
function requireThumbs(): ThumbsModule {
  const _m = require('../../electron-main/preview/thumbs.ts');
  if (typeof _m !== 'object' && typeof _m !== 'function') throw new Error('expected object');
  if (_m === null) throw new Error('expected non-null');
  return _m as ThumbsModule;
}
const thumbs = requireThumbs();
Module.prototype.require = realRequire;
restoreTsLoader();
const HERO = { r: 220, g: 40, b: 60 };
const BELOW = { r: 20, g: 120, b: 220 };

const PAGE = `<!doctype html>
<html><head><meta charset="utf-8"><title>Fixture</title><style>
  body { margin: 0; font: 16px system-ui; }
  .hero { height: 900px; background: rgb(${HERO.r},${HERO.g},${HERO.b}); }
  .rest { height: 4000px; background: rgb(${BELOW.r},${BELOW.g},${BELOW.b}); }
</style></head>
<body>
  <div class="hero" id="top">Hero</div>
  <div class="rest">Everything else</div>
  <script>
    window.scrollTo(0, 2000);
    setTimeout(() => window.scrollTo(0, 2400), 200);
  </script>
</body></html>`;

describe('thumbs — what gets photographed, and when it goes stale', () => {
  let userData: string;
  let projectDir: string;
  let server: http.Server;
  let url: string;
  let file: string;

  beforeAll(async () => {
    userData = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-thumbs-'));
    projectDir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-proj-'));
    fs.mkdirSync(path.join(projectDir, 'src', 'pages'), { recursive: true });
    fs.writeFileSync(path.join(projectDir, 'src', 'pages', 'index.astro'), '<h1>Hi</h1>\n');
    fs.writeFileSync(path.join(projectDir, 'astro.config.mjs'), 'export default {}\n');

    server = http.createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(PAGE);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    url = `http://127.0.0.1:${port}/`;
    file = thumbs.thumbPathFor(userData, projectDir);
  });

  afterAll(() => {
    server.close();
    fs.rmSync(userData, { recursive: true, force: true });
    fs.rmSync(projectDir, { recursive: true, force: true });
  });

  test(
    'the capture succeeds',
    async () => {
      executeCalls.length = 0;
      const result = await thumbs.capture(userData, projectDir, url);
      expect(result.ok === true, ['the capture succeeds', result.error].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(executeCalls.some((code) => /scrollTo\(\s*0\s*,\s*0\s*\)/.test(code)), 'capture should put the page back at the top before photographing it').toBe(true);
    },
    20000
  );

  test('a file is written', () => {
    expect(fs.existsSync(file), 'a file is written').toBe(true);
  });

  // requires a real Electron BrowserWindow capture
  test.skip('it is the width thumbnails are stored at', () => {});

  // requires a real Electron BrowserWindow capture
  test.skip('the top of the picture is the top of the page', () => {});

  // requires a real Electron BrowserWindow capture
  test.skip('and the frame is one screen of it', () => {});

  test('a fresh capture is not stale', () => {
    expect(thumbs.isStale(userData, projectDir) === false, 'a fresh capture is not stale').toBe(true);
  }, 20000);

  test(
    'a page added outside the app makes it stale',
    async () => {
      await new Promise((r) => setTimeout(r, 1100));
      fs.writeFileSync(path.join(projectDir, 'src', 'pages', 'about.astro'), '<h1>About</h1>\n');
      expect(thumbs.isStale(userData, projectDir) === true, 'a page added outside the app makes it stale').toBe(true);
    },
    5000
  );

  test(
    'and taking it again clears that',
    async () => {
      await thumbs.capture(userData, projectDir, url);
      expect(thumbs.isStale(userData, projectDir) === false, 'and taking it again clears that').toBe(true);
    },
    20000
  );

  test('installing a package does not', () => {
    const modules = path.join(projectDir, 'node_modules', 'left-pad');
    fs.mkdirSync(modules, { recursive: true });
    fs.writeFileSync(path.join(modules, 'index.js'), 'module.exports = 1;\n');
    expect(thumbs.isStale(userData, projectDir) === false, 'installing a package does not').toBe(true);
  });

  test('an unreachable site fails quietly', async () => {
    const dead = await thumbs.capture(userData, projectDir, 'http://127.0.0.1:45999/');
    expect(dead.ok === false && typeof dead.error === 'string', 'an unreachable site fails quietly').toBe(true);
  });

  test('and keeps the picture it had', () => {
    expect(fs.existsSync(file), 'and keeps the picture it had').toBe(true);
  });

  test('removing a project takes its picture with it', () => {
    thumbs.forget(userData, projectDir);
    expect(!fs.existsSync(file), 'removing a project takes its picture with it').toBe(true);
  });
});
