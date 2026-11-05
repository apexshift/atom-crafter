// @vitest-environment jsdom
// Clicking elsewhere on the canvas ends an inline edit by committing it, then
// selects what was clicked. Design mode swallows presses (no focus-scroll), so
// the browser's own blur never comes — the preload has to commit itself.

import { designHash, loadPreload, stubRects, type CanvasCommand, type CanvasMessage } from './loadPreload.ts';

const settle = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const marked = (p: string, html: string) => `<!--avb-s:${p}-->${html}<!--avb-e:${p}-->`;

describe('canvas — clicking outside an inline edit', () => {
  let post: (data: CanvasCommand) => void;
  let sent: CanvasMessage[];
  const el = (box: string) => document.querySelector(`[data-box="${box}"]`)!;
  const fire = (box: string, type: string) => {
    const e = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 });
    el(box).dispatchEvent(e);
    return e;
  };

  beforeAll(async () => {
    designHash();
    document.body.innerHTML = marked(
      '0',
      `<section data-box="hero">${marked('0.0', '<h1 data-box="head">Hello</h1>')}<p data-box="other">Other</p></section>`,
    );
    stubRects(window, { hero: [0, 0, 800, 400], head: [10, 20, 300, 60], other: [10, 100, 300, 40] });
    const loaded = loadPreload(window);
    post = loaded.post;
    sent = loaded.sent;
    await settle();
    post({ type: 'avb:track', paths: [], scope: '', focus: '', focusOcc: 0 });
    await settle();
    fire('head', 'dblclick');
    const asked = sent.find((m) => m.type === 'avb:check-editable');
    post({ type: 'avb:check-editable-result', path: asked!.path!, editable: true } as CanvasCommand);
    await settle();
  });

  test('a press elsewhere on the canvas commits the edit', () => {
    sent.length = 0;
    el('head').textContent = 'Hello there';
    fire('other', 'mousedown');
    expect(el('head').hasAttribute('contenteditable')).toBe(false);
    const commit = sent.find((m) => m.type === 'avb:text-edit-commit') as (CanvasMessage & { innerHTML?: string }) | undefined;
    expect(commit?.innerHTML).toBe('Hello there');
  });

  test('and the click that follows still selects what was clicked', () => {
    sent.length = 0;
    fire('other', 'click');
    expect(sent.filter((m) => m.type === 'avb:click-node')).toHaveLength(1);
  });
});
