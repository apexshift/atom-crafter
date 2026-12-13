// @vitest-environment jsdom
// A node answers for the space it is in, not the space above it.
// Ported from test/hover-within.js

import { designHash, loadPreload, stubRects, type CanvasMessage } from '../loadPreload.ts';

const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));

describe('hover-within — what lights up contains the pointer', () => {
  let sent: CanvasMessage[];

  beforeAll(async () => {
    designHash();
    document.body.innerHTML = `
        <!--atom-start:0-->
        <section data-atom-path="0" data-box="section">
          <!--atom-start:0.0-->
          <p data-atom-path="0.0" data-box="eyebrow">Beginnings</p>
          <!--atom-end:0.0-->
          <!--atom-start:0.1-->
          <div data-atom-path="0.1" data-box="wrap">
            <h2 data-box="text"><span class="word" data-box="word">Every</span></h2>
          </div>
          <!--atom-end:0.1-->
        </section>
        <!--atom-end:0-->
      `;
    stubRects(window, {
      section: [0, 0, 1000, 800],
      eyebrow: [0, 20, 400, 40],
      wrap: [0, 300, 900, 400],
      text: [0, 346, 900, 300],
      word: [0, 287, 300, 200],
    });
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      value: (x: number, y: number) => {
        let found: Element | null = null;
        for (const el of document.querySelectorAll('[data-box]')) {
          const b = el.getBoundingClientRect();
          if (x < b.left || x > b.right || y < b.top || y > b.bottom) continue;
          if (!found || found.contains(el)) found = el;
        }
        return found;
      },
    });

    const loaded = loadPreload(window);
    sent = loaded.sent;
    await settle(60);
    loaded.post({ type: 'atom:design', on: true });
    loaded.post({ type: 'atom:track', paths: ['0'], scope: '', focus: '', focusOcc: 0 });
    await settle(40);
  });

  const pointAt = (box: string, y: number) => {
    const el = document.querySelector(`[data-box="${box}"]`)!;
    sent.length = 0;
    el.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 100, clientY: y }));
    return sent.filter((m) => m.type === 'atom:hover-node').pop();
  };

  test('the gap above a component is not the component', () => {
    expect(pointAt('word', 290)?.path === '0', ['the gap above a component is not the component', JSON.stringify(pointAt('word', 290))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('pointing at the component is the component', () => {
    expect(pointAt('word', 400)?.path === '0.1', ['pointing at the component is the component', JSON.stringify(pointAt('word', 400))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test("and its neighbour keeps its own space", () => {
    expect(pointAt('eyebrow', 30)?.path === '0.0', ['and its neighbour keeps its own', JSON.stringify(pointAt('eyebrow', 30))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a click in the gap selects what a hover showed', () => {
    const el = document.querySelector('[data-box="word"]')!;
    sent.length = 0;
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 100, clientY: 290 }));
    const msg = sent.filter((m: CanvasMessage) => m.type === 'atom:click-node').pop();
    expect(msg?.path === '0', ['and a click in that gap selects what a hover showed', JSON.stringify(msg)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a click with nowhere to be still resolves', () => {
    const el = document.querySelector('[data-box="word"]')!;
    sent.length = 0;
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    const msg = sent.filter((m: CanvasMessage) => m.type === 'atom:click-node').pop();
    expect(msg?.path === '0.1', ['a click with nowhere to be still resolves', JSON.stringify(msg)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
