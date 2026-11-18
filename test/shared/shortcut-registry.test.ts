// @vitest-environment node
// The shortcut registry's module surface (#147) — what the menu, the matcher
// and the shortcuts panel are entitled to ask it for.
//
// Nothing here counts commands or categories. Membership is still moving:
// `showShortcuts` arrives with the shortcuts panel and #131 may mint more, and
// adding a command should never be a test edit.

import { describe, expect, test } from 'vitest';
import {
  BY_ID,
  CATEGORIES,
  SHORTCUTS,
  acceleratorFor,
} from '../../shared/shortcuts/registry.ts';

describe('the shortcut registry', () => {
  test('every command carries the whole schema', () => {
    expect(SHORTCUTS.length).toBeGreaterThan(0);
    for (const command of SHORTCUTS) {
      expect(typeof command.id, command.id).toBe('string');
      expect(command.label, command.id).toBeTruthy();
      expect(command.description, command.id).toBeTruthy();
      expect(command.keys.length, command.id).toBeGreaterThan(0);
      expect(command.category, command.id).toBeTruthy();
    }
  });

  test('the categories are a list of ids and labels, each id used once', () => {
    const ids = CATEGORIES.map((category) => category.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const category of CATEGORIES) expect(category.label).toBeTruthy();
  });

  test('BY_ID resolves every command by its own id', () => {
    for (const command of SHORTCUTS) expect(BY_ID[command.id]).toBe(command);
  });

  test('acceleratorFor answers with the primary binding', () => {
    // Redo's two bindings are interchangeable; `keys[0]` is the one the native
    // menu and the shortcut tooltip show.
    expect(acceleratorFor('redo')).toBe('Shift+CmdOrCtrl+Z');
    for (const command of SHORTCUTS) expect(acceleratorFor(command.id)).toBe(command.keys[0]);
  });

  test('acceleratorFor throws on an unknown id rather than answering undefined', () => {
    // Every caller is building a menu item or a tooltip out of the answer, so a
    // typo should fail where it is written rather than render an accelerator-less
    // menu item nobody notices.
    expect(() => acceleratorFor('toggleTermnal')).toThrow(/toggleTermnal/);
  });
});
