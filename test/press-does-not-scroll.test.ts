// @vitest-environment node
// A press on the canvas selects. It does not go anywhere.
// Ported from test/press-does-not-scroll.js — requires preload.js via CJS, Node env.

import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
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

async function frame(hash: string) {
  const dom = new JSDOM(
    `<!doctype html><body>
      <!--avb-s:0--><section data-box="hero">
        <a href="#care" class="clickable_link" data-box="link">A card</a>
      </section><!--avb-e:0-->
    </body>`,
    { url: `http://localhost:4321/${hash}`, pretendToBeVisual: true }
  );
  const { window } = dom;
  (window as any).focus = () => {};
  (window.Element.prototype as any).getBoundingClientRect = () => ({ x: 0, y: 0, width: 100, height: 40, left: 0, top: 0, right: 100, bottom: 40 });
  (window.Range.prototype as any).getBoundingClientRect = () => ({ x: 0, y: 0, width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 });

  (global as any).window = window;
  (global as any).document = window.document;
  (global as any).location = window.location;
  Object.defineProperty(global, 'navigator', { value: window.navigator, writable: true, configurable: true });
  (global as any).MutationObserver = window.MutationObserver;
  (global as any).Element = window.Element;
  (global as any).Node = window.Node;
  (global as any).MouseEvent = window.MouseEvent;
  (global as any).requestAnimationFrame = window.requestAnimationFrame.bind(window);

  const sent: any[] = [];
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
  await settle(50);
  return { window: window as any, dom, sent };
}

const press = (window: any, target: Element, init: any = {}) => {
  const e = new window.MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, ...init });
  target.dispatchEvent(e);
  return e;
};

describe('press-does-not-scroll — a press selects, it does not travel', () => {
  test('design mode: a press is refused', async () => {
    const { window } = await frame('#avb-design');
    const link = window.document.querySelector('[data-box="link"]')!;
    const e = press(window, link);
    check('a press on the canvas is refused', e.defaultPrevented, 'the browser focuses the link and scrolls to it');
    const onNothing = press(window, window.document.querySelector('[data-box="hero"]'));
    check('and so is one on anything else', onNothing.defaultPrevented, 'only links were covered');
    const right = press(window, link, { button: 2 });
    check('a right-click is left alone', !right.defaultPrevented, 'the context menu would never open');
    const click = new window.MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    check('and the click still is, so a link goes nowhere', click.defaultPrevented, 'the canvas would navigate');
  });

  test('preview mode: a press goes through', async () => {
    const { window } = await frame('');
    const link = window.document.querySelector('[data-box="link"]')!;
    const e = press(window, link);
    check('the preview lets a press through', !e.defaultPrevented, 'the site cannot be used');
    const click = new window.MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    check('and the click with it', !click.defaultPrevented, 'links would not work in the preview');
  });

  test('selecting a node off-screen scrolls to it', async () => {
    const { window } = await frame('#avb-design');
    const scrolls: any[] = [];
    window.scrollTo = (opts: any) => scrolls.push(opts);
    Object.defineProperty(window, 'innerWidth', { value: 1000, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    Object.defineProperty(window, 'scrollX', { value: 1200, writable: true, configurable: true });
    Object.defineProperty(window, 'scrollY', { value: 0, writable: true, configurable: true });
    (window.Element.prototype as any).getBoundingClientRect = () => ({ x: -900, y: 100, width: 600, height: 300, left: -900, top: 100, right: -300, bottom: 400 });
    const ev = new window.MessageEvent('message', { data: { type: 'avb:track', paths: ['0'], scope: '', focus: '', focusOcc: 0 } });
    Object.defineProperty(ev, 'source', { value: window.parent });
    window.dispatchEvent(ev);
    await settle(30);
    const go = new window.MessageEvent('message', { data: { type: 'avb:scroll-to', path: '0', occ: 0 } });
    Object.defineProperty(go, 'source', { value: window.parent });
    window.dispatchEvent(go);
    await settle(30);
    const last = scrolls[scrolls.length - 1];
    check('asking for a node off to the side scrolls sideways to it', last && typeof last.left === 'number', JSON.stringify(scrolls));
    check('far enough to put it on screen', last && last.left < 1200 && last.left >= 0, JSON.stringify(last));
    check('and it says where vertically too, in the same move', last && typeof last.top === 'number', JSON.stringify(last));
  });

  test('source checks', () => {
    const source = fs.readFileSync(PRELOAD, 'utf8');
    check('the press is refused where the click already was', /addEventListener\(\s*'mousedown'[\s\S]{0,200}preventDefault\(\)/.test(source), 'nothing stops the focus that comes with a press');
    check('and the frame still takes focus itself, so the modifiers keep arriving', /preventDefault\(\);\s*\n\s*window\.focus\(\);/.test(source), 'the frame stops hearing the keyboard');
  });
});
