// @vitest-environment jsdom
// What moving the pointer costs the canvas.
// Ported from test/hover-cost.js

import { designHash, loadPreload, stubRects } from './loadPreload.ts';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};
const settle = (ms = 120) => new Promise((r) => setTimeout(r, ms));

describe('hover-cost — the pointer does not pay for the page', () => {
  let sent: any[];
  let post: (data: any) => void;

  beforeAll(async () => {
    const marked = (p: string, html: string) => `<!--avb-s:${p}-->${html}<!--avb-e:${p}-->`;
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
  const pageAnswers = () => count('avb:rendered-nodes') + count('avb:node-classes');

  test('the first track is answered in full', async () => {
    post({ type: 'avb:track', paths: ['0'], scope: '', focus: '', focusOcc: 0 });
    await settle(120);
    check('the canvas says where the tracked node is', count('avb:rects') >= 1, `${count('avb:rects')} rect answers`);
    check('and what the page holds', pageAnswers() > 0, 'the page was never described');
  });

  test('hovering does not re-walk the page', async () => {
    const afterFirst = pageAnswers();
    const rectsAfterFirst = count('avb:rects');
    post({ type: 'avb:track', paths: ['1'], scope: '', focus: '', focusOcc: 0 });
    await settle(120);
    post({ type: 'avb:track', paths: ['0.0'], scope: '', focus: '', focusOcc: 0 });
    await settle(120);
    post({ type: 'avb:track', paths: ['1.0'], scope: '', focus: '', focusOcc: 0 });
    await settle(120);
    check('every node hovered gets its boxes measured', count('avb:rects') >= rectsAfterFirst + 3, `${count('avb:rects') - rectsAfterFirst} rect answers for 3 hovers`);
    check('and none of them re-walks the page', pageAnswers() === afterFirst, `${pageAnswers() - afterFirst} extra page answers for three hovers`);
  });

  test('a change to the page asks again', async () => {
    const beforeEdit = pageAnswers();
    document.querySelector('[data-box="rest"]')!.classList.add('is-new');
    await settle(400);
    check('a change to the page asks again', pageAnswers() > beforeEdit, 'an edit leaves the navigator describing the page as it was');
  });

  test('stepping into a component asks again', async () => {
    const beforeScope = pageAnswers();
    post({ type: 'avb:track', paths: ['0.0'], scope: 'src/components/Card.astro|', focus: 'src/components/Card.astro|0', focusOcc: 0 });
    await settle(120);
    check('stepping into a component asks again', pageAnswers() > beforeScope, 'the page-wide answers are stale inside a component');
  });

  test('a scroll re-measures boxes but not the page', async () => {
    const beforeScroll = pageAnswers();
    const rectsBeforeScroll = count('avb:rects');
    window.dispatchEvent(new Event('scroll'));
    await settle(60);
    check('scrolling re-measures the boxes', count('avb:rects') > rectsBeforeScroll, 'the outline would stay behind');
    check('and nothing else', pageAnswers() === beforeScroll, `${pageAnswers() - beforeScroll} page answers for a scroll`);

    const asksOf = async (what: () => Promise<void>) => {
      const real = document.querySelectorAll.bind(document);
      let asked = 0;
      (document as any).querySelectorAll = (...args: any[]) => { asked++; return real(...args as [string]); };
      try { await what(); } finally { (document as any).querySelectorAll = real; }
      return asked;
    };

    const forScroll = await asksOf(async () => {
      window.dispatchEvent(new Event('scroll'));
      await settle(60);
    });
    const forTrack = await asksOf(async () => {
      post({ type: 'avb:track', paths: ['0'], scope: '', focus: '', focusOcc: 0 });
      await settle(250); // long enough for the 200ms watchMotion interval to fire once
    });
    const forEdit = await asksOf(async () => {
      document.querySelector('[data-box="hero"]')!.classList.add('is-touched');
      await settle(200);
    });
    check('a scroll costs what re-measuring costs, and nothing more', forScroll <= forTrack, `${forScroll} document queries for a scroll against ${forTrack} for a re-measure`);
    check('while a change to the page really does walk it', forEdit > forTrack, `${forEdit} for an edit against ${forTrack} for a re-measure`);
  });
});
