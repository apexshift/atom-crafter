// Load electron/preload.ts against a Window from Vitest's jsdom environment.
// Used by canvas tests that used to construct a private JSDOM.

import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const Module = require('module') as typeof import('module') & {
  prototype: { require: (...args: any[]) => any };
};
// preload.ts is its own program (tsconfig.preload.json); this loads it as
// source, the same way test/loadElectronTs.cjs loads the main-process
// program — `require()` can't parse TypeScript on its own.
const tsLoader = require('./loadElectronTs.cjs') as { install(): void; restore(): void };
export const PRELOAD = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'electron', 'preload.ts');

const NO_BOX = { x: 0, y: 0, width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 };

export function designHash() {
  if (!String(location.hash).includes('avb-design')) location.hash = 'avb-design';
}

export function stubRects(
  win: Window,
  boxes: Record<string, [number, number, number, number]>,
  attr = 'data-box'
) {
  (win.Element.prototype as any).getBoundingClientRect = function () {
    const key = (this as Element).getAttribute(attr) ?? (this as Element).getAttribute('class')?.split(' ')[0] ?? '';
    const b = boxes[key];
    if (!b) return { ...NO_BOX };
    const [x, y, w, h] = b;
    return { x, y, width: w, height: h, left: x, top: y, right: x + w, bottom: y + h };
  };
  (win.Range.prototype as any).getBoundingClientRect = () => ({ ...NO_BOX });
}

function installRaf(win: Window) {
  if (typeof (win as any).requestAnimationFrame !== 'function') {
    (win as any).requestAnimationFrame = (cb: FrameRequestCallback) =>
      win.setTimeout(() => cb(Date.now()), 16) as unknown as number;
    (win as any).cancelAnimationFrame = (id: number) => win.clearTimeout(id);
  }
}

export function loadPreload(win: Window = window) {
  const sent: any[] = [];
  (win as any).parent = { postMessage: (m: any) => sent.push(m) };
  (win as any).focus = () => {};
  installRaf(win);

  const electron = {
    contextBridge: { exposeInMainWorld: () => {} },
    ipcRenderer: { on: () => {}, send: () => {}, invoke: async () => {} },
    webUtils: {},
  };
  const realRequire = Module.prototype.require;
  Module.prototype.require = function (id: string) {
    return id === 'electron' ? electron : realRequire.apply(this, arguments as any);
  };

  const g = globalThis as any;
  // Vitest 5 jsdom installs a populateGlobal setter that write-throughs onto
  // Window.document (getter-only / LegacyUnforgeable). Assigning throws —
  // skip no-op rebinds; retarget via defineProperty and restore the descriptor.
  const prevWindow = g.window;
  const prevDocumentDesc = Object.getOwnPropertyDescriptor(g, 'document');
  const retargetDocument = win.document !== g.document;

  g.window = win;
  if (retargetDocument) {
    Object.defineProperty(g, 'document', {
      configurable: true,
      enumerable: true,
      value: win.document,
    });
  }
  Object.defineProperty(g, 'location', { value: win.location, configurable: true, writable: true });
  Object.defineProperty(g, 'navigator', { value: win.navigator, configurable: true, writable: true });
  g.MutationObserver = win.MutationObserver;
  g.Element = win.Element;
  g.Node = win.Node;
  g.MouseEvent = win.MouseEvent;
  g.requestAnimationFrame = (win.requestAnimationFrame || ((cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 16))).bind(win);
  g.cancelAnimationFrame = (win.cancelAnimationFrame || ((id: number) => clearTimeout(id))).bind(win);
  (process as any).isMainFrame = false;

  delete require.cache[require.resolve(PRELOAD)];
  tsLoader.install();
  try {
    require(PRELOAD);
  } finally {
    tsLoader.restore();
  }
  Module.prototype.require = realRequire;

  const post = (data: any) => {
    const ev = new win.MessageEvent('message', { data });
    Object.defineProperty(ev, 'source', { value: (win as any).parent });
    win.dispatchEvent(ev);
  };

  return {
    sent,
    post,
    window: win,
    restore() {
      g.window = prevWindow;
      if (retargetDocument && prevDocumentDesc) {
        Object.defineProperty(g, 'document', prevDocumentDesc);
      }
    },
  };
}

/** A second document in the same jsdom environment — not `new JSDOM()`. */
export function iframeWindow(html: string, url = 'http://localhost:4321/') {
  const iframe = document.createElement('iframe');
  document.body.appendChild(iframe);
  const win = iframe.contentWindow!;
  (win as any).focus = () => {};
  installRaf(win);
  win.document.open();
  win.document.write(`<!doctype html>${html}`);
  win.document.close();
  const hash = (() => {
    try { return new URL(url).hash; } catch { return ''; }
  })();
  if (hash) {
    try { win.location.hash = hash.replace(/^#/, ''); } catch { /* jsdom may freeze about:blank */ }
  }
  return win;
}
