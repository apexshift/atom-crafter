// @vitest-environment jsdom
// While a node is inline-edited, the mouse behaves like it does in any text
// field: press to place the caret, drag to select, double-click a word. Design
// mode otherwise swallows presses (no focus-scroll) and turns clicks into node
// selection — inside the edit, neither may happen.

import { designHash, loadPreload, stubRects, type CanvasCommand, type CanvasMessage } from './loadPreload.ts';

const settle = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const marked = (p: string, html: string) => `<!--avb-s:${p}-->${html}<!--avb-e:${p}-->`;

describe('canvas — mouse inside an inline edit', () => {
  let post: (data: CanvasCommand) => void;
  let sent: CanvasMessage[];

  const el = (box: string) => document.querySelector(`[data-box="${box}"]`)!;
  const fire = (box: string, type: string) => {
    const e = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 });
    el(box).dispatchEvent(e);
    return e;
  };
  const count = (type: string) => sent.filter((m) => m.type === type).length;

  beforeAll(async () => {
    designHash();
    document.body.innerHTML = marked(
      '0',
      `<section data-box="hero">${marked('0.0', '<h1 data-box="head">Hello world</h1>')}</section>`,
    );
    stubRects(window, { hero: [0, 0, 800, 400], head: [10, 20, 300, 60] });
    const loaded = loadPreload(window);
    post = loaded.post;
    sent = loaded.sent;
    await settle();
    post({ type: 'avb:track', paths: [], scope: '', focus: '', focusOcc: 0 });
    await settle();
  });

  // Each test starts inside an edit — a press outside one ends it (it commits).
  // Entered the way the app does: dblclick, then the gate's answer.
  beforeEach(async () => {
    window.getSelection()?.removeAllRanges();
    if (el('head').getAttribute('contenteditable') !== 'true') {
      sent.length = 0;
      fire('head', 'dblclick');
      const asked = sent.find((m) => m.type === 'avb:check-editable');
      if (!asked?.path) throw new Error('preload never asked whether the heading is editable');
      post({ type: 'avb:check-editable-result', path: asked.path, editable: true } as CanvasCommand);
      await settle();
      if (el('head').getAttribute('contenteditable') !== 'true') throw new Error('edit mode not entered');
    }
    sent.length = 0;
  });

  test('a press inside the edit is left to the browser — caret and drag-select work', () => {
    expect(fire('head', 'mousedown').defaultPrevented).toBe(false);
  });

  test('a press outside the edit is still swallowed (no focus-scroll), and ends the edit', () => {
    expect(fire('hero', 'mousedown').defaultPrevented).toBe(true);
  });

  test('a click inside the edit does not select a node', () => {
    const e = fire('head', 'click');
    expect(e.defaultPrevented).toBe(false);
    expect(count('avb:click-node')).toBe(0);
  });

  test('a double-click inside the edit selects a word, not re-enters edit mode', () => {
    const e = fire('head', 'dblclick');
    expect(e.defaultPrevented).toBe(false);
    expect(count('avb:check-editable')).toBe(0);
  });

  test('a drag-select that ends outside the edit does not select a node', () => {
    const text = el('head').firstChild!;
    const range = document.createRange();
    range.setStart(text, 0);
    range.setEnd(text, 5);
    window.getSelection()!.addRange(range);
    fire('hero', 'click');
    expect(count('avb:click-node')).toBe(0);
  });

  test('an ordinary click outside the edit still selects', () => {
    fire('hero', 'click');
    expect(count('avb:click-node')).toBe(1);
  });
});
