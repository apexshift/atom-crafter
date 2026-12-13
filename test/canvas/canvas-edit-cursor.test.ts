// @vitest-environment jsdom
// Design-mode cursor for inline text editing: no blanket `not-allowed` over
// the page, and a text cursor only on elements that can be inline-edited —
// an allowlisted tag holding text of its own.

import { designHash, loadPreload, stubRects, type CanvasCommand } from '../loadPreload.ts';

const settle = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const marked = (p: string, html: string) => `<!--atom-start:${p}-->${html}<!--atom-end:${p}-->`;

describe('canvas — inline-edit cursor', () => {
  let post: (data: CanvasCommand) => void;

  beforeAll(async () => {
    designHash();
    document.body.innerHTML = `
      ${marked('0', '<section data-box="hero"><h1 data-box="head">Hello</h1></section>')}
      ${marked('1', '<a href="/x" data-box="card"><div data-box="inner">Card</div></a>')}
    `;
    stubRects(window, { hero: [0, 0, 800, 400], head: [10, 20, 300, 60], card: [0, 400, 300, 200], inner: [0, 400, 300, 200] });
    const loaded = loadPreload(window);
    post = loaded.post;
    await settle();
    post({ type: 'atom:track', paths: [], scope: '', focus: '', focusOcc: 0 });
    await settle();
  });

  const el = (box: string) => document.querySelector(`[data-box="${box}"]`)!;
  const designCss = () => document.getElementById('atom-design-style')?.textContent ?? '';
  // The elements the text-cursor rule applies to, as the browser would match it.
  const textCursorSelector = () => designCss().match(/^\s*([^{]+?)\s*\{[^}]*cursor:\s*text/m)?.[1] ?? '';
  const hasTextCursor = (box: string) => el(box).matches(textCursorSelector());

  test('nothing on the page is painted not-allowed', () => {
    expect(designCss()).not.toContain('not-allowed');
  });

  test('a heading with text gets a text cursor', () => {
    expect(hasTextCursor('head')).toBe(true);
  });

  test('a non-allowlisted element keeps the page cursor', () => {
    expect(hasTextCursor('hero')).toBe(false);
  });

  test('a link wrapping a card (a <div> inside) keeps the page cursor', () => {
    expect(hasTextCursor('card')).toBe(false);
  });

  test('inline formatting inside text still counts as text', () => {
    el('head').innerHTML = 'Hello <strong>there</strong>';
    expect(hasTextCursor('head')).toBe(true);
  });

  test('pure CSS — hovering never mutates the page (each mutation re-walks it)', () => {
    const before = el('head').className;
    el('head').dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
    expect(el('head').className).toBe(before);
  });
});
