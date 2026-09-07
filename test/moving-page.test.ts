// @vitest-environment jsdom
// An outline on a page that moves by itself.
// Ported from test/moving-page.js

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { hoverIsSelection } from '../src/outlineBoxes.js';
import { designHash, loadPreload } from './loadPreload.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? ` — ${detail}` : ''}`).toBe(true);

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

describe('moving-page — an outline on a page that moves', () => {
  const panel = (which: string) => `
    <div data-box="panel-${which}"${which === 'two' ? ' aria-hidden="true" inert' : ''}>
      <p data-avb-p="src/components/Typography/Paragraph.astro|0.0.0 0.1.0" data-box="text-${which}">Design</p>
      <svg data-avb-p="src/components/Media/Icon.astro|0.0.0 0.1.1" data-box="icon-${which}"></svg>
    </div>`;

  const boxes: Record<string, [number, number, number, number]> = {
    wrap: [0, 0, 1200, 200],
    track: [0, 0, 2400, 200],
    'panel-one': [0, 0, 1200, 200],
    'text-one': [40, 60, 200, 40],
    'icon-one': [300, 60, 80, 80],
    'panel-two': [1200, 0, 1200, 200],
    'text-two': [1240, 60, 200, 40],
    'icon-two': [1500, 60, 80, 80],
  };
  let travelled = 0;
  const travel = (by: number) => {
    travelled += by;
  };
  const MOVES = new Set(['track', 'panel-one', 'text-one', 'icon-one', 'panel-two', 'text-two', 'icon-two']);
  const NO_BOX = { x: 0, y: 0, width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 };

  let sent: any[];
  let post: (data: any) => void;
  const ICON = '0.1.1';
  const lastRects = () => (sent.filter((m) => m.type === 'avb:rects').pop()?.rects || {})[ICON] || [];

  beforeAll(async () => {
    designHash();
    document.body.innerHTML = `
      <!--avb-s:0.1--><div data-box="wrap"><div data-box="track">${panel('one')}${panel('two')}</div></div><!--avb-e:0.1-->
    `;
    (window.Element.prototype as any).getBoundingClientRect = function () {
      const name = (this as Element).getAttribute('data-box');
      const [x, y, w, h] = boxes[name || ''] || [0, 0, 0, 0];
      const at = MOVES.has(name || '') ? x + travelled : x;
      return { x: at, y, width: w, height: h, left: at, top: y, right: at + w, bottom: y + h };
    };
    (window.Range.prototype as any).getBoundingClientRect = () => ({ ...NO_BOX });

    const loaded = loadPreload(window);
    sent = loaded.sent;
    post = loaded.post;
    await wait(50);

    post({ type: 'avb:design', on: true });
    post({ type: 'avb:track', paths: [ICON] });
    await wait(30);
  });

  test('both copies are places', () => {
    const drawn = lastRects();
    check('the strip and its copy are two boxes', drawn.length === 2, JSON.stringify(drawn));
    check(
      'in the order they are across the page',
      drawn.map((r: any) => r.x).join(',') === '300,1500',
      JSON.stringify(drawn.map((r: any) => r.x))
    );
    const clickOn = (name: string) => {
      const el = document.querySelector(`[data-box="${name}"]`)!;
      sent.length = 0;
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      return sent.filter((m) => m.type === 'avb:click-node').pop();
    };
    check('clicking the first copy says the first', clickOn('icon-one')?.occurrence === 0, JSON.stringify(clickOn('icon-one')));
    check(
      'clicking the copy in the second panel says the second',
      clickOn('icon-two')?.occurrence === 1,
      JSON.stringify(clickOn('icon-two'))
    );
  });

  test('and the boxes follow the strip', async () => {
    post({ type: 'avb:track', paths: [ICON] });
    await wait(60);
    const before = lastRects();
    let mutations = 0;
    const watcher = new MutationObserver((records) => {
      mutations += records.length;
    });
    watcher.observe(document.documentElement, { childList: true, subtree: true, attributes: true, characterData: true });

    travel(-240);
    await wait(400);
    const after = lastRects();
    check(
      'the box goes where the strip went',
      after[0]?.x === before[0]?.x - 240,
      `${JSON.stringify(before[0])} → ${JSON.stringify(after[0])}`
    );
    check(
      'and so does the copy of it',
      after[1]?.x === before[1]?.x - 240,
      `${JSON.stringify(before[1])} → ${JSON.stringify(after[1])}`
    );
    check('both of them, still', after.length === 2, JSON.stringify(after));

    travel(-360);
    await wait(400);
    const later = lastRects();
    check('a strip that keeps going keeps being followed', later[0]?.x === after[0]?.x - 360, JSON.stringify(later[0]));

    check('and nothing is written to the page to do it', mutations === 0, `${mutations} mutations`);
    watcher.disconnect();
  });

  test('a page holding still is left alone', async () => {
    await wait(500);
    const before = sent.length;
    await wait(500);
    check(
      'a page that is not moving reports nothing',
      sent.length === before,
      `${sent.length - before} messages with nothing happening`
    );
  });

  test('what "the node" means in the navigator', () => {
    const pane = fs.readFileSync(path.join(__dirname, '..', 'src', 'panels', 'PreviewPane.jsx'), 'utf8');
    check(
      'a selection from anywhere but the canvas means the node',
      /setSelOcc\(null\)/.test(pane) && /React\.useState\(null\)/.test(pane.slice(pane.indexOf('const [selOcc'), pane.indexOf('const [selOcc') + 80)),
      'a navigator selection still means the first copy'
    );
    check(
      'and a click still means the copy that was clicked',
      /setSelOcc\(d\.occurrence \|\| 0\)/.test(pane),
      'a canvas click no longer picks an instance'
    );
    check(
      'which the outline draws as every place',
      /o\.occ == null \? onePerPlace\(all\)/.test(pane),
      'a selection with no occurrence draws one box'
    );
    check(
      'the panels read the first copy when the selection means all of them',
      /selOcc \?\? 0/.test(pane),
      'the spacing box and the class list have no instance to read'
    );
    check(
      'a hover on any copy of an all-copies selection is already outlined',
      hoverIsSelection({ path: '0.1.1', occ: 1 }, { path: '0.1.1', occ: null })
    );
    check(
      'while a hover on another copy of ONE selected copy still draws',
      !hoverIsSelection({ path: '0.1.1', occ: 1 }, { path: '0.1.1', occ: 0 })
    );
  });
});
