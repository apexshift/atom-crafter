// @vitest-environment node
// Registry validation (#147) — every rule against a fixture registry, so that
// the failure messages are tested rather than only observed, plus the one test
// that runs it over the real registry. That last one is the guard: from here,
// adding an entry that collides with another fails the build.
//
// Nothing here counts commands or categories.

import { describe, expect, test } from 'vitest';
import { SHORTCUTS } from '../../shared/shortcuts/registry.ts';
import { validateRegistry, type RegistryCommand } from '../../electron-renderer/app/shortcuts/validateRegistry';

/** A fixture command — only the fields a test is making a point about. */
function command(
  fields: Partial<RegistryCommand> & Pick<RegistryCommand, 'id' | 'keys'>
): RegistryCommand {
  return {
    label: fields.id,
    description: 'A fixture command.',
    category: 'editing',
    ...fields,
  };
}

const kinds = (registry: RegistryCommand[]) => validateRegistry(registry).map((p) => p.kind);

describe('collisions', () => {
  test('a pair sharing a combination with intersecting scopes is reported', () => {
    const problems = validateRegistry([
      command({ id: 'duplicateElement', keys: ['CmdOrCtrl+D'], scope: ['!cms', 'not-in-text-field'] }),
      command({ id: 'showDiff', keys: ['CmdOrCtrl+D'], scope: ['not-in-text-field'] }),
    ]);

    expect(problems).toHaveLength(1);
    expect(problems[0].kind).toBe('collision');
    expect(problems[0].ids).toEqual(['duplicateElement', 'showDiff']);
  });

  test('a pair contradicting on one term is not reported', () => {
    // The three Escape commands are separated this way and must stay legal.
    expect(
      kinds([
        command({ id: 'exitPreview', keys: ['Escape'], scope: ['preview', '!modal'] }),
        command({
          id: 'exitCodeFullscreen',
          keys: ['Escape'],
          scope: ['code-fullscreen', '!preview', '!modal'],
        }),
      ])
    ).toEqual([]);
  });

  test('a term only one of the pair states does not separate them', () => {
    // A condition the other command does not care about still leaves a state
    // satisfying both, which is all a collision needs.
    expect(
      kinds([
        command({ id: 'first', keys: ['CmdOrCtrl+K'], scope: ['drilled-in'] }),
        command({ id: 'second', keys: ['CmdOrCtrl+K'], scope: ['not-in-code-editor'] }),
      ])
    ).toEqual(['collision']);
  });

  test('a pair colliding only once CmdOrCtrl is expanded for a non-Mac platform is reported', () => {
    const problems = validateRegistry([
      command({ id: 'commandPalette', keys: ['CmdOrCtrl+K'] }),
      command({ id: 'clearTerminal', keys: ['Ctrl+K'] }),
    ]);

    expect(problems).toHaveLength(1);
    expect(problems[0].kind).toBe('collision');
    expect(problems[0].message).toContain('Windows and Linux');
    expect(problems[0].message).toContain('Ctrl+K');
  });

  test('a pair colliding only on macOS is reported against macOS', () => {
    const problems = validateRegistry([
      command({ id: 'commandPalette', keys: ['CmdOrCtrl+K'] }),
      command({ id: 'clearTerminal', keys: ['Cmd+K'] }),
    ]);

    expect(problems).toHaveLength(1);
    expect(problems[0].message).toContain('macOS');
  });

  test('a pair colliding on both platforms is reported once', () => {
    expect(
      kinds([
        command({ id: 'undo', keys: ['CmdOrCtrl+Z'] }),
        command({ id: 'stepBack', keys: ['CmdOrCtrl+Z'] }),
      ])
    ).toEqual(['collision']);
  });

  test('modifier order does not affect the verdict', () => {
    expect(
      kinds([
        command({ id: 'redo', keys: ['Shift+CmdOrCtrl+Z'] }),
        command({ id: 'replay', keys: ['CmdOrCtrl+Shift+Z'] }),
      ])
    ).toEqual(['collision']);

    // And the same pair, written the same way round, is the same one verdict.
    expect(
      kinds([
        command({ id: 'redo', keys: ['CmdOrCtrl+Shift+Z'] }),
        command({ id: 'replay', keys: ['Shift+CmdOrCtrl+Z'] }),
      ])
    ).toEqual(['collision']);
  });

  test("a menu command's empty scope collides with any renderer command on the same combination", () => {
    // The native menu consumes the key before the DOM sees it, under every
    // condition — so the renderer command is simply dead, which is the silent
    // kind of collision this check exists for.
    const problems = validateRegistry([
      command({ id: 'copy', keys: ['CmdOrCtrl+C'] }),
      command({
        id: 'copySelected',
        keys: ['CmdOrCtrl+C'],
        scope: ['!cms', 'not-in-text-field', 'not-in-code-editor'],
      }),
    ]);

    expect(problems.map((p) => p.kind)).toEqual(['collision']);
    expect(problems[0].message).toContain('!cms, not-in-text-field, not-in-code-editor');
  });

  test('two unscoped commands collide everywhere, and the message says so', () => {
    const problems = validateRegistry([
      command({ id: 'openProject', keys: ['CmdOrCtrl+O'] }),
      command({ id: 'openRecent', keys: ['CmdOrCtrl+O'] }),
    ]);

    expect(problems[0].message).toContain('under every condition');
  });

  test('devOnly does not excuse a collision', () => {
    // `devOnly` is a visibility flag, never a scope one: ⌘R is reserved in
    // production too.
    expect(
      kinds([
        command({ id: 'reloadAllCode', keys: ['CmdOrCtrl+R'], devOnly: true }),
        command({ id: 'refreshPreview', keys: ['CmdOrCtrl+R'], scope: ['not-in-text-field'] }),
      ])
    ).toEqual(['collision']);
  });

  test("one command's own two bindings landing on a combination is not a collision", () => {
    // The bindings of one command are interchangeable, so this is redundancy
    // rather than a collision.
    expect(kinds([command({ id: 'toggleTerminal', keys: ['CmdOrCtrl+J', 'Cmd+J'] })])).toEqual([]);
  });
});

describe('the collision message', () => {
  const [problem] = validateRegistry([
    command({
      id: 'duplicateElement',
      label: 'Duplicate Element',
      keys: ['CmdOrCtrl+D'],
      scope: ['!cms', 'not-in-text-field'],
    }),
    command({
      id: 'toggleDiffPanel',
      label: 'Toggle Diff Panel',
      keys: ['Cmd+D'],
      scope: ['not-in-text-field', '!modal'],
    }),
  ]);

  test('names both commands, by id and by label', () => {
    expect(problem.message).toContain('duplicateElement');
    expect(problem.message).toContain('Duplicate Element');
    expect(problem.message).toContain('toggleDiffPanel');
    expect(problem.message).toContain('Toggle Diff Panel');
  });

  test('names both accelerators raw and normalised', () => {
    expect(problem.message).toContain('CmdOrCtrl+D → Cmd+D');
    expect(problem.message).toContain('Cmd+D → Cmd+D');
  });

  test('names the terms under which both hear the key', () => {
    expect(problem.message).toContain('!cms, not-in-text-field, !modal');
  });

  test('states both legal resolutions', () => {
    expect(problem.message).toContain('separate the scopes');
    expect(problem.message).toContain('merge the pair into the one command it always was');
  });
});

describe('accelerator notation (ADR-0004)', () => {
  test('an Alt accelerator with no physical-key answer is rejected', () => {
    // Option produces a character, so an Alt binding is matched on `e.code` —
    // and `Alt+Enter` has no code to be matched against.
    const problems = validateRegistry([command({ id: 'openInline', keys: ['Alt+Enter'] })]);
    expect(problems.map((p) => p.kind)).toEqual(['alt-without-physical-key']);
    expect(problems[0].message).toContain('e.code');
  });

  test('an Alt accelerator on a letter or a digit is accepted', () => {
    expect(kinds([command({ id: 'toggleCmsPanel', keys: ['Alt+C', 'Alt+1'] })])).toEqual([]);
  });

  test('AltGr is held to the same rule as Alt — it produces a character too', () => {
    expect(kinds([command({ id: 'openInline', keys: ['AltGr+Enter'] })])).toEqual([
      'alt-without-physical-key',
    ]);
    expect(kinds([command({ id: 'toggleCmsPanel', keys: ['AltGr+C'] })])).toEqual([]);
  });

  test('Shift on a digit is rejected, because Shift rewrites e.key', () => {
    const problems = validateRegistry([command({ id: 'showFirstTab', keys: ['Shift+1'] })]);
    expect(problems.map((p) => p.kind)).toEqual(['shift-rewrites-key']);
    expect(problems[0].message).toContain('e.key');
  });

  test('Shift on a punctuation key is rejected too', () => {
    expect(kinds([command({ id: 'showShortcuts', keys: ['Shift+/'] })])).toEqual([
      'shift-rewrites-key',
    ]);
  });

  test('Shift on a letter or a named key is accepted, with any other modifier', () => {
    expect(
      kinds([
        command({ id: 'toggleComponentsPanel', keys: ['Shift+A'] }),
        command({ id: 'toggleCodeFullscreen', keys: ['CmdOrCtrl+Shift+Enter'] }),
        command({ id: 'closeProject', keys: ['Shift+CmdOrCtrl+W'] }),
      ])
    ).toEqual([]);
  });

  test('an accelerator that does not parse is reported, and not guessed at', () => {
    expect(
      kinds([
        command({ id: 'trailing', keys: ['CmdOrCtrl+'] }),
        command({ id: 'unknownModifier', keys: ['Hyper+Q'] }),
        command({ id: 'twoKeys', keys: ['A+B'] }),
        command({ id: 'empty', keys: [''] }),
      ])
    ).toEqual([
      'accelerator-unparseable',
      'accelerator-unparseable',
      'accelerator-unparseable',
      'accelerator-unparseable',
    ]);
  });

  test('a bare key, a named key and a punctuation key all parse', () => {
    expect(
      kinds([
        command({ id: 'showStylePanel', keys: ['S'] }),
        command({ id: 'showDesktopBreakpoint', keys: ['1'] }),
        command({ id: 'deleteElement', keys: ['Delete', 'Backspace'] }),
        command({ id: 'toggleTerminal', keys: ['Ctrl+`'] }),
      ])
    ).toEqual([]);
  });
});

describe('integrity', () => {
  test('a repeated id is reported', () => {
    const problems = validateRegistry([
      command({ id: 'undo', keys: ['CmdOrCtrl+Z'], scope: ['preview'] }),
      command({ id: 'undo', keys: ['CmdOrCtrl+U'], scope: ['!preview'] }),
    ]);

    expect(problems.map((p) => p.kind)).toEqual(['duplicate-id']);
    expect(problems[0].message).toContain('undo');
  });

  test('a command with no bindings at all is reported', () => {
    // A command is an action with at least one key binding, so an entry with
    // none is not one — and it would slip every other check, having no
    // accelerator to examine.
    const problems = validateRegistry([command({ id: 'commitChanges', keys: [] })]);

    expect(problems.map((p) => p.kind)).toEqual(['no-bindings']);
    expect(problems[0].message).toContain('commitChanges');
  });

  test('a category outside CATEGORIES is reported', () => {
    const problems = validateRegistry([
      command({ id: 'toggleCmsPanel', keys: ['Alt+C'], category: 'panels' }),
    ]);

    expect(problems.map((p) => p.kind)).toEqual(['unknown-category']);
    expect(problems[0].message).toContain('panels');
  });

  test('a scope term outside the closed vocabulary is reported', () => {
    const problems = validateRegistry([
      command({ id: 'clearTerminal', keys: ['CmdOrCtrl+K'], scope: ['not-in-terminal'] }),
    ]);

    expect(problems.map((p) => p.kind)).toEqual(['unknown-scope-term']);
    expect(problems[0].message).toContain('not-in-terminal');
  });

  test('a focus-context term carried positively is reported — that axis only subtracts', () => {
    // A binding that fires only inside a text field is an ambient convention
    // belonging to the widget, not a command.
    const problems = validateRegistry([
      command({ id: 'selectAllText', keys: ['CmdOrCtrl+A'], scope: ['!not-in-text-field'] }),
    ]);

    expect(problems.map((p) => p.kind)).toEqual(['scope-term-polarity']);
    expect(problems[0].message).toContain('widget-local');
  });

  test('both polarities of an app-mode term are accepted', () => {
    expect(
      kinds([
        command({ id: 'enterPreview', keys: ['CmdOrCtrl+1'], scope: ['!preview'] }),
        command({ id: 'exitPreview', keys: ['CmdOrCtrl+2'], scope: ['preview'] }),
      ])
    ).toEqual([]);
  });
});

describe('the real registry', () => {
  test('has no problems', () => {
    // The guard. The message is the deliverable, so the assertion is written to
    // print it rather than a diff of objects.
    expect(validateRegistry(SHORTCUTS).map((p) => p.message).join('\n\n')).toBe('');
  });
});
