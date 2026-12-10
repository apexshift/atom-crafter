// The panel holds still while a popup is open.
// Ported from test/popup-scroll.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import usePopupOpen from '../../electron-renderer/primitives/ui/usePopupOpen.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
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

  const host = () => rootEl.querySelector<HTMLElement>('.style-panel-host')!;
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
    expect(!locked(), 'nothing open, nothing locked').toBe(true);
  });

  test('a colour picker locks the panel', async () => {
    const picker = await put(document.body, '<div role="dialog" aria-label="Color picker"></div>');
    expect(locked(), 'a colour picker locks the panel').toBe(true);
    picker.remove();
    await settle();
    expect(!locked(), 'and closing it lets go').toBe(true);
  });

  test('a dialog nested in a backdrop counts', async () => {
    const backdrop = await put(
      document.body,
      '<div class="embed-editor_bg-modal-backdrop"><div role="dialog"></div></div>'
    );
    expect(locked(), 'a dialog nested in a backdrop counts too').toBe(true);
    backdrop.remove();
    await settle();
    expect(!locked(), 'and unlocks with it').toBe(true);
  });

  test('a menu inside the panel locks it', async () => {
    const inline = await put(
      rootEl.querySelector('.embed-editor_root'),
      '<div role="menu"></div>'
    );
    expect(locked(), 'a menu inside the panel locks it').toBe(true);
    inline.remove();
    await settle();
    expect(!locked(), 'and closing that one unlocks').toBe(true);
  });

  test('a listbox locks too', async () => {
    const list = await put(document.body, '<div role="listbox"></div>');
    expect(locked(), 'so does a listbox').toBe(true);
    list.remove();
    await settle();
  });

  test('a hover tooltip does not lock', async () => {
    const tip = await put(document.body, '<div role="tooltip">Grid lays out…</div>');
    expect(!locked(), 'a hover tooltip does not lock anything').toBe(true);
    tip.remove();
    await settle();
  });

  test('nor does an ordinary control', async () => {
    const group = await put(
      rootEl.querySelector('.embed-editor_root'),
      '<div role="group"><button role="radio">Block</button></div>'
    );
    expect(!locked(), 'nor does an ordinary control').toBe(true);
    group.remove();
    await settle();
  });

  test('two popups at once, then closed one by one', async () => {
    const first = await put(document.body, '<div role="menu"></div>');
    const second = await put(document.body, '<div role="dialog"></div>');
    expect(locked(), 'two popups still lock').toBe(true);
    first.remove();
    await settle();
    expect(locked(), 'and closing one of them does not unlock while the other is up').toBe(true);
    second.remove();
    await settle();
    expect(!locked(), 'only the last one to close unlocks').toBe(true);
  });

  describe('CSS and source checks', () => {
    test('the locked panel stops scrolling', () => {
      const css = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'app', 'styles.css'), 'utf8');
      // The lock rule moved with the panel's co-located CSS (#511).
      const panelCss = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'features', 'style-panel', 'StylePanel.css'), 'utf8');
      expect(/\.style-panel-host\.is-locked > \* \{\s*overflow-y: hidden;\s*\}/.test(panelCss), 'the locked panel stops scrolling').toBe(true);
      expect(/scrollbar-gutter:\s*stable/.test(css), 'and its gutter is reserved, so losing the bar costs no layout').toBe(true);
    });

    test('the panel asks and wears the answer', () => {
      const panel = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'features', 'style-panel', 'StylePanel.tsx'), 'utf8');
      expect(/usePopupOpen\(hostRef\)/.test(panel), 'the panel asks').toBe(true);
      expect(/popupOpen \? 'is-locked' : ''/.test(panel), 'and wears the answer').toBe(true);
    });
  });
});
