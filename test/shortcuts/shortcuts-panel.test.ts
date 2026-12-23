// @vitest-environment node
// The shortcuts panel filter + group logic (#160).
//
// Tests run against a fixture registry to prove grouping, empty-group, devOnly,
// and filtering rules without depending on real command membership that is still
// moving. The real registry is checked separately for structural sanity, but no
// test asserts how many commands or categories it contains.

import { describe, expect, test } from 'vitest';
import { filterShortcuts } from '../../electron-renderer/app/shortcuts/shortcutRows.ts';
import { SHORTCUTS, CATEGORIES } from '../../shared/shortcuts/registry.ts';
import { isRegistered, _reset } from '../../electron-renderer/app/shortcuts/commandRegistry.ts';
import { registerWaveOneHandlers } from '../../electron-renderer/app/shortcuts/waveOneHandlers.ts';

// ---------------------------------------------------------------------------
// Fixture registry — a small, stable set designed to exercise every rule.
// ---------------------------------------------------------------------------

const FIXTURE_CATEGORIES = [
  { id: 'editing', label: 'Editing' },
  { id: 'docks', label: 'Docks' },
  { id: 'developer', label: 'Developer' },
  { id: 'empty', label: 'Empty Category' },
] as const;

const FIXTURE_COMMANDS = [
  {
    id: 'undo',
    label: 'Undo',
    description: 'Undo the last change.',
    keys: ['CmdOrCtrl+Z'],
    category: 'editing',
  },
  {
    id: 'redo',
    label: 'Redo',
    description: 'Redo the last change.',
    keys: ['Shift+CmdOrCtrl+Z', 'CmdOrCtrl+Y'],
    category: 'editing',
  },
  {
    id: 'toggleTerminal',
    label: 'Toggle Terminal',
    description: 'Show or hide the terminal dock.',
    keys: ['CmdOrCtrl+J'],
    category: 'docks',
  },
  {
    id: 'devOnly',
    label: 'Dev Command',
    description: 'Only visible in dev builds.',
    keys: ['CmdOrCtrl+R'],
    category: 'developer',
    devOnly: true,
  },
] as const;

// ---------------------------------------------------------------------------
// Helpers.
// ---------------------------------------------------------------------------

const ids = (groups: ReturnType<typeof filterShortcuts>): string[] =>
  groups.flatMap((g) => g.commands.map((c) => c.id));

const headers = (groups: ReturnType<typeof filterShortcuts>): string[] =>
  groups.map((g) => g.label);

// ---------------------------------------------------------------------------
// Grouping.
// ---------------------------------------------------------------------------

describe('shortcuts panel — grouping', () => {
  test('commands appear under the correct category, in CATEGORIES order', () => {
    // isDev=true so the devOnly developer command is visible
    const groups = filterShortcuts(FIXTURE_COMMANDS, FIXTURE_CATEGORIES, '', true);
    expect(headers(groups)).toEqual(['Editing', 'Docks', 'Developer']);
    expect(groups[0].commands.map((c) => c.id)).toEqual(['undo', 'redo']);
    expect(groups[1].commands.map((c) => c.id)).toEqual(['toggleTerminal']);
  });

  test('a category with no visible commands renders nothing — header included', () => {
    // The "empty" category has no fixture commands; it must not appear.
    const groups = filterShortcuts(FIXTURE_COMMANDS, FIXTURE_CATEGORIES, '', false);
    expect(headers(groups)).not.toContain('Empty Category');
  });
});

// ---------------------------------------------------------------------------
// devOnly.
// ---------------------------------------------------------------------------

describe('shortcuts panel — devOnly', () => {
  test('devOnly commands are hidden when isDev is false', () => {
    const groups = filterShortcuts(FIXTURE_COMMANDS, FIXTURE_CATEGORIES, '', false);
    expect(ids(groups)).not.toContain('devOnly');
  });

  test('devOnly commands are visible when isDev is true', () => {
    const groups = filterShortcuts(FIXTURE_COMMANDS, FIXTURE_CATEGORIES, '', true);
    expect(ids(groups)).toContain('devOnly');
  });

  test('the developer group disappears entirely when isDev is false', () => {
    const groups = filterShortcuts(FIXTURE_COMMANDS, FIXTURE_CATEGORIES, '', false);
    expect(headers(groups)).not.toContain('Developer');
  });
});

// ---------------------------------------------------------------------------
// Filtering.
// ---------------------------------------------------------------------------

describe('shortcuts panel — filtering', () => {
  test('matching on label', () => {
    const groups = filterShortcuts(FIXTURE_COMMANDS, FIXTURE_CATEGORIES, 'undo', false);
    expect(ids(groups)).toEqual(['undo']);
  });

  test('matching on description', () => {
    // "dock" is in "Show or hide the terminal dock."
    const groups = filterShortcuts(FIXTURE_COMMANDS, FIXTURE_CATEGORIES, 'dock', false);
    expect(ids(groups)).toContain('toggleTerminal');
  });

  test('matching on accelerator key token', () => {
    // "J" is a token in "CmdOrCtrl+J"
    const groups = filterShortcuts(FIXTURE_COMMANDS, FIXTURE_CATEGORIES, 'J', false);
    expect(ids(groups)).toEqual(['toggleTerminal']);
  });

  test('accelerator token matching is case-insensitive', () => {
    const lower = filterShortcuts(FIXTURE_COMMANDS, FIXTURE_CATEGORIES, 'j', false);
    const upper = filterShortcuts(FIXTURE_COMMANDS, FIXTURE_CATEGORIES, 'J', false);
    expect(ids(lower)).toEqual(ids(upper));
  });

  test('a command with multiple bindings is found via any token', () => {
    // redo has "CmdOrCtrl+Y" — "Y" should find it
    const groups = filterShortcuts(FIXTURE_COMMANDS, FIXTURE_CATEGORIES, 'Y', false);
    expect(ids(groups)).toContain('redo');
  });

  test('group header persists for a filtered row — the category appears', () => {
    // Filtering to just "undo" still shows the Editing header
    const groups = filterShortcuts(FIXTURE_COMMANDS, FIXTURE_CATEGORIES, 'undo', false);
    expect(headers(groups)).toContain('Editing');
  });

  test('a group whose commands are all filtered out renders nothing', () => {
    // "undo" matches only the Editing group; Docks should not appear
    const groups = filterShortcuts(FIXTURE_COMMANDS, FIXTURE_CATEGORIES, 'undo', false);
    expect(headers(groups)).not.toContain('Docks');
  });

  test('an empty query returns all visible commands', () => {
    const groups = filterShortcuts(FIXTURE_COMMANDS, FIXTURE_CATEGORIES, '', false);
    const withDev = filterShortcuts(FIXTURE_COMMANDS, FIXTURE_CATEGORIES, '', true);
    // Without dev: undo, redo, toggleTerminal
    expect(ids(groups)).toEqual(['undo', 'redo', 'toggleTerminal']);
    // With dev: same plus devOnly
    expect(ids(withDev)).toEqual(['undo', 'redo', 'toggleTerminal', 'devOnly']);
  });

  test('a query matching nothing returns no groups', () => {
    const groups = filterShortcuts(FIXTURE_COMMANDS, FIXTURE_CATEGORIES, 'zzzznotacommand', false);
    expect(groups).toHaveLength(0);
  });

  test('the list order is preserved — no reranking', () => {
    // "Z" matches both undo (CmdOrCtrl+Z) and redo (Shift+CmdOrCtrl+Z).
    // They must appear in their original order, undo before redo.
    const groups = filterShortcuts(FIXTURE_COMMANDS, FIXTURE_CATEGORIES, 'Z', false);
    expect(ids(groups)).toEqual(['undo', 'redo']);
  });

  test('whitespace-only query is treated as empty', () => {
    const empty = filterShortcuts(FIXTURE_COMMANDS, FIXTURE_CATEGORIES, '', false);
    const spaces = filterShortcuts(FIXTURE_COMMANDS, FIXTURE_CATEGORIES, '   ', false);
    expect(ids(spaces)).toEqual(ids(empty));
  });
});

// ---------------------------------------------------------------------------
// Real registry sanity check.
// ---------------------------------------------------------------------------

describe('shortcuts panel — real registry', () => {
  test('every SHORTCUTS command has a category listed in CATEGORIES', () => {
    const catIds = new Set(CATEGORIES.map((c: { id: string }) => c.id));
    for (const cmd of SHORTCUTS) {
      expect(catIds.has(cmd.category), `${cmd.id}: category "${cmd.category}" not in CATEGORIES`).toBe(true);
    }
  });

  test('showShortcuts is in the registry under the help category', () => {
    const cmd = SHORTCUTS.find((c: { id: string }) => c.id === 'showShortcuts');
    expect(cmd, 'showShortcuts must be in the registry').toBeTruthy();
    expect(cmd!.category).toBe('help');
    expect(cmd!.keys.length).toBeGreaterThan(0);
  });

  test('renameLabel is F2 in the structure category', () => {
    const cmd = SHORTCUTS.find((c: { id: string }) => c.id === 'renameLabel');
    expect(cmd, 'renameLabel must be in the registry').toBeTruthy();
    expect(cmd!.category).toBe('structure');
    expect(cmd!.keys).toEqual(['F2']);
  });

  test('hideElement is ⌘⇧H in the structure category', () => {
    const cmd = SHORTCUTS.find((c: { id: string }) => c.id === 'hideElement');
    expect(cmd, 'hideElement must be in the registry').toBeTruthy();
    expect(cmd!.category).toBe('structure');
    expect(cmd!.keys).toEqual(['CmdOrCtrl+Shift+H']);
  });

  test('structure move commands are ⌘⇧ arrows in the structure category', () => {
    const up = SHORTCUTS.find((c: { id: string }) => c.id === 'moveStructureUp');
    const down = SHORTCUTS.find((c: { id: string }) => c.id === 'moveStructureDown');
    const out = SHORTCUTS.find((c: { id: string }) => c.id === 'moveStructureOut');
    const inward = SHORTCUTS.find((c: { id: string }) => c.id === 'moveStructureIn');
    expect(up?.keys).toEqual(['CmdOrCtrl+Shift+Up']);
    expect(down?.keys).toEqual(['CmdOrCtrl+Shift+Down']);
    expect(out?.keys).toEqual(['CmdOrCtrl+Shift+Left']);
    expect(inward?.keys).toEqual(['CmdOrCtrl+Shift+Right']);
    expect(up?.category).toBe('structure');
  });

  test('wrapInDiv is ⌘⌥G in the structure category', () => {
    const cmd = SHORTCUTS.find((c: { id: string }) => c.id === 'wrapInDiv');
    expect(cmd, 'wrapInDiv must be in the registry').toBeTruthy();
    expect(cmd!.category).toBe('structure');
    expect(cmd!.keys).toEqual(['CmdOrCtrl+Alt+G']);
  });

  test('focusStructureSearch is ⌘F in the structure category', () => {
    const cmd = SHORTCUTS.find((c: { id: string }) => c.id === 'focusStructureSearch');
    expect(cmd, 'focusStructureSearch must be in the registry').toBeTruthy();
    expect(cmd!.category).toBe('structure');
    expect(cmd!.keys).toEqual(['CmdOrCtrl+F']);
    const insert = SHORTCUTS.find((c: { id: string }) => c.id === 'insert');
    expect(insert!.keys).toEqual(['CmdOrCtrl+E']);
  });

  test('filterShortcuts runs against the real registry without throwing', () => {
    expect(() => {
      filterShortcuts(SHORTCUTS, CATEGORIES, '', false);
      filterShortcuts(SHORTCUTS, CATEGORIES, 'terminal', false);
      filterShortcuts(SHORTCUTS, CATEGORIES, 'Z', false);
    }).not.toThrow();
  });

  test('the help group is non-empty in both dev and non-dev modes', () => {
    const groups = filterShortcuts(SHORTCUTS, CATEGORIES, '', false);
    const helpGroup = groups.find((g) => g.id === 'help');
    expect(helpGroup, 'help category must have at least one command').toBeTruthy();
    expect(helpGroup!.commands.length).toBeGreaterThan(0);
  });

  // Guard: focusSelectorField must remain visible in the shortcuts panel (#623).
  // Its absence would make the CMD+Enter workflow undiscoverable to new users.
  test('focusSelectorField appears in the Right Panel section (#623)', () => {
    const groups = filterShortcuts(SHORTCUTS, CATEGORIES, '', false);
    const rightPanel = groups.find((g) => g.id === 'rightPanel');
    expect(rightPanel, 'rightPanel category must have commands').toBeTruthy();
    const panelIds = rightPanel!.commands.map((c) => c.id);
    expect(panelIds).toContain('focusSelectorField');
  });

  test('focusSelectorField is found when searching "class" or "selector" (#623)', () => {
    const byClass = filterShortcuts(SHORTCUTS, CATEGORIES, 'class', false);
    const bySelector = filterShortcuts(SHORTCUTS, CATEGORIES, 'selector', false);
    const idsClass = byClass.flatMap((g) => g.commands.map((c) => c.id));
    const idsSelector = bySelector.flatMap((g) => g.commands.map((c) => c.id));
    expect(idsClass).toContain('focusSelectorField');
    expect(idsSelector).toContain('focusSelectorField');
  });

  // Guard: the CommandPalette (CMD+K) must be able to invoke focusSelectorField.
  // Without a registered handler, selecting the command in the palette is a
  // silent no-op — the shortcut exists but cannot be run palette-first (#623).
  test('focusSelectorField has a registered handler so the CommandPalette can invoke it (#623)', () => {
    _reset();
    registerWaveOneHandlers();
    expect(isRegistered('focusSelectorField')).toBe(true);
    _reset(); // leave the registry clean for other tests
  });
});
