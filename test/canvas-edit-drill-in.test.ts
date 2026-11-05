// @vitest-environment jsdom
// Double-click drills into a layout or component, the way it did before inline
// text editing. Text inside one (a nav link, a footer paragraph) is an
// allowlisted tag, so the preload first asks whether it's editable — and when
// the answer is no, the double-click must still open the node.

import { designHash, loadPreload, stubRects, type CanvasCommand, type CanvasMessage } from './loadPreload.ts';

const settle = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const marked = (p: string, html: string) => `<!--avb-s:${p}-->${html}<!--avb-e:${p}-->`;

describe('canvas — double-click on non-editable text drills in', () => {
  let post: (data: CanvasCommand) => void;
  let sent: CanvasMessage[];
  const el = (box: string) => document.querySelector(`[data-box="${box}"]`)!;
  const dblclick = (box: string) =>
    el(box).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0 }));
  const answer = async (editable: boolean, reason?: string) => {
    const asked = sent.find((m) => m.type === 'avb:check-editable');
    if (!asked?.path) throw new Error('preload never asked whether the text is editable');
    post({ type: 'avb:check-editable-result', path: asked.path, editable, reason } as CanvasCommand);
    await settle();
    return asked.path;
  };

  beforeAll(async () => {
    designHash();
    // Node "0" is a component (or the layout): its own markup has no markers
    // of the open file, so its link resolves to the component node.
    document.body.innerHTML = marked('0', '<nav data-box="nav"><a href="/" data-box="link">Home</a></nav>');
    stubRects(window, { nav: [0, 0, 800, 60], link: [10, 10, 80, 30] });
    const loaded = loadPreload(window);
    post = loaded.post;
    sent = loaded.sent;
    await settle();
    post({ type: 'avb:track', paths: [], scope: '', focus: '', focusOcc: 0 });
    await settle();
  });

  beforeEach(() => {
    sent.length = 0;
  });

  test('not editable (a component / layout) — opens the node instead', async () => {
    dblclick('link');
    const path = await answer(false, 'disallowed-type');
    const open = sent.find((m) => m.type === 'avb:open-node');
    expect(open).toMatchObject({ path, occurrence: 0 });
    expect(el('link').hasAttribute('contenteditable')).toBe(false);
  });

  test('an expression is explained, not opened', async () => {
    dblclick('link');
    await answer(false, 'expression');
    expect(sent.filter((m) => m.type === 'avb:open-node')).toHaveLength(0);
  });
});
