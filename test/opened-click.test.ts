// @vitest-environment jsdom
// Clicking the component you have open.
// Ported from test/opened-click.js

import { canvasClickAction } from '../src/canvasClick.js';
import { designHash, loadPreload } from './loadPreload.ts';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

const SCOPE = 'src/components/Button.astro|';
const ROOT_PATH = `${SCOPE}0.0.0`;
const marked = (p: string, html: string) => `<!--avb-s:${p}-->${html}<!--avb-e:${p}-->`;

const instance = (page: string, label: string) =>
  `<button data-avb-p="${ROOT_PATH} ${page}" class="button">${label}</button>`;

describe('opened-click — the tag the markup came with', () => {
  let sent: any[];
  let post: (data: any) => void;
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
    const NO_BOX = { x: 0, y: 0, width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 };
    const boxes = new WeakMap();
    let top = 0;
    (window.Element.prototype as any).getBoundingClientRect = function () {
      let b = boxes.get(this);
      if (!b) { const y = (top += 50); b = { x: 0, y, width: 120, height: 40, left: 0, top: y, right: 120, bottom: y + 40 }; boxes.set(this, b); }
      return b;
    };
    (window.Range.prototype as any).getBoundingClientRect = () => ({ ...NO_BOX });

    const loaded = loadPreload(window);
    sent = loaded.sent;
    post = loaded.post;
    await new Promise((r) => setTimeout(r, 60));

    buttons = [...document.querySelectorAll('button')];
  });

  const open = (focus: string, occ = 0) => {
    post({ type: 'avb:track', paths: [focus], scope: SCOPE, focus, focusOcc: occ });
  };

  const clickOn = (el: Element) => {
    sent.length = 0;
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    return sent.filter((m: any) => m.type === 'avb:click-node').pop();
  };

  const actionFor = (msg: any, focusPath = '0.2') =>
    msg ? (canvasClickAction({ path: msg.path, outside: !!msg.outside, focusPath, scope: SCOPE }) as any).kind : '(nothing reported)';

  test('the row rendered', () => {
    check('the row rendered', buttons.length === 3, String(buttons.length));
  });

  test('a click on the open instance is placed and selects', () => {
    open('0.2');
    const msg = clickOn(buttons[1]);
    check('a click on the open instance is placed', msg?.path === ROOT_PATH, JSON.stringify(msg));
    check('and is not read as landing outside it', msg?.outside === false, JSON.stringify(msg));
    check('so the click selects rather than closes', actionFor(msg) === 'inner', actionFor(msg));
  });

  test('the instance with a marker pair is placed too', () => {
    open('0.1');
    const msg = clickOn(buttons[0]);
    check('the instance with a marker pair is placed too', msg?.path === ROOT_PATH, JSON.stringify(msg));
    check('and selects', actionFor(msg, '0.1') === 'inner', actionFor(msg, '0.1'));
    open('0.2');
  });

  test('a click on another copy leaves the component', () => {
    const msg = clickOn(buttons[2]);
    check('a click on another copy leaves the component', actionFor(msg) === 'close', JSON.stringify(msg));
  });

  test('every instance still carries the component path', () => {
    check('every instance still carries the component\'s own path', buttons.every((b) => (b.getAttribute('data-avb-p') || '').split(' ').includes(ROOT_PATH)), buttons.map((b) => b.getAttribute('data-avb-p')).join(' | '));
  });

  test('collector tags are withdrawn when the region moves', () => {
    const row = document.querySelector('.row');
    const OTHER = `${SCOPE}9`;
    const wrap = (el: Element) => {
      el.parentNode!.insertBefore(document.createComment(`avb-s:${OTHER}`), el);
      el.parentNode!.insertBefore(document.createComment(`avb-e:${OTHER}`), el.nextSibling);
      document.dispatchEvent(new CustomEvent('avb:morphed'));
    };
    const first = document.createElement('span');
    first.textContent = 'first';
    const second = document.createElement('span');
    second.textContent = 'second';
    row!.append(first, second);

    wrap(first);
    check('a node inside a region is tagged for it', (first.getAttribute('data-avb-p') || '').includes(OTHER), String(first.getAttribute('data-avb-p')));

    wrap(second);
    check('and loses the tag once the region holds something else', !(first.getAttribute('data-avb-p') || '').includes(OTHER), String(first.getAttribute('data-avb-p')));
    check('which the node it moved to now carries', (second.getAttribute('data-avb-p') || '').includes(OTHER), String(second.getAttribute('data-avb-p')));
    check('while the markup\'s own tags are left alone', buttons.every((b) => (b.getAttribute('data-avb-p') || '').split(' ').includes(ROOT_PATH)), buttons.map((b) => b.getAttribute('data-avb-p')).join(' | '));
  });
});
