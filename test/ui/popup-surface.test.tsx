// @vitest-environment jsdom
// The shared popup surface, through its props (#342): one skin class, consumer classes and
// style pass through.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { test, expect } from 'vitest';
import PopupSurface from '../../electron-renderer/primitives/ui/PopupSurface.tsx';

test('renders children in the popup-surface skin, keeping the consumer class, style and ref', async () => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const ref = React.createRef<HTMLDivElement>();
  await act(async () => {
    root.render(<PopupSurface ref={ref} role="menu" className="bind-menu" style={{ left: 5 }}>hi</PopupSurface>);
  });
  const rawEl = host.firstElementChild;
  if (!(rawEl instanceof HTMLElement)) throw new Error('expected HTMLElement');
  const el = rawEl;
  expect(el.className).toBe('popup-surface bind-menu');
  expect(el.getAttribute('role')).toBe('menu');
  expect(el.style.left).toBe('5px');
  expect(el.textContent).toBe('hi');
  expect(ref.current).toBe(el);
  await act(async () => { root.unmount(); });
  host.remove();
});
