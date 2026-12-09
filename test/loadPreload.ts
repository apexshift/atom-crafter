// Load electron/preload.ts against a Window from Vitest's jsdom environment.
// Used by canvas tests that used to construct a private JSDOM.

import fs from 'fs';
import { createRequire } from 'module';
import Module from 'module';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
// preload.ts is its own program (tsconfig.preload.json); this loads it as
// source, the same way test/loadElectronTs.cjs loads the main-process
// program — `require()` can't parse TypeScript on its own.
const tsLoader: { install(): void; restore(): void } = require('./loadElectronTs.cjs');
export const PRELOAD = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'electron', 'preload.ts');
// The canvas engine is many modules (electron/canvas/*), each holding its own
// state — every one has to be evicted for a load to start fresh.
export const CANVAS_DIR = path.join(path.dirname(PRELOAD), '..', 'frame');

/** Every canvas engine module's source, concatenated — for "the engine says / never says X" checks. */
export function canvasEngineSource(): string {
  return fs
    .readdirSync(CANVAS_DIR)
    .filter((f) => f.endsWith('.ts'))
    .sort()
    .map((f) => fs.readFileSync(path.join(CANVAS_DIR, f), 'utf8'))
    .join('\n');
}

const NO_BOX = { x: 0, y: 0, width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 };

function toDomRect(b: { x: number; y: number; width: number; height: number }): DOMRect {
  const rect: DOMRect = {
    x: b.x,
    y: b.y,
    width: b.width,
    height: b.height,
    left: b.x,
    top: b.y,
    right: b.x + b.width,
    bottom: b.y + b.height,
    toJSON() {
      return { ...rect };
    },
  };
  return rect;
}

export function designHash() {
  if (!String(location.hash).includes('atom-design')) location.hash = 'atom-design';
}

export function stubRects(
  win: Window,
  boxes: Record<string, [number, number, number, number]>,
  attr = 'data-box'
) {
  win.Element.prototype.getBoundingClientRect = function (this: Element): DOMRect {
    const key = this.getAttribute(attr) ?? this.getAttribute('class')?.split(' ')[0] ?? '';
    const b = boxes[key];
    if (!b) return toDomRect(NO_BOX);
    const [x, y, w, h] = b;
    return toDomRect({ x, y, width: w, height: h });
  };
  win.Range.prototype.getBoundingClientRect = () => toDomRect(NO_BOX);
}

function installRaf(win: Window) {
  if (typeof win.requestAnimationFrame !== 'function') {
    win.requestAnimationFrame = (cb: FrameRequestCallback) => win.setTimeout(() => cb(Date.now()), 16);
    win.cancelAnimationFrame = (id: number) => win.clearTimeout(id);
  }
}

interface ElectronStub {
  contextBridge: { exposeInMainWorld: () => void };
  ipcRenderer: { on: () => void; send: () => void; invoke: () => Promise<void> };
  webUtils: Record<string, never>;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A message posted from a loaded electron/preload.ts up to `window.parent`. */
export interface CanvasMessage {
  type: string;
  path?: string | null;
  paths?: string[];
  occurrence?: number;
  outside?: boolean;
  rects?: Record<string, Rect[] | null>;
  classes?: Record<string, string[][] | string[]>;
  spacing?: unknown;
  hidden?: string[];
  inert?: string[];
  before?: string[];
  after?: string[];
  /** The scope question the node-states walk answered. Empty before the app asks. */
  question?: string;
  shiftKey?: boolean;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  key?: string;
  code?: string;
  height?: number;
  id?: number;
  ready?: unknown;
  found?: boolean;
  computed?: unknown;
  computedProps?: unknown;
  identity?: unknown;
  matched?: unknown;
  /** atom:text-edit-commit: the edited element's markup. */
  innerHTML?: string;
}

/** A message a test posts down into a loaded electron/preload.ts, mirroring its own inbound message shape. */
export interface CanvasCommand {
  type: string;
  on?: boolean;
  path?: string;
  paths?: string[];
  scope?: string;
  focus?: string;
  focusOcc?: number;
  occ?: number;
  /** atom:check-editable-result: the app's answer, and why not when it's no. */
  editable?: boolean;
  reason?: string;
}

export function loadPreload(win: Window = window) {
  const sent: CanvasMessage[] = [];
  Object.defineProperty(win, 'parent', {
    value: { postMessage: (m: CanvasMessage) => sent.push(m) },
    configurable: true,
    writable: true,
    enumerable: true,
  });
  win.focus = () => {};
  installRaf(win);

  const electron: ElectronStub = {
    contextBridge: { exposeInMainWorld: () => {} },
    ipcRenderer: { on: () => {}, send: () => {}, invoke: async () => {} },
    webUtils: {},
  };
  const realRequire = Module.prototype.require;
  Module.prototype.require = function (this: Module, id: string) {
    return id === 'electron' ? electron : realRequire.call(this, id);
  };

  // Vitest 5 jsdom installs a populateGlobal setter that write-throughs onto
  // Window.document (getter-only / LegacyUnforgeable). Assigning throws —
  // skip no-op rebinds; retarget via defineProperty and restore the descriptor.
  const prevWindow = window;
  const prevDocumentDesc = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const retargetDocument = win.document !== document;

  Object.defineProperty(globalThis, 'window', { value: win, configurable: true, writable: true, enumerable: true });
  if (retargetDocument) {
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      enumerable: true,
      value: win.document,
    });
  }
  Object.defineProperty(globalThis, 'location', { value: win.location, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'navigator', { value: win.navigator, configurable: true, writable: true });
  MutationObserver = win.MutationObserver;
  Element = win.Element;
  Node = win.Node;
  MouseEvent = win.MouseEvent;
  Object.defineProperty(globalThis, 'requestAnimationFrame', {
    value: (win.requestAnimationFrame || ((cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 16))).bind(win),
    configurable: true,
    writable: true,
    enumerable: true,
  });
  Object.defineProperty(globalThis, 'cancelAnimationFrame', {
    value: (win.cancelAnimationFrame || ((id: number) => clearTimeout(id))).bind(win),
    configurable: true,
    writable: true,
    enumerable: true,
  });
  Object.defineProperty(process, 'isMainFrame', { value: false, configurable: true });

  delete require.cache[require.resolve(PRELOAD)];
  for (const id of Object.keys(require.cache)) {
    if (id.startsWith(CANVAS_DIR + path.sep)) delete require.cache[id];
  }
  tsLoader.install();
  try {
    require(PRELOAD);
  } finally {
    tsLoader.restore();
  }
  Module.prototype.require = realRequire;

  const post = (data: CanvasCommand) => {
    const ev = new win.MessageEvent('message', { data });
    Object.defineProperty(ev, 'source', { value: win.parent });
    win.dispatchEvent(ev);
  };

  return {
    sent,
    post,
    window: win,
    restore() {
      Object.defineProperty(globalThis, 'window', { value: prevWindow, configurable: true, writable: true, enumerable: true });
      if (retargetDocument && prevDocumentDesc) {
        Object.defineProperty(globalThis, 'document', prevDocumentDesc);
      }
    },
  };
}

/** A second document in the same jsdom environment — not `new JSDOM()`. */
export function iframeWindow(html: string, url = 'http://localhost:4321/') {
  const iframe = document.createElement('iframe');
  document.body.appendChild(iframe);
  const win = iframe.contentWindow;
  if (!win) throw new Error('iframe has no contentWindow');
  win.focus = () => {};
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
