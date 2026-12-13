// @vitest-environment jsdom
// Clicking the component you have open.
// Ported from test/opened-click.js

import { canvasClickAction, type CanvasClickResult } from '../../electron-renderer/app/canvas/canvasClick.ts';
import { designHash, loadPreload, type CanvasMessage, type CanvasCommand } from '../loadPreload.ts';
const SCOPE = 'src/components/Button.astro|';
const ROOT_PATH = `${SCOPE}0.0.0`;
const marked = (p: string, html: string) => `<!--atom-start:${p}-->${html}<!--atom-end:${p}-->`;

const instance = (page: string, label: string) =>
  `<button data-atom-path="${ROOT_PATH} ${page}" class="button">${label}</button>`;

describe('opened-click — the tag the markup came with', () => {
  let sent: CanvasMessage[];
  let post: (data: CanvasCommand) => void;
  let buttons: Element[];

  beforeAll(async () => {
    designHash();
    document.body.innerHTML = `
        <div class="row">
          ${marked(ROOT_PATH, instance('0.1', 'one'))}
          ${instance('0.2', 'two')}
          ${instance('0.3', 'three')}
        </div>
      `;
    const NO_BOX: DOMRect = { x: 0, y: 0, width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0, toJSON: () => ({}) };
    const boxes = new WeakMap();
    let top = 0;
    Object.defineProperty(window.Element.prototype, 'getBoundingClientRect', {
      configurable: true,
      value: function (this: Element) {
        let b = boxes.get(this);
        if (!b) { const y = (top += 50); const nb: DOMRect = { x: 0, y, width: 120, height: 40, left: 0, top: y, right: 120, bottom: y + 40, toJSON: () => ({}) }; b = nb; boxes.set(this, b); }
        return b;
      },
    });
    Object.defineProperty(window.Range.prototype, 'getBoundingClientRect', {
      configurable: true,
      value: () => NO_BOX,
    });

    const loaded = loadPreload(window);
    sent = loaded.sent;
    post = loaded.post;
    await new Promise((r) => setTimeout(r, 60));

    buttons = [...document.querySelectorAll('button')];
  });

  const open = (focus: string, occ = 0) => {
    post({ type: 'atom:track', paths: [focus], scope: SCOPE, focus, focusOcc: occ });
  };

  const clickOn = (el: Element) => {
    sent.length = 0;
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    return sent.filter((m: CanvasMessage) => m.type === 'atom:click-node').pop();
  };

  const actionFor = (msg: CanvasMessage | undefined, focusPath = '0.2'): CanvasClickResult['kind'] | '(nothing reported)' =>
    msg ? canvasClickAction({ path: msg.path ?? null, outside: !!msg.outside, focusPath, scope: SCOPE }).kind : '(nothing reported)';

  test('the row rendered', () => {
    expect(buttons.length === 3, ['the row rendered', String(buttons.length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a click on the open instance is placed and selects', () => {
    open('0.2');
    const msg = clickOn(buttons[1]);
    expect(msg?.path === ROOT_PATH, ['a click on the open instance is placed', JSON.stringify(msg)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(msg?.outside === false, ['and is not read as landing outside it', JSON.stringify(msg)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(actionFor(msg) === 'inner', ['so the click selects rather than closes', actionFor(msg)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the instance with a marker pair is placed too', () => {
    open('0.1');
    const msg = clickOn(buttons[0]);
    expect(msg?.path === ROOT_PATH, ['the instance with a marker pair is placed too', JSON.stringify(msg)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(actionFor(msg, '0.1') === 'inner', ['and selects', actionFor(msg, '0.1')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    open('0.2');
  });

  test('a click on another copy leaves the component', () => {
    const msg = clickOn(buttons[2]);
    expect(actionFor(msg) === 'close', ['a click on another copy leaves the component', JSON.stringify(msg)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('every instance still carries the component path', () => {
    expect(buttons.every((b) => (b.getAttribute('data-atom-path') || '').split(' ').includes(ROOT_PATH)), ['every instance still carries the component\'s own path', buttons.map((b) => b.getAttribute('data-atom-path')).join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('collector tags are withdrawn when the region moves', () => {
    const row = document.querySelector('.row');
    const OTHER = `${SCOPE}9`;
    const wrap = (el: Element) => {
      el.parentNode!.insertBefore(document.createComment(`atom-start:${OTHER}`), el);
      el.parentNode!.insertBefore(document.createComment(`atom-end:${OTHER}`), el.nextSibling);
      document.dispatchEvent(new CustomEvent('atom:morphed'));
    };
    const first = document.createElement('span');
    first.textContent = 'first';
    const second = document.createElement('span');
    second.textContent = 'second';
    row!.append(first, second);

    wrap(first);
    expect((first.getAttribute('data-atom-path') || '').includes(OTHER), ['a node inside a region is tagged for it', String(first.getAttribute('data-atom-path'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    wrap(second);
    expect(!(first.getAttribute('data-atom-path') || '').includes(OTHER), ['and loses the tag once the region holds something else', String(first.getAttribute('data-atom-path'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((second.getAttribute('data-atom-path') || '').includes(OTHER), ['which the node it moved to now carries', String(second.getAttribute('data-atom-path'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(buttons.every((b) => (b.getAttribute('data-atom-path') || '').split(' ').includes(ROOT_PATH)), ['while the markup\'s own tags are left alone', buttons.map((b) => b.getAttribute('data-atom-path')).join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
