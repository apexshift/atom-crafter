// The press that closes a popover.
// Ported from test/popover-dismiss.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import LayerPopover from '../src/style-panel/LayerPopover.js';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};
const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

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
            LayerPopover as any,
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
    check('the editor is open', !!document.querySelector('#inside'), 'no popover');
    pressed.length = 0;
    await pressAndClick(events);
    check('pressing a control outside closes the editor', closes === 1, `${closes} closes`);
    check('and does not also press that control', pressed.length === 0, `pressed: ${pressed.join(', ')}`);
  });

  test('the press after that presses the control', async () => {
    await open();
    await pressAndClick(events);
    pressed.length = 0;
    await pressAndClick(events);
    check('the press after that presses the control', pressed.join(',') === 'events', pressed.join(','));
  });

  test('pressing the row it belongs to reaches the row', async () => {
    await open();
    closes = 0;
    pressed.length = 0;
    await pressAndClick(row);
    check('pressing the row it belongs to reaches the row', pressed.join(',') === 'row', pressed.join(','));
  });

  test('a press inside the editor leaves it open', async () => {
    await open();
    closes = 0;
    const inside = document.querySelector('#inside')!;
    await act(async () => {
      inside.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await settle(0);
    });
    check('a press inside the editor leaves it open', closes === 0, `${closes} closes`);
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
    check(
      'a press with no click does not swallow a later one',
      pressed.join(',') === 'events',
      `pressed: ${pressed.join(', ')}`
    );
  });
});
