// The press that closes a popover.
// Ported from test/popover-dismiss.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import LayerPopover from '../../electron-renderer/features/style-panel/LayerPopover.js';
type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent { if (typeof C !== 'function') throw new Error('expected component'); return C as LooseComponent; }const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

describe('popover-dismiss — the press that closes a popover', () => {
  let container: HTMLDivElement;
  let row: HTMLButtonElement;
  let events: HTMLButtonElement;
  let pressed: string[];
  let closes: number;
  let showing: boolean;
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    container = document.createElement('div');
    container.innerHTML = '<button id="row">Rotate: 0deg</button><button id="events">Auto</button>';
    document.body.appendChild(container);
    row = container.querySelector('#row')!;
    events = container.querySelector('#events')!;
    pressed = [];
    events.addEventListener('click', () => pressed.push('events'));
    row.addEventListener('click', () => pressed.push('row'));

    closes = 0;
    showing = false;
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    root.unmount();
    host.remove();
    container.remove();
  });

  const paint = () =>
    root.render(
      showing
        ? React.createElement(
            asLoose(LayerPopover),
            {
              anchorEl: row,
              ariaLabel: 'Transform',
              onClose: () => { closes += 1; showing = false; paint(); },
            },
            React.createElement('input', { id: 'inside', defaultValue: '0deg' })
          )
        : null
    );

  const open = async () =>
    act(async () => {
      showing = true;
      paint();
      await settle(10);
    });

  const pressAndClick = async (el: Element) => {
    await act(async () => {
      el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await settle(0);
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      await settle(0);
    });
  };

  test('pressing a control outside closes the editor and does not also press it', async () => {
    await open();
    expect(!!document.querySelector('#inside'), ['the editor is open', 'no popover'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    pressed.length = 0;
    await pressAndClick(events);
    expect(closes === 1, ['pressing a control outside closes the editor', `${closes} closes`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(pressed.length === 0, ['and does not also press that control', `pressed: ${pressed.join(', ')}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the press after that presses the control', async () => {
    await open();
    await pressAndClick(events);
    pressed.length = 0;
    await pressAndClick(events);
    expect(pressed.join(',') === 'events', ['the press after that presses the control', pressed.join(',')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('pressing the row it belongs to reaches the row', async () => {
    await open();
    closes = 0;
    pressed.length = 0;
    await pressAndClick(row);
    expect(pressed.join(',') === 'row', ['pressing the row it belongs to reaches the row', pressed.join(',')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a press inside the editor leaves it open', async () => {
    await open();
    closes = 0;
    const inside = document.querySelector('#inside')!;
    await act(async () => {
      inside.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await settle(0);
    });
    expect(closes === 0, ['a press inside the editor leaves it open', `${closes} closes`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a press with no click does not swallow a later one', async () => {
    await open();
    closes = 0;
    await act(async () => {
      events.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await settle(450);
    });
    pressed.length = 0;
    await act(async () => {
      events.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      await settle(0);
    });
    expect(pressed.join(',') === 'events', ['a press with no click does not swallow a later one', `pressed: ${pressed.join(', ')}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
