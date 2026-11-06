// @vitest-environment jsdom
// A press on the canvas selects. It does not go anywhere.
// Ported from test/press-does-not-scroll.js

import fs from 'fs';
import { afterAll, describe, beforeAll, expect, test } from 'vitest';
import { designHash, iframeWindow, loadPreload, CANVAS_ENGINE, type CanvasCommand } from './loadPreload.ts';
const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));

const PAGE = `
      <!--avb-s:0--><section data-box="hero">
        <a href="#care" class="clickable_link" data-box="link">A card</a>
      </section><!--avb-e:0-->
    `;

function fakeDOMRect(x: number, y: number, width: number, height: number): DOMRect {
  const result: unknown = { x, y, width, height, left: x, top: y, right: x + width, bottom: y + height, toJSON: () => ({}) };
  if (typeof result !== 'object') throw new Error('expected object');
  if (result === null) throw new Error('expected non-null');
  return result as DOMRect;
}

const stubPressRects = (win: Window) => {
  Object.defineProperty(win.Element.prototype, 'getBoundingClientRect', {
    configurable: true,
    value: () => fakeDOMRect(0, 0, 100, 40),
  });
  Object.defineProperty(win.Range.prototype, 'getBoundingClientRect', {
    configurable: true,
    value: () => fakeDOMRect(0, 0, 0, 0),
  });
};

const press = (win: Window, target: Element, init: Record<string, unknown> = {}) => {
  const e = new win.MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, ...init });
  target.dispatchEvent(e);
  return e;
};

describe('press-does-not-scroll — a press selects, it does not travel', () => {
  let post: (data: CanvasCommand) => void;

  beforeAll(async () => {
    designHash();
    document.body.innerHTML = PAGE;
    stubPressRects(window);
    const loaded = loadPreload(window);
    post = loaded.post;
    await settle(50);
  });

  // Drain any pending timers (e.g. the 120 ms settleTimer in queueRects)
  // before jsdom tears down, so they don't fire as unhandled RAF errors.
  afterAll(() => settle(200));

  test('design mode: a press is refused', () => {
    const link = document.querySelector('[data-box="link"]')!;
    const e = press(window, link);
    expect(e.defaultPrevented, ['a press on the canvas is refused', 'the browser focuses the link and scrolls to it'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const onNothing = press(window, document.querySelector('[data-box="hero"]')!);
    expect(onNothing.defaultPrevented, ['and so is one on anything else', 'only links were covered'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const right = press(window, link, { button: 2 });
    expect(!right.defaultPrevented, ['a right-click is left alone', 'the context menu would never open'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    expect(click.defaultPrevented, ['and the click still is, so a link goes nowhere', 'the canvas would navigate'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('preview mode: a press goes through', async () => {
    const iframeWin = iframeWindow(`<body>${PAGE}</body>`, 'http://localhost:4321/');
    stubPressRects(iframeWin);
    const loaded = loadPreload(iframeWin);
    await settle(50);
    const link = iframeWin.document.querySelector('[data-box="link"]')!;
    const e = press(iframeWin, link);
    expect(!e.defaultPrevented, ['the preview lets a press through', 'the site cannot be used'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const click = new iframeWin.MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    expect(!click.defaultPrevented, ['and the click with it', 'links would not work in the preview'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    loaded.restore();
  });

  test('selecting a node off-screen scrolls to it', async () => {
    const scrolls: ScrollToOptions[] = [];
    Object.defineProperty(window, 'scrollTo', {
      configurable: true,
      value: (opts: ScrollToOptions) => { scrolls.push(opts); },
    });
    Object.defineProperty(window, 'innerWidth', { value: 1000, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    Object.defineProperty(window, 'scrollX', { value: 1200, writable: true, configurable: true });
    Object.defineProperty(window, 'scrollY', { value: 0, writable: true, configurable: true });
    Object.defineProperty(window.Element.prototype, 'getBoundingClientRect', {
      configurable: true,
      value: () => fakeDOMRect(-900, 100, 600, 300),
    });
    post({ type: 'avb:track', paths: ['0'], scope: '', focus: '', focusOcc: 0 });
    await settle(30);
    post({ type: 'avb:scroll-to', path: '0', occ: 0 });
    await settle(30);
    const last = scrolls[scrolls.length - 1];
    if (!last) throw new Error('no scroll recorded');
    expect(typeof last.left === 'number', ['asking for a node off to the side scrolls sideways to it', JSON.stringify(scrolls)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const lastLeft = last.left ?? 0;
    expect(lastLeft < 1200 && lastLeft >= 0, ['far enough to put it on screen', JSON.stringify(last)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(typeof last.top === 'number', ['and it says where vertically too, in the same move', JSON.stringify(last)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('source checks', () => {
    const source = fs.readFileSync(CANVAS_ENGINE, 'utf8');
    expect(/addEventListener\(\s*'mousedown'[\s\S]{0,200}preventDefault\(\)/.test(source), ['the press is refused where the click already was', 'nothing stops the focus that comes with a press'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/preventDefault\(\);\s*\n\s*window\.focus\(\);/.test(source), ['and the frame still takes focus itself, so the modifiers keep arriving', 'the frame stops hearing the keyboard'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
