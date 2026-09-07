// @vitest-environment node
// A click that reported the comment above the thing clicked.
// Ported from test/comment-region.js — requires preload.js via CJS, Node env.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const Module = require('module') as typeof import('module') & { prototype: { require: (...args: any[]) => any } };
const { JSDOM } = require('jsdom') as typeof import('jsdom');

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};
const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const FOOTER = `
  <!--avb-s:0.0--><div class="container">above</div><!--avb-e:0.0-->
  <!--avb-s:0.1-->

  <!--avb-e:0.1-->
  <!--avb-s:0.2--><div class="site-footer_fine">© 2026</div><!--avb-e:0.2-->
`;

describe('comment-region — a click that reported the comment above the thing clicked', () => {
  test('putting the markers back keeps the comment pair together', () => {
    const dom = new JSDOM('<!doctype html><body></body>');
    (global as any).document = dom.window.document;

    const source = fs.readFileSync(path.join(__dirname, '..', 'electron', 'morphClient.js'), 'utf8');
    const start = source.indexOf('const isAnchor =');
    const end = source.indexOf('// Never looked inside.');
    const syncAnchors = new Function(
      'document',
      `${source.slice(start, end)}\nreturn syncAnchors;`
    )(dom.window.document);

    const server = dom.window.document.createElement('div');
    server.innerHTML = FOOTER;
    const live = dom.window.document.createElement('div');
    live.innerHTML = '<div class="container">above</div><div class="site-footer_fine">© 2026</div>\n';
    dom.window.document.body.append(live, server);

    syncAnchors(live, server);

    const kids = [...live.childNodes];
    const at = (data: string) => kids.findIndex((n) => n.nodeType === 8 && (n as Comment).data === data);
    const elAt = (cls: string) => kids.findIndex((n) => n.nodeType === 1 && (n as Element).className === cls);
    check('every marker is put back', at('avb-s:0.1') >= 0 && at('avb-e:0.1') >= 0, live.innerHTML);
    check(
      "the comment's markers stay together",
      at('avb-e:0.1') === at('avb-s:0.1') + 1,
      live.innerHTML
    );
    check(
      'and the element after it is outside them',
      at('avb-e:0.1') < elAt('site-footer_fine'),
      live.innerHTML
    );
    check(
      'each element is still wrapped by its own pair',
      at('avb-s:0.2') < elAt('site-footer_fine') && at('avb-e:0.2') > elAt('site-footer_fine'),
      live.innerHTML
    );
    check(
      'and so is the one before it',
      at('avb-s:0.0') < elAt('container') && at('avb-e:0.0') > elAt('container'),
      live.innerHTML
    );
    delete (global as any).document;
  });

  test("reading them: a click on the fine print reports it, not the comment", async () => {
    const PRELOAD = path.join(__dirname, '..', 'electron', 'preload.js');
    const dom = new JSDOM(
      `<!doctype html><body><!--avb-s:0--><footer class="site-footer">${FOOTER}</footer><!--avb-e:0--></body>`,
      { url: 'http://localhost:4321/#avb-design', pretendToBeVisual: true }
    );
    const { window } = dom;
    const NO_BOX = { x: 0, y: 0, width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 };
    (window.Element.prototype as any).getBoundingClientRect = function () {
      return { ...NO_BOX, width: 200, height: 40, right: 200, bottom: 40 };
    };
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
    await settle(60);

    const send = (data: any) => {
      const ev = new window.MessageEvent('message', { data });
      Object.defineProperty(ev, 'source', { value: (window as any).parent });
      window.dispatchEvent(ev);
    };
    send({ type: 'avb:design', on: true });
    send({ type: 'avb:track', paths: ['0', '0.0', '0.1', '0.2'] });
    await settle(20);

    const fine = window.document.querySelector('.site-footer_fine')!;
    check(
      "the comment's region is not stamped on the element after it",
      !(fine.getAttribute('data-avb-p') || '').split(' ').includes('0.1'),
      fine.getAttribute('data-avb-p')
    );

    sent.length = 0;
    fine.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
    await settle(20);
    const click = sent.filter((m) => m.type === 'avb:click-node').pop();
    check('a click on the fine print reports it', click?.path === '0.2', JSON.stringify(click));

    const footer = window.document.querySelector('.site-footer')!;
    footer.innerHTML =
      '<!--avb-s:0.0--><div class="container">above</div><!--avb-e:0.0-->' +
      '<!--avb-s:0.1-->' +
      '<!--avb-s:0.2--><div class="site-footer_fine">© 2026</div><!--avb-e:0.2-->';
    window.document.dispatchEvent(new window.CustomEvent('avb:morphed'));
    await settle(20);

    const fine2 = window.document.querySelector('.site-footer_fine')!;
    check(
      'a marker with no close claims nothing',
      !(fine2.getAttribute('data-avb-p') || '').split(' ').includes('0.1'),
      fine2.getAttribute('data-avb-p')
    );
    sent.length = 0;
    fine2.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
    await settle(20);
    const click2 = sent.filter((m) => m.type === 'avb:click-node').pop();
    check(
      'so the click still reports the element that was clicked',
      click2?.path === '0.2',
      JSON.stringify(click2)
    );
  });
});
