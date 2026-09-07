// @vitest-environment node
// What moving the pointer costs the canvas.
// Ported from test/hover-cost.js — requires preload.js via CJS, Node env.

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
const settle = (ms = 120) => new Promise((r) => setTimeout(r, ms));

describe('hover-cost — the pointer does not pay for the page', () => {
  let window: Window & typeof globalThis;
  let sent: any[];

  beforeAll(async () => {
    const marked = (p: string, html: string) => `<!--avb-s:${p}-->${html}<!--avb-e:${p}-->`;
    const dom = new JSDOM(
      `<!doctype html><body>
        ${marked('0', '<section class="hero" data-box="hero"><h1 data-box="head">Hi</h1></section>')}
        ${marked('1', '<section class="rest" data-box="rest"><p data-box="copy">Words</p></section>')}
      </body>`,
      { url: 'http://localhost:4321/#avb-design', pretendToBeVisual: true }
    );
    window = dom.window as any;
    const boxes: Record<string, [number, number, number, number]> = {
      hero: [0, 0, 800, 400],
      head: [10, 20, 300, 60],
      rest: [0, 400, 800, 400],
      copy: [10, 420, 300, 40],
    };
    (window.Element.prototype as any).getBoundingClientRect = function () {
      const [x, y, w, h] = boxes[(this as Element).getAttribute('data-box') ?? ''] || [0, 0, 0, 0];
      return { x, y, width: w, height: h, left: x, top: y, right: x + w, bottom: y + h };
    };
    const NO_BOX = { x: 0, y: 0, width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 };
    (window.Range.prototype as any).getBoundingClientRect = () => NO_BOX;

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
  });

  const post = () => {
    const fn = (data: any) => {
      const ev = new (window.MessageEvent as any)('message', { data });
      Object.defineProperty(ev, 'source', { value: (window as any).parent });
      window.dispatchEvent(ev);
    };
    return fn;
  };

  const count = (type: string) => sent.filter((m) => m.type === type).length;
  const pageAnswers = () => count('avb:rendered-nodes') + count('avb:node-classes');

  test('the first track is answered in full', async () => {
    const postMsg = post();
    postMsg({ type: 'avb:track', paths: ['0'], scope: '', focus: '', focusOcc: 0 });
    await settle(120);
    check('the canvas says where the tracked node is', count('avb:rects') >= 1, `${count('avb:rects')} rect answers`);
    check('and what the page holds', pageAnswers() > 0, 'the page was never described');
  });

  test('hovering does not re-walk the page', async () => {
    const postMsg = post();
    const afterFirst = pageAnswers();
    const rectsAfterFirst = count('avb:rects');
    postMsg({ type: 'avb:track', paths: ['1'], scope: '', focus: '', focusOcc: 0 });
    await settle(120);
    postMsg({ type: 'avb:track', paths: ['0.0'], scope: '', focus: '', focusOcc: 0 });
    await settle(120);
    postMsg({ type: 'avb:track', paths: ['1.0'], scope: '', focus: '', focusOcc: 0 });
    await settle(120);
    check('every node hovered gets its boxes measured', count('avb:rects') >= rectsAfterFirst + 3, `${count('avb:rects') - rectsAfterFirst} rect answers for 3 hovers`);
    check('and none of them re-walks the page', pageAnswers() === afterFirst, `${pageAnswers() - afterFirst} extra page answers for three hovers`);
  });

  test('a change to the page asks again', async () => {
    const beforeEdit = pageAnswers();
    window.document.querySelector('[data-box="rest"]')!.classList.add('is-new');
    await settle(400);
    check('a change to the page asks again', pageAnswers() > beforeEdit, 'an edit leaves the navigator describing the page as it was');
  });

  test('stepping into a component asks again', async () => {
    const postMsg = post();
    const beforeScope = pageAnswers();
    postMsg({ type: 'avb:track', paths: ['0.0'], scope: 'src/components/Card.astro|', focus: 'src/components/Card.astro|0', focusOcc: 0 });
    await settle(120);
    check('stepping into a component asks again', pageAnswers() > beforeScope, 'the page-wide answers are stale inside a component');
  });

  test('a scroll re-measures boxes but not the page', async () => {
    const postMsg = post();
    const beforeScroll = pageAnswers();
    const rectsBeforeScroll = count('avb:rects');
    window.dispatchEvent(new (window.Event as any)('scroll'));
    await settle(60);
    check('scrolling re-measures the boxes', count('avb:rects') > rectsBeforeScroll, 'the outline would stay behind');
    check('and nothing else', pageAnswers() === beforeScroll, `${pageAnswers() - beforeScroll} page answers for a scroll`);

    const asksOf = async (what: () => Promise<void>) => {
      const real = window.document.querySelectorAll.bind(window.document);
      let asked = 0;
      (window.document as any).querySelectorAll = (...args: any[]) => { asked++; return real(...args as [string]); };
      try { await what(); } finally { (window.document as any).querySelectorAll = real; }
      return asked;
    };

    const forScroll = await asksOf(async () => {
      window.dispatchEvent(new (window.Event as any)('scroll'));
      await settle(60);
    });
    const forTrack = await asksOf(async () => {
      postMsg({ type: 'avb:track', paths: ['0'], scope: '', focus: '', focusOcc: 0 });
      await settle(250); // long enough for the 200ms watchMotion interval to fire once
    });
    const forEdit = await asksOf(async () => {
      window.document.querySelector('[data-box="hero"]')!.classList.add('is-touched');
      await settle(200);
    });
    check('a scroll costs what re-measuring costs, and nothing more', forScroll <= forTrack, `${forScroll} document queries for a scroll against ${forTrack} for a re-measure`);
    check('while a change to the page really does walk it', forEdit > forTrack, `${forEdit} for an edit against ${forTrack} for a re-measure`);
  });
});
