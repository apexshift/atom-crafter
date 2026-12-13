// @vitest-environment jsdom
// An outline on a page that moves by itself.
// Ported from test/moving-page.js

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { hoverIsSelection } from '../../electron-renderer/app/canvas/outlineBoxes.js';
import { designHash, loadPreload, type CanvasMessage, type CanvasCommand } from '../loadPreload.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

describe('moving-page — an outline on a page that moves', () => {
  const panel = (which: string) => `
    <div data-box="panel-${which}"${which === 'two' ? ' aria-hidden="true" inert' : ''}>
      <p data-atom-path="src/components/Typography/Paragraph.astro|0.0.0 0.1.0" data-box="text-${which}">Design</p>
      <svg data-atom-path="src/components/Media/Icon.astro|0.0.0 0.1.1" data-box="icon-${which}"></svg>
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
  const NO_BOX: DOMRect = { x: 0, y: 0, width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0, toJSON: () => ({}) };

  let sent: CanvasMessage[];
  let post: (data: CanvasCommand) => void;
  const ICON = '0.1.1';
  const lastRects = () => (sent.filter((m) => m.type === 'atom:rects').pop()?.rects || {})[ICON] || [];

  beforeAll(async () => {
    designHash();
    document.body.innerHTML = `
      <!--atom-start:0.1--><div data-box="wrap"><div data-box="track">${panel('one')}${panel('two')}</div></div><!--atom-end:0.1-->
    `;
    Object.defineProperty(window.Element.prototype, 'getBoundingClientRect', {
      configurable: true,
      value: function (this: Element) {
        const name = this.getAttribute('data-box');
        const [x, y, w, h] = boxes[name || ''] || [0, 0, 0, 0];
        const at = MOVES.has(name || '') ? x + travelled : x;
        const r: DOMRect = { x: at, y, width: w, height: h, left: at, top: y, right: at + w, bottom: y + h, toJSON: () => ({}) };
        return r;
      },
    });
    Object.defineProperty(window.Range.prototype, 'getBoundingClientRect', {
      configurable: true,
      value: function () { return NO_BOX; },
    });

    const loaded = loadPreload(window);
    sent = loaded.sent;
    post = loaded.post;
    await wait(50);

    post({ type: 'atom:design', on: true });
    post({ type: 'atom:track', paths: [ICON] });
    await wait(30);
  });

  test('both copies are places', () => {
    const drawn = lastRects();
    expect(drawn.length === 2, ['the strip and its copy are two boxes', JSON.stringify(drawn)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(drawn.map((r) => r.x).join(',') === '300,1500', ['in the order they are across the page', JSON.stringify(drawn.map((r) => r.x))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const clickOn = (name: string) => {
      const el = document.querySelector(`[data-box="${name}"]`)!;
      sent.length = 0;
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      return sent.filter((m) => m.type === 'atom:click-node').pop();
    };
    expect(clickOn('icon-one')?.occurrence === 0, ['clicking the first copy says the first', JSON.stringify(clickOn('icon-one'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(clickOn('icon-two')?.occurrence === 1, ['clicking the copy in the second panel says the second', JSON.stringify(clickOn('icon-two'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('and the boxes follow the strip', async () => {
    post({ type: 'atom:track', paths: [ICON] });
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
    expect(after[0]?.x === before[0]?.x - 240, ['the box goes where the strip went', `${JSON.stringify(before[0])} → ${JSON.stringify(after[0])}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(after[1]?.x === before[1]?.x - 240, ['and so does the copy of it', `${JSON.stringify(before[1])} → ${JSON.stringify(after[1])}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(after.length === 2, ['both of them, still', JSON.stringify(after)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    travel(-360);
    await wait(400);
    const later = lastRects();
    expect(later[0]?.x === after[0]?.x - 360, ['a strip that keeps going keeps being followed', JSON.stringify(later[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(mutations === 0, ['and nothing is written to the page to do it', `${mutations} mutations`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    watcher.disconnect();
  });

  test('a page holding still is left alone', async () => {
    await wait(500);
    const before = sent.length;
    await wait(500);
    expect(sent.length === before, ['a page that is not moving reports nothing', `${sent.length - before} messages with nothing happening`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('what "the node" means in the structure', () => {
    const pane = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-renderer', 'app', 'canvas', 'PreviewPane.tsx'), 'utf8');
    expect(/setSelOcc\(null\)/.test(pane) && /React\.useState(?:<[^>]+>)?\(null\)/.test(pane.slice(pane.indexOf('const [selOcc'), pane.indexOf('const [selOcc') + 120)), ['a selection from anywhere but the canvas means the node', 'a structure selection still means the first copy'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/setSelOcc\(d\.occurrence \|\| 0\)/.test(pane), ['and a click still means the copy that was clicked', 'a canvas click no longer picks an instance'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/o\.occ == null \? onePerPlace\(all\)/.test(pane), ['which the outline draws as every place', 'a selection with no occurrence draws one box'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/selOcc \?\? 0/.test(pane), ['the panels read the first copy when the selection means all of them', 'the spacing box and the class list have no instance to read'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(hoverIsSelection({ path: '0.1.1', occ: 1 }, { path: '0.1.1', occ: null }), 'a hover on any copy of an all-copies selection is already outlined').toBe(true);
    expect(!hoverIsSelection({ path: '0.1.1', occ: 1 }, { path: '0.1.1', occ: 0 }), 'while a hover on another copy of ONE selected copy still draws').toBe(true);
  });
});
