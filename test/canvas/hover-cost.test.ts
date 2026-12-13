// @vitest-environment jsdom
// What moving the pointer costs the canvas.
// Ported from test/hover-cost.js

import { designHash, loadPreload, stubRects, type CanvasMessage, type CanvasCommand } from '../loadPreload.ts';const settle = (ms = 120) => new Promise((r) => setTimeout(r, ms));

describe('hover-cost — the pointer does not pay for the page', () => {
  let sent: CanvasMessage[];
  let post: (data: CanvasCommand) => void;

  beforeAll(async () => {
    const marked = (p: string, html: string) => `<!--atom-start:${p}-->${html}<!--atom-end:${p}-->`;
    designHash();
    document.body.innerHTML = `
        ${marked('0', '<section class="hero" data-box="hero"><h1 data-box="head">Hi</h1></section>')}
        ${marked('1', '<section class="rest" data-box="rest"><p data-box="copy">Words</p></section>')}
      `;
    stubRects(window, {
      hero: [0, 0, 800, 400],
      head: [10, 20, 300, 60],
      rest: [0, 400, 800, 400],
      copy: [10, 420, 300, 40],
    });

    const loaded = loadPreload(window);
    sent = loaded.sent;
    post = loaded.post;
    await settle(60);
  });

  const count = (type: string) => sent.filter((m) => m.type === type).length;
  const pageAnswers = () => count('atom:rendered-nodes') + count('atom:node-classes');

  test('the first track is answered in full', async () => {
    post({ type: 'atom:track', paths: ['0'], scope: '', focus: '', focusOcc: 0 });
    await settle(120);
    expect(count('atom:rects') >= 1, ['the canvas says where the tracked node is', `${count('atom:rects')} rect answers`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(pageAnswers() > 0, ['and what the page holds', 'the page was never described'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('hovering does not re-walk the page', async () => {
    const afterFirst = pageAnswers();
    const rectsAfterFirst = count('atom:rects');
    post({ type: 'atom:track', paths: ['1'], scope: '', focus: '', focusOcc: 0 });
    await settle(120);
    post({ type: 'atom:track', paths: ['0.0'], scope: '', focus: '', focusOcc: 0 });
    await settle(120);
    post({ type: 'atom:track', paths: ['1.0'], scope: '', focus: '', focusOcc: 0 });
    await settle(120);
    expect(count('atom:rects') >= rectsAfterFirst + 3, ['every node hovered gets its boxes measured', `${count('atom:rects') - rectsAfterFirst} rect answers for 3 hovers`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(pageAnswers() === afterFirst, ['and none of them re-walks the page', `${pageAnswers() - afterFirst} extra page answers for three hovers`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a change to the page asks again', async () => {
    const beforeEdit = pageAnswers();
    document.querySelector('[data-box="rest"]')!.classList.add('is-new');
    await settle(400);
    expect(pageAnswers() > beforeEdit, ['a change to the page asks again', 'an edit leaves the structure describing the page as it was'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('stepping into a component asks again', async () => {
    const beforeScope = pageAnswers();
    post({ type: 'atom:track', paths: ['0.0'], scope: 'src/components/Card.astro|', focus: 'src/components/Card.astro|0', focusOcc: 0 });
    await settle(120);
    expect(pageAnswers() > beforeScope, ['stepping into a component asks again', 'the page-wide answers are stale inside a component'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a scroll re-measures boxes but not the page', async () => {
    const beforeScroll = pageAnswers();
    const rectsBeforeScroll = count('atom:rects');
    window.dispatchEvent(new Event('scroll'));
    await settle(60);
    expect(count('atom:rects') > rectsBeforeScroll, ['scrolling re-measures the boxes', 'the outline would stay behind'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(pageAnswers() === beforeScroll, ['and nothing else', `${pageAnswers() - beforeScroll} page answers for a scroll`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const asksOf = async (what: () => Promise<void>) => {
      const real = document.querySelectorAll.bind(document);
      let asked = 0;
      const spy = (...args: Parameters<typeof document.querySelectorAll>) => { asked++; return real(...args); };
      Object.defineProperty(document, 'querySelectorAll', { configurable: true, value: spy });
      try { await what(); } finally { Object.defineProperty(document, 'querySelectorAll', { configurable: true, value: real }); }
      return asked;
    };

    const forScroll = await asksOf(async () => {
      window.dispatchEvent(new Event('scroll'));
      await settle(60);
    });
    const forTrack = await asksOf(async () => {
      post({ type: 'atom:track', paths: ['0'], scope: '', focus: '', focusOcc: 0 });
      await settle(250); // long enough for the 200ms watchMotion interval to fire once
    });
    const forEdit = await asksOf(async () => {
      document.querySelector('[data-box="hero"]')!.classList.add('is-touched');
      await settle(200);
    });
    expect(forScroll <= forTrack, ['a scroll costs what re-measuring costs, and nothing more', `${forScroll} document queries for a scroll against ${forTrack} for a re-measure`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(forEdit > forTrack, ['while a change to the page really does walk it', `${forEdit} for an edit against ${forTrack} for a re-measure`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
