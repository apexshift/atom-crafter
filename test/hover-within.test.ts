// @vitest-environment node
// A node answers for the space it is in, not the space above it.
// Ported from test/hover-within.js — requires preload.js via CJS, Node env.

import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const Module = require('module') as typeof import('module') & { prototype: { require: (...args: any[]) => any } };
const { JSDOM } = require('jsdom') as typeof import('jsdom');
const PRELOAD = path.join(__dirname, '..', 'electron', 'preload.js');

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};
const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));

describe('hover-within — what lights up contains the pointer', () => {
  let window: Window & typeof globalThis;
  let sent: any[];

  beforeAll(async () => {
    const dom = new JSDOM(
      `<!doctype html><body>
        <!--avb-s:0-->
        <section data-avb-p="0" data-box="section">
          <!--avb-s:0.0-->
          <p data-avb-p="0.0" data-box="eyebrow">Beginnings</p>
          <!--avb-e:0.0-->
          <!--avb-s:0.1-->
          <div data-avb-p="0.1" data-box="wrap">
            <h2 data-box="text"><span class="word" data-box="word">Every</span></h2>
          </div>
          <!--avb-e:0.1-->
        </section>
        <!--avb-e:0-->
      </body>`,
      { url: 'http://localhost:4321/#avb-design', pretendToBeVisual: true }
    );
    window = dom.window as any;
    const boxes: Record<string, [number, number, number, number]> = {
      section: [0, 0, 1000, 800],
      eyebrow: [0, 20, 400, 40],
      wrap: [0, 300, 900, 400],
      text: [0, 346, 900, 300],
      word: [0, 287, 300, 200],
    };
    (window.Element.prototype as any).getBoundingClientRect = function () {
      const [x, y, w, h] = boxes[(this as Element).getAttribute('data-box') ?? ''] || [0, 0, 0, 0];
      return { x, y, width: w, height: h, left: x, top: y, right: x + w, bottom: y + h };
    };
    const NO_BOX = { x: 0, y: 0, width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 };
    (window.Range.prototype as any).getBoundingClientRect = () => NO_BOX;
    (window as any).focus = () => {};
    (window.document as any).elementFromPoint = (x: number, y: number) => {
      let found: Element | null = null;
      for (const el of window.document.querySelectorAll('[data-box]')) {
        const b = (el as Element).getBoundingClientRect();
        if (x < b.left || x > b.right || y < b.top || y > b.bottom) continue;
        if (!found || found.contains(el)) found = el as Element;
      }
      return found;
    };

    (global as any).window = window;
    (global as any).document = window.document;
    (global as any).location = window.location;
    Object.defineProperty(global, 'navigator', { value: window.navigator, writable: true, configurable: true });
    (global as any).MutationObserver = window.MutationObserver;
    (global as any).Element = window.Element;
    (global as any).Node = window.Node;
    (global as any).MouseEvent = window.MouseEvent;
    (global as any).requestAnimationFrame = window.requestAnimationFrame.bind(window);

    sent = [];
    (window as any).parent = { postMessage: (m: any) => sent.push(m) };

    const electron = {
      contextBridge: { exposeInMainWorld: () => {} },
      ipcRenderer: { on: () => {}, send: () => {}, invoke: async () => {} },
      webUtils: {},
    };
    const realRequire = Module.prototype.require;
    Module.prototype.require = function (id: string) {
      return id === 'electron' ? electron : realRequire.apply(this, arguments as any);
    };
    (process as any).isMainFrame = false;
    delete require.cache[require.resolve(PRELOAD)];
    require(PRELOAD);
    Module.prototype.require = realRequire;
    await settle(60);

    const post = (data: any) => {
      const ev = new (window.MessageEvent as any)('message', { data });
      Object.defineProperty(ev, 'source', { value: (window as any).parent });
      window.dispatchEvent(ev);
    };
    post({ type: 'avb:design', on: true });
    post({ type: 'avb:track', paths: ['0'], scope: '', focus: '', focusOcc: 0 });
    await settle(40);
  });

  const pointAt = (box: string, y: number) => {
    const el = window.document.querySelector(`[data-box="${box}"]`)!;
    sent.length = 0;
    el.dispatchEvent(new (window.MouseEvent as any)('mousemove', { bubbles: true, clientX: 100, clientY: y }));
    return sent.filter((m) => m.type === 'avb:hover-node').pop();
  };

  test('the gap above a component is not the component', () => {
    check('the gap above a component is not the component', pointAt('word', 290)?.path === '0', JSON.stringify(pointAt('word', 290)));
  });

  test('pointing at the component is the component', () => {
    check('pointing at the component is the component', pointAt('word', 400)?.path === '0.1', JSON.stringify(pointAt('word', 400)));
  });

  test("and its neighbour keeps its own space", () => {
    check('and its neighbour keeps its own', pointAt('eyebrow', 30)?.path === '0.0', JSON.stringify(pointAt('eyebrow', 30)));
  });

  test('a click in the gap selects what a hover showed', () => {
    const el = window.document.querySelector('[data-box="word"]')!;
    sent.length = 0;
    el.dispatchEvent(new (window.MouseEvent as any)('click', { bubbles: true, cancelable: true, clientX: 100, clientY: 290 }));
    const msg = sent.filter((m: any) => m.type === 'avb:click-node').pop();
    check('and a click in that gap selects what a hover showed', msg?.path === '0', JSON.stringify(msg));
  });

  test('a click with nowhere to be still resolves', () => {
    const el = window.document.querySelector('[data-box="word"]')!;
    sent.length = 0;
    el.dispatchEvent(new (window.MouseEvent as any)('click', { bubbles: true, cancelable: true }));
    const msg = sent.filter((m: any) => m.type === 'avb:click-node').pop();
    check('a click with nowhere to be still resolves', msg?.path === '0.1', JSON.stringify(msg));
  });
});
