// The panel holds still while a popup is open.
// Ported from test/popup-scroll.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import usePopupOpen from '../src/ui/usePopupOpen.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

const Panel = () => {
  const host = React.useRef<HTMLDivElement>(null);
  const open = usePopupOpen(host);
  return React.createElement(
    'div',
    { ref: host, className: `style-panel-host ${open ? 'is-locked' : ''}` },
    React.createElement('div', { className: 'embed-editor_root' }, 'panel')
  );
};

describe('popup-scroll — panel locked while a popup is open', () => {
  let rootEl: HTMLDivElement;
  let reactRoot: ReturnType<typeof createRoot>;

  beforeAll(async () => {
    rootEl = document.createElement('div');
    document.body.appendChild(rootEl);
    reactRoot = createRoot(rootEl);
    await act(async () => { reactRoot.render(React.createElement(Panel)); });
  });

  afterAll(async () => {
    await act(async () => { reactRoot.unmount(); });
    rootEl.remove();
  });

  const host = () => rootEl.querySelector('.style-panel-host') as HTMLElement;
  const locked = () => host().className.includes('is-locked');
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

  const put = async (where: Element | null, html: string) => {
    const node = document.createElement('div');
    node.innerHTML = html;
    const el = node.firstElementChild!;
    (where ?? document.body).appendChild(el);
    await settle();
    return el;
  };

  test('nothing open, nothing locked', () => {
    check('nothing open, nothing locked', !locked());
  });

  test('a colour picker locks the panel', async () => {
    const picker = await put(document.body, '<div role="dialog" aria-label="Color picker"></div>');
    check('a colour picker locks the panel', locked());
    picker.remove();
    await settle();
    check('and closing it lets go', !locked());
  });

  test('a dialog nested in a backdrop counts', async () => {
    const backdrop = await put(
      document.body,
      '<div class="embed-editor_bg-modal-backdrop"><div role="dialog"></div></div>'
    );
    check('a dialog nested in a backdrop counts too', locked());
    backdrop.remove();
    await settle();
    check('and unlocks with it', !locked());
  });

  test('a menu inside the panel locks it', async () => {
    const inline = await put(
      rootEl.querySelector('.embed-editor_root'),
      '<div role="menu"></div>'
    );
    check('a menu inside the panel locks it', locked());
    inline.remove();
    await settle();
    check('and closing that one unlocks', !locked());
  });

  test('a listbox locks too', async () => {
    const list = await put(document.body, '<div role="listbox"></div>');
    check('so does a listbox', locked());
    list.remove();
    await settle();
  });

  test('a hover tooltip does not lock', async () => {
    const tip = await put(document.body, '<div role="tooltip">Grid lays out…</div>');
    check('a hover tooltip does not lock anything', !locked());
    tip.remove();
    await settle();
  });

  test('nor does an ordinary control', async () => {
    const group = await put(
      rootEl.querySelector('.embed-editor_root'),
      '<div role="group"><button role="radio">Block</button></div>'
    );
    check('nor does an ordinary control', !locked());
    group.remove();
    await settle();
  });

  test('two popups at once, then closed one by one', async () => {
    const first = await put(document.body, '<div role="menu"></div>');
    const second = await put(document.body, '<div role="dialog"></div>');
    check('two popups still lock', locked());
    first.remove();
    await settle();
    check('and closing one of them does not unlock while the other is up', locked());
    second.remove();
    await settle();
    check('only the last one to close unlocks', !locked());
  });

  describe('CSS and source checks', () => {
    test('the locked panel stops scrolling', () => {
      const css = fs.readFileSync(path.join(ROOT, 'src', 'styles.css'), 'utf8');
      check(
        'the locked panel stops scrolling',
        /\.style-panel-host\.is-locked > \* \{ overflow-y: hidden; \}/.test(css)
      );
      check(
        'and its gutter is reserved, so losing the bar costs no layout',
        /scrollbar-gutter:\s*stable/.test(css)
      );
    });

    test('the panel asks and wears the answer', () => {
      const panel = fs.readFileSync(path.join(ROOT, 'src', 'panels', 'StylePanel.jsx'), 'utf8');
      check('the panel asks', /usePopupOpen\(hostRef\)/.test(panel));
      check('and wears the answer', /popupOpen \? 'is-locked' : ''/.test(panel));
    });
  });
});
