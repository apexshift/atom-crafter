// @vitest-environment jsdom
// A press on the canvas selects. It does not go anywhere.
// Ported from test/press-does-not-scroll.js

import fs from 'fs';
import { designHash, iframeWindow, loadPreload, PRELOAD } from './loadPreload.ts';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};
const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));

const PAGE = `
      <!--avb-s:0--><section data-box="hero">
        <a href="#care" class="clickable_link" data-box="link">A card</a>
      </section><!--avb-e:0-->
    `;

const stubPressRects = (win: Window) => {
  (win.Element.prototype as any).getBoundingClientRect = () => ({ x: 0, y: 0, width: 100, height: 40, left: 0, top: 0, right: 100, bottom: 40 });
  (win.Range.prototype as any).getBoundingClientRect = () => ({ x: 0, y: 0, width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 });
};

const press = (win: Window, target: Element, init: any = {}) => {
  const e = new win.MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, ...init });
  target.dispatchEvent(e);
  return e;
};

describe('press-does-not-scroll — a press selects, it does not travel', () => {
  let post: (data: any) => void;

  beforeAll(async () => {
    designHash();
    document.body.innerHTML = PAGE;
    stubPressRects(window);
    const loaded = loadPreload(window);
    post = loaded.post;
    await settle(50);
  });

  test('design mode: a press is refused', () => {
    const link = document.querySelector('[data-box="link"]')!;
    const e = press(window, link);
    check('a press on the canvas is refused', e.defaultPrevented, 'the browser focuses the link and scrolls to it');
    const onNothing = press(window, document.querySelector('[data-box="hero"]')!);
    check('and so is one on anything else', onNothing.defaultPrevented, 'only links were covered');
    const right = press(window, link, { button: 2 });
    check('a right-click is left alone', !right.defaultPrevented, 'the context menu would never open');
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    check('and the click still is, so a link goes nowhere', click.defaultPrevented, 'the canvas would navigate');
  });

  test('preview mode: a press goes through', async () => {
    const iframeWin = iframeWindow(`<body>${PAGE}</body>`, 'http://localhost:4321/');
    stubPressRects(iframeWin);
    const loaded = loadPreload(iframeWin);
    await settle(50);
    const link = iframeWin.document.querySelector('[data-box="link"]')!;
    const e = press(iframeWin, link);
    check('the preview lets a press through', !e.defaultPrevented, 'the site cannot be used');
    const click = new iframeWin.MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    check('and the click with it', !click.defaultPrevented, 'links would not work in the preview');
    loaded.restore();
  });

  test('selecting a node off-screen scrolls to it', async () => {
    window.scrollTo = ((opts: any) => { (window as any).__scrolls = (window as any).__scrolls || []; (window as any).__scrolls.push(opts); }) as any;
    const scrolls: any[] = (window as any).__scrolls = [];
    Object.defineProperty(window, 'innerWidth', { value: 1000, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    Object.defineProperty(window, 'scrollX', { value: 1200, writable: true, configurable: true });
    Object.defineProperty(window, 'scrollY', { value: 0, writable: true, configurable: true });
    (window.Element.prototype as any).getBoundingClientRect = () => ({ x: -900, y: 100, width: 600, height: 300, left: -900, top: 100, right: -300, bottom: 400 });
    post({ type: 'avb:track', paths: ['0'], scope: '', focus: '', focusOcc: 0 });
    await settle(30);
    post({ type: 'avb:scroll-to', path: '0', occ: 0 });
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
