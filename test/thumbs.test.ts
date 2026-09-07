// @vitest-environment node
// Project thumbnails: what gets photographed, and when it goes stale.
//
// Ported from test/thumbs.js. Electron BrowserWindow is mocked so this runs
// under `vitest run` in Node. Pixel-colour checks still need a real capture
// and stay skipped until ticket #6 (`electron test/thumbs.js`).

import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const Module = require('module') as typeof import('module') & {
  prototype: { require: (...args: any[]) => any };
};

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

  emit(event: string, ...args: any[]) {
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

const electronStub = { BrowserWindow, app: { on() {}, whenReady: async () => {} }, nativeImage: {} };
const realRequire = Module.prototype.require;
Module.prototype.require = function (id: string) {
  return id === 'electron' ? electronStub : realRequire.apply(this, arguments as any);
};
const thumbs = require('../electron/thumbs.js') as {
  capture: (userData: string, projectDir: string, url: string) => Promise<{ ok: boolean; error?: string }>;
  isStale: (userData: string, projectDir: string) => boolean;
  forget: (userData: string, projectDir: string) => void;
  thumbPathFor: (userData: string, projectDir: string) => string;
};
Module.prototype.require = realRequire;

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? ` — ${detail}` : ''}`).toBe(true);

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
    userData = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-thumbs-'));
    projectDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-proj-'));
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
      check('the capture succeeds', result.ok === true, result.error);
      check(
        'capture should put the page back at the top before photographing it',
        executeCalls.some((code) => /scrollTo\(\s*0\s*,\s*0\s*\)/.test(code))
      );
    },
    20000
  );

  test('a file is written', () => {
    check('a file is written', fs.existsSync(file));
  });

  // requires Electron BrowserWindow capture; still covered by `electron test/thumbs.js` until ticket #6
  test.skip('it is the width thumbnails are stored at', () => {});

  // requires Electron BrowserWindow capture; still covered by `electron test/thumbs.js` until ticket #6
  test.skip('the top of the picture is the top of the page', () => {});

  // requires Electron BrowserWindow capture; still covered by `electron test/thumbs.js` until ticket #6
  test.skip('and the frame is one screen of it', () => {});

  test('a fresh capture is not stale', () => {
    check('a fresh capture is not stale', thumbs.isStale(userData, projectDir) === false);
  });

  test(
    'a page added outside the app makes it stale',
    async () => {
      await new Promise((r) => setTimeout(r, 1100));
      fs.writeFileSync(path.join(projectDir, 'src', 'pages', 'about.astro'), '<h1>About</h1>\n');
      check('a page added outside the app makes it stale', thumbs.isStale(userData, projectDir) === true);
    },
    5000
  );

  test(
    'and taking it again clears that',
    async () => {
      await thumbs.capture(userData, projectDir, url);
      check('and taking it again clears that', thumbs.isStale(userData, projectDir) === false);
    },
    20000
  );

  test('installing a package does not', () => {
    const modules = path.join(projectDir, 'node_modules', 'left-pad');
    fs.mkdirSync(modules, { recursive: true });
    fs.writeFileSync(path.join(modules, 'index.js'), 'module.exports = 1;\n');
    check('installing a package does not', thumbs.isStale(userData, projectDir) === false);
  });

  test('an unreachable site fails quietly', async () => {
    const dead = await thumbs.capture(userData, projectDir, 'http://127.0.0.1:45999/');
    check('an unreachable site fails quietly', dead.ok === false && typeof dead.error === 'string');
  });

  test('and keeps the picture it had', () => {
    check('and keeps the picture it had', fs.existsSync(file));
  });

  test('removing a project takes its picture with it', () => {
    thumbs.forget(userData, projectDir);
    check('removing a project takes its picture with it', !fs.existsSync(file));
  });
});
