// @vitest-environment jsdom
// The one tooltip, through its props (#340). What renders and when it goes
// away — never where (coordinates are unobservable in jsdom).

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import Tooltip from '../../electron-renderer/primitives/ui/Tooltip.tsx';
import PropDocHint from '../../electron-renderer/primitives/ui/PropDocHint.tsx';
import {
  TOOLTIP_CONTENT_DELAY,
  TOOLTIP_CLOSE_DELAY,
  TOOLTIP_HINT_DELAY,
} from '../../electron-renderer/primitives/ui/tooltipTimings.ts';

const tip = () => document.querySelector('[role="tooltip"]');

describe('Tooltip', () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    vi.useFakeTimers();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(async () => {
    vi.useRealTimers();
    await act(async () => { root.unmount(); });
    host.remove();
  });

  const render = (node: React.ReactNode) => act(async () => { root.render(node); });
  const fire = (el: Element | Document | Window, type: string) =>
    act(async () => { el.dispatchEvent(new Event(type, { bubbles: true })); });
  const wait = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
  const btn = () => document.getElementById('btn')!;

  test('shows its content in the one skin after the shared default delay, and not before', async () => {
    await render(<Tooltip content="Hello"><button id="btn">x</button></Tooltip>);
    await fire(btn(), 'pointerenter');
    await wait(TOOLTIP_CONTENT_DELAY - 1);
    expect(tip()).toBeNull();
    await wait(1);
    expect(tip()?.textContent).toBe('Hello');
    expect(tip()?.className).toBe('tooltip');
  });

  test('an explicit delay is honoured', async () => {
    await render(<Tooltip content="Hi" delay={0}><button id="btn">x</button></Tooltip>);
    await fire(btn(), 'pointerenter');
    await wait(0);
    expect(tip()).not.toBeNull();
  });

  test('null content never renders a tooltip', async () => {
    await render(<Tooltip content={null} delay={0}><button id="btn">x</button></Tooltip>);
    await fire(btn(), 'pointerenter');
    await wait(10);
    expect(tip()).toBeNull();
  });

  test('leaving closes it after the close delay', async () => {
    await render(<Tooltip content="Hi" delay={{ open: 0, close: 100 }}><button id="btn">x</button></Tooltip>);
    await fire(btn(), 'pointerenter');
    await wait(0);
    await fire(btn(), 'pointerleave');
    await wait(100);
    expect(tip()).toBeNull();
  });

  test('with no delay given, leaving closes it after the shared close delay', async () => {
    await render(<Tooltip content="Hi"><button id="btn">x</button></Tooltip>);
    await fire(btn(), 'pointerenter');
    await wait(TOOLTIP_CONTENT_DELAY);
    await fire(btn(), 'pointerleave');
    await wait(TOOLTIP_CLOSE_DELAY - 1);
    expect(tip()).not.toBeNull();
    await wait(1);
    expect(tip()).toBeNull();
  });

  // A migrated tip (F2 #751): PropDocHint's "?" opens on the shared hint delay.
  test('PropDocHint opens on the shared hint delay, and not before', async () => {
    await render(<PropDocHint text="What this prop does" />);
    const icon = document.querySelector('.prop-tip-icon')!;
    await fire(icon, 'pointerenter');
    await wait(TOOLTIP_HINT_DELAY - 1);
    expect(tip()).toBeNull();
    await wait(1);
    expect(tip()?.textContent).toBe('What this prop does');
  });

  test('a press before the delay ends means no tooltip', async () => {
    await render(<Tooltip content="Hi"><button id="btn">x</button></Tooltip>);
    await fire(btn(), 'pointerenter');
    await fire(btn(), 'pointerdown');
    await wait(1000);
    expect(tip()).toBeNull();
  });

  test('a press while open dismisses it', async () => {
    await render(<Tooltip content="Hi" delay={0}><button id="btn">x</button></Tooltip>);
    await fire(btn(), 'pointerenter');
    await wait(0);
    await fire(btn(), 'pointerdown');
    expect(tip()).toBeNull();
  });

  test('Escape dismisses a focus-opened tooltip', async () => {
    await render(<Tooltip content="Hi" delay={0}><button id="btn">x</button></Tooltip>);
    await fire(btn(), 'focus');
    await wait(0);
    expect(tip()).not.toBeNull();
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(tip()).toBeNull();
  });

  test('a hover-opened tooltip drops when the pointer is over something else', async () => {
    await render(<><Tooltip content="Hi" delay={0}><button id="btn">x</button></Tooltip><i id="other" /></>);
    await fire(btn(), 'pointerenter');
    await wait(0);
    await fire(document.getElementById('other')!, 'pointermove');
    expect(tip()).toBeNull();
  });

  test('the focus that follows a mouse press does not reopen it', async () => {
    await render(<Tooltip content="Hi" delay={0}><button id="btn">x</button></Tooltip>);
    await fire(btn(), 'pointerenter');
    await wait(0);
    await fire(btn(), 'pointerdown');
    await fire(btn(), 'focus');
    await wait(10);
    expect(tip()).toBeNull();
  });

  test('focus opens it too, and onOpenChange reports the source', async () => {
    const seen: Array<[boolean, string]> = [];
    await render(
      <Tooltip content="Hi" delay={0} onOpenChange={(o, s) => seen.push([o, s])}><button id="btn">x</button></Tooltip>,
    );
    await fire(btn(), 'focus');
    await wait(0);
    expect(seen[0]).toEqual([true, 'focus']);
  });

  // Props-seam: side + align — coordinates are unobservable in jsdom so we
  // only verify each combination renders a tooltip without throwing.
  test.each([
    ['right',  'start'],
    ['right',  'center'],
    ['right',  'end'],
    ['left',   'start'],
    ['left',   'center'],
    ['left',   'end'],
    ['top',    'start'],
    ['top',    'center'],
    ['top',    'end'],
    ['bottom', 'start'],
    ['bottom', 'center'],
    ['bottom', 'end'],
  ] as const)('side=%s align=%s renders without error', async (side, align) => {
    await render(
      <Tooltip content="Hi" side={side} align={align} delay={0}>
        <button id="btn">x</button>
      </Tooltip>,
    );
    await fire(btn(), 'pointerenter');
    await wait(0);
    expect(tip()).not.toBeNull();
  });
});
