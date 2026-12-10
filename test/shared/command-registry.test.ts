// @vitest-environment node
// CommandRegistry (#518) — register/invoke/unknown-id behaviour.
//
// Tests operate on the registry's core contract only; Wave 1 wiring is not
// exercised here (that touches zustand stores whose localStorage dependency
// is not worth paying for a unit test of the core).

import { describe, expect, test, beforeEach } from 'vitest';
import {
  register,
  invoke,
  listCommands,
  getCommand,
  _reset,
} from '../../electron-renderer/app/shortcuts/commandRegistry.ts';
import { SHORTCUTS } from '../../shared/shortcuts/registry.ts';

beforeEach(() => _reset());

describe('register and invoke', () => {
  test('invoke calls the registered handler', () => {
    let called = false;
    register('gitCommit', () => { called = true; });
    invoke('gitCommit');
    expect(called).toBe(true);
  });

  test('the last registration wins', () => {
    const calls: string[] = [];
    register('gitCommit', () => calls.push('first'));
    register('gitCommit', () => calls.push('second'));
    invoke('gitCommit');
    expect(calls).toEqual(['second']);
  });

  test('invoke with no handler is a no-op', () => {
    expect(() => invoke('gitCommit')).not.toThrow();
  });
});

describe('unknown id', () => {
  test('invoke throws for an id not in SHORTCUTS', () => {
    expect(() => invoke('noSuchCommand')).toThrow(/noSuchCommand/);
  });

  test('error message identifies the bad id', () => {
    let message = '';
    try { invoke('commandPaletteTypo'); } catch (e) { message = e instanceof Error ? e.message : String(e); }
    expect(message).toContain('commandPaletteTypo');
  });
});

describe('listCommands', () => {
  test('returns the SHORTCUTS array', () => {
    expect(listCommands()).toBe(SHORTCUTS);
  });

  test('every entry carries the required schema fields', () => {
    for (const cmd of listCommands()) {
      expect(typeof cmd.id).toBe('string');
      expect(cmd.label).toBeTruthy();
      expect(cmd.keys.length).toBeGreaterThan(0);
      expect(cmd.category).toBeTruthy();
    }
  });
});

describe('getCommand', () => {
  test('returns the command for a known id', () => {
    const cmd = getCommand('gitCommit');
    expect(cmd?.id).toBe('gitCommit');
    expect(cmd?.label).toBeTruthy();
  });

  test('returns undefined for an unknown id', () => {
    expect(getCommand('noSuchCommand')).toBeUndefined();
  });
});
