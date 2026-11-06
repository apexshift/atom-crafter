// @vitest-environment jsdom
// The canvas preload is a key relay: every keydown that is not into a text
// field is carried out as avb:keydown, with the physical key and all four
// modifier flags, so the app can replay it through its own listeners.

import fs from 'fs';
import { designHash, iframeWindow, loadPreload, CANVAS_ENGINE, type CanvasMessage } from './loadPreload.ts';

function getKeyboardEventCtor(win: Window): typeof KeyboardEvent {
  const ctor: unknown = Reflect.get(win, 'KeyboardEvent');
  if (typeof ctor === 'function') return ctor as typeof KeyboardEvent;
  return KeyboardEvent;
}

function fire(win: Window, init: KeyboardEventInit) {
  const KE = getKeyboardEventCtor(win);
  const e = new KE('keydown', { bubbles: true, cancelable: true, ...init });
  win.dispatchEvent(e);
  return e;
}

describe('canvas-key-relay', () => {
  let sent: CanvasMessage[];

  beforeAll(() => {
    designHash();
    const loaded = loadPreload(window);
    sent = loaded.sent;
  });

  beforeEach(() => {
    sent.length = 0;
  });

  test('a bare key is relayed as avb:keydown with key, code, and all four modifier flags', () => {
    fire(window, { key: 'ArrowDown', code: 'ArrowDown' });
    expect(sent.filter((m) => m.type === 'avb:keydown')).toHaveLength(1);
    expect(sent.find((m) => m.type === 'avb:keydown')).toMatchObject({
      type: 'avb:keydown',
      key: 'ArrowDown',
      code: 'ArrowDown',
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
    });
  });

  test('a bare key suppresses page scrolling', () => {
    const e = fire(window, { key: 'ArrowDown', code: 'ArrowDown' });
    expect(e.defaultPrevented).toBe(true);
  });

  test('a modifier combination is relayed without suppressing browser handling', () => {
    const e = fire(window, { key: 'f', code: 'KeyF', metaKey: true });
    expect(sent.filter((m) => m.type === 'avb:keydown')).toHaveLength(1);
    expect(sent.find((m) => m.type === 'avb:keydown')).toMatchObject({
      type: 'avb:keydown',
      key: 'f',
      code: 'KeyF',
      metaKey: true,
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
    });
    expect(e.defaultPrevented).toBe(false);
  });

  test('an Alt key carries its physical key (code) so Alt-bound accelerators resolve', () => {
    fire(window, { key: '√', code: 'KeyV', altKey: true });
    const msg = sent.find((m) => m.type === 'avb:keydown');
    expect(msg).toBeDefined();
    if (!msg) throw new Error('msg not found');
    expect(msg.code).toBe('KeyV');
    expect(msg.altKey).toBe(true);
    expect(msg.key).toBe('√');
  });

  test('a keypress inside an input is not relayed', () => {
    const input = document.createElement('input');
    document.body.appendChild(input);
    const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'a', code: 'KeyA' });
    input.dispatchEvent(e);
    expect(sent.filter((m) => m.type === 'avb:keydown')).toHaveLength(0);
    input.remove();
  });

  test('a keypress inside a textarea is not relayed', () => {
    const ta = document.createElement('textarea');
    document.body.appendChild(ta);
    const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'a', code: 'KeyA' });
    ta.dispatchEvent(e);
    expect(sent.filter((m) => m.type === 'avb:keydown')).toHaveLength(0);
    ta.remove();
  });

  test('the relay does not run in an interactive preview frame', () => {
    const win = iframeWindow('<body></body>', 'http://localhost:4321/');
    const preview = loadPreload(win);
    const KE = getKeyboardEventCtor(win);
    const e = new KE('keydown', { bubbles: true, cancelable: true, key: 'ArrowDown', code: 'ArrowDown' });
    win.dispatchEvent(e);
    expect(preview.sent.filter((m) => m.type === 'avb:keydown')).toHaveLength(0);
    preview.restore();
  });

  test('source: no command name and no accelerator literal in the relay', () => {
    const source = fs.readFileSync(CANVAS_ENGINE, 'utf8');
    expect(source).not.toMatch(/avb:shortcut/);
    expect(source).not.toMatch(/name:\s*['"]insert['"]/);
    expect(source).not.toMatch(/name:\s*['"]arrow['"]/);
    expect(source).not.toMatch(/name:\s*['"]key['"]/);
  });

  test('source: one message shape carries key, code, and the four modifier flags', () => {
    const source = fs.readFileSync(CANVAS_ENGINE, 'utf8');
    expect(source).toMatch(/type:\s*['"]avb:keydown['"]/);
    expect(source).toMatch(/code:\s*e\.code/);
    expect(source).toMatch(/metaKey:\s*e\.metaKey/);
    expect(source).toMatch(/ctrlKey:\s*e\.ctrlKey/);
    expect(source).toMatch(/altKey:\s*e\.altKey/);
    expect(source).toMatch(/shiftKey:\s*e\.shiftKey/);
  });

  test('source: the focus-context predicate carries a comment naming the module it mirrors', () => {
    const source = fs.readFileSync(CANVAS_ENGINE, 'utf8');
    expect(source).toMatch(/focus-context/);
  });

  test('source: all three key listeners carry their key-relay markers', () => {
    const source = fs.readFileSync(CANVAS_ENGINE, 'utf8');
    const markers = (source.match(/\/\/ key-relay:/g) || []).length;
    expect(markers).toBeGreaterThanOrEqual(3);
  });
});
