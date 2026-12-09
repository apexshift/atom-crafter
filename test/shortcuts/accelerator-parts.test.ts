// @vitest-environment node
// The accelerator formatter (#159): one function, one answer for how a key is
// written down, per platform.

import { describe, expect, test } from 'vitest';
import { acceleratorParts } from '../../electron-renderer/shortcuts/acceleratorParts';

describe('acceleratorParts — macOS', () => {
  test('CmdOrCtrl renders as ⌘', () => {
    expect(acceleratorParts('CmdOrCtrl+Z', 'darwin')).toEqual(['⌘', 'Z']);
  });

  test('Cmd renders as ⌘', () => {
    expect(acceleratorParts('Cmd+Z', 'darwin')).toEqual(['⌘', 'Z']);
  });

  test('Ctrl renders as ⌃', () => {
    expect(acceleratorParts('Ctrl+Z', 'darwin')).toEqual(['⌃', 'Z']);
  });

  test('Alt renders as ⌥', () => {
    expect(acceleratorParts('Alt+C', 'darwin')).toEqual(['⌥', 'C']);
  });

  test('Shift renders as ⇧', () => {
    expect(acceleratorParts('Shift+A', 'darwin')).toEqual(['⇧', 'A']);
  });

  test('modifier order: Ctrl before Alt before Shift before Cmd', () => {
    expect(acceleratorParts('Shift+CmdOrCtrl+Z', 'darwin')).toEqual(['⇧', '⌘', 'Z']);
    expect(acceleratorParts('CmdOrCtrl+Shift+Z', 'darwin')).toEqual(['⇧', '⌘', 'Z']);
    expect(acceleratorParts('Shift+Alt+CmdOrCtrl+X', 'darwin')).toEqual(['⌥', '⇧', '⌘', 'X']);
    expect(acceleratorParts('CmdOrCtrl+Alt+Shift+X', 'darwin')).toEqual(['⌥', '⇧', '⌘', 'X']);
  });

  test('letters render uppercase', () => {
    expect(acceleratorParts('CmdOrCtrl+O', 'darwin')).toEqual(['⌘', 'O']);
    expect(acceleratorParts('S', 'darwin')).toEqual(['S']);
  });

  test('digits render as-is', () => {
    expect(acceleratorParts('1', 'darwin')).toEqual(['1']);
    expect(acceleratorParts('4', 'darwin')).toEqual(['4']);
  });

  test('slash renders', () => {
    expect(acceleratorParts('CmdOrCtrl+/', 'darwin')).toEqual(['⌘', '/']);
  });

  test('punctuation: backslash passes through (toggleIdeMode)', () => {
    expect(acceleratorParts('CmdOrCtrl+\\', 'darwin')).toEqual(['⌘', '\\']);
  });

  test('named key: Return → ↩', () => {
    expect(acceleratorParts('CmdOrCtrl+Return', 'darwin')).toEqual(['⌘', '↩']);
  });

  test('named key: Enter → ↩', () => {
    expect(acceleratorParts('CmdOrCtrl+Enter', 'darwin')).toEqual(['⌘', '↩']);
  });

  test('named key: Backspace → ⌫', () => {
    expect(acceleratorParts('Backspace', 'darwin')).toEqual(['⌫']);
  });

  test('named key: Delete → ⌦', () => {
    expect(acceleratorParts('Delete', 'darwin')).toEqual(['⌦']);
  });

  test('named key: Escape → ⎋', () => {
    expect(acceleratorParts('Escape', 'darwin')).toEqual(['⎋']);
  });

  test('named key: Tab → ⇥', () => {
    expect(acceleratorParts('Tab', 'darwin')).toEqual(['⇥']);
  });

  test('named key: Space → Space', () => {
    expect(acceleratorParts('Space', 'darwin')).toEqual(['Space']);
  });

  test('named key: Up/Down/Left/Right → arrows', () => {
    expect(acceleratorParts('Up', 'darwin')).toEqual(['↑']);
    expect(acceleratorParts('Down', 'darwin')).toEqual(['↓']);
    expect(acceleratorParts('Left', 'darwin')).toEqual(['←']);
    expect(acceleratorParts('Right', 'darwin')).toEqual(['→']);
  });

  test('named key: function keys F1–F24 render verbatim', () => {
    expect(acceleratorParts('F1', 'darwin')).toEqual(['F1']);
    expect(acceleratorParts('F12', 'darwin')).toEqual(['F12']);
    expect(acceleratorParts('CmdOrCtrl+F1', 'darwin')).toEqual(['⌘', 'F1']);
  });

  test('backtick renders', () => {
    expect(acceleratorParts('Ctrl+`', 'darwin')).toEqual(['⌃', '`']);
  });
});

describe('acceleratorParts — Windows/Linux', () => {
  test('CmdOrCtrl renders as Ctrl', () => {
    expect(acceleratorParts('CmdOrCtrl+Z', 'win32')).toEqual(['Ctrl', 'Z']);
    expect(acceleratorParts('CmdOrCtrl+Z', 'linux')).toEqual(['Ctrl', 'Z']);
  });

  test('Ctrl renders as Ctrl', () => {
    expect(acceleratorParts('Ctrl+Z', 'win32')).toEqual(['Ctrl', 'Z']);
  });

  test('Alt renders as Alt', () => {
    expect(acceleratorParts('Alt+C', 'win32')).toEqual(['Alt', 'C']);
  });

  test('Shift renders as Shift', () => {
    expect(acceleratorParts('Shift+A', 'win32')).toEqual(['Shift', 'A']);
  });

  test('modifier order: Ctrl before Alt before Shift', () => {
    expect(acceleratorParts('Shift+CmdOrCtrl+Z', 'win32')).toEqual(['Ctrl', 'Shift', 'Z']);
    expect(acceleratorParts('CmdOrCtrl+Shift+Z', 'win32')).toEqual(['Ctrl', 'Shift', 'Z']);
    expect(acceleratorParts('Shift+Alt+CmdOrCtrl+X', 'win32')).toEqual(['Ctrl', 'Alt', 'Shift', 'X']);
  });

  test('named key: Return/Enter → Enter', () => {
    expect(acceleratorParts('CmdOrCtrl+Return', 'win32')).toEqual(['Ctrl', 'Enter']);
    expect(acceleratorParts('CmdOrCtrl+Enter', 'win32')).toEqual(['Ctrl', 'Enter']);
  });

  test('named key: Backspace → Backspace', () => {
    expect(acceleratorParts('Backspace', 'win32')).toEqual(['Backspace']);
  });

  test('named key: Delete → Del', () => {
    expect(acceleratorParts('Delete', 'win32')).toEqual(['Del']);
  });

  test('named key: Escape → Esc', () => {
    expect(acceleratorParts('Escape', 'win32')).toEqual(['Esc']);
  });

  test('named key: Tab → Tab', () => {
    expect(acceleratorParts('Tab', 'win32')).toEqual(['Tab']);
  });
});

describe('acceleratorParts — order normalisation', () => {
  test('Shift+CmdOrCtrl and CmdOrCtrl+Shift produce the same output', () => {
    const a = acceleratorParts('Shift+CmdOrCtrl+Z', 'darwin');
    const b = acceleratorParts('CmdOrCtrl+Shift+Z', 'darwin');
    expect(a).toEqual(b);
  });

  test('registry order CmdOrCtrl+Shift+A produces ⇧⌘A regardless of token order', () => {
    // registry writes CmdOrCtrl+Shift+A — display must be ⇧⌘A
    expect(acceleratorParts('CmdOrCtrl+Shift+A', 'darwin')).toEqual(['⇧', '⌘', 'A']);
  });
});

describe('acceleratorParts — error cases', () => {
  test('unrecognised token throws with the token name', () => {
    expect(() => acceleratorParts('CmdOrCtrl+Foo', 'darwin')).toThrow(/Foo/);
  });

  test('bare unrecognised token also throws', () => {
    expect(() => acceleratorParts('VolumeMute', 'darwin')).toThrow(/VolumeMute/);
  });

  test('Super throws on macOS — it is not a Mac modifier', () => {
    expect(() => acceleratorParts('Super+Z', 'darwin')).toThrow(/Super/);
  });
});
