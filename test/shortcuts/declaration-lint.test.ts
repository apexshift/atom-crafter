// @vitest-environment node
// The declaration lint's scanner (#146) — every rule against fixture source
// text, never against the repo. Pointing it at the real trees is #149.

import { describe, expect, test } from 'vitest';
import { scanDeclarations } from '../../electron-renderer/app/shortcuts/declarationLint';

/** Fixture source — a file's worth of context around the registration under test. */
const src = (body: string) => `import { useEffect } from 'react';\n\n${body}\n`;

describe('declaration lint — app-wide listeners must declare their binding', () => {
  test('an unmarked keydown registration on window is reported', () => {
    const problems = scanDeclarations(
      'electron-renderer/primitives/ui/PanelRail.tsx',
      src(`window.addEventListener('keydown', onKey);`)
    );
    expect(problems).toHaveLength(1);
    expect(problems[0].kind).toBe('undeclared');
    expect(problems[0].path).toBe('electron-renderer/primitives/ui/PanelRail.tsx');
    expect(problems[0].line).toBe(3);
    expect(problems[0].message).toContain('global-shortcut');
    expect(problems[0].message).toContain('widget-local');
  });

  test('an unmarked keydown registration on document is reported', () => {
    const problems = scanDeclarations(
      'electron-renderer/panels/PropsPanel.jsx',
      src(`document.addEventListener('keydown', onKey, true);`)
    );
    expect(problems.map((p) => p.kind)).toEqual(['undeclared']);
  });

  test('each of the three markers, correctly used, is accepted', () => {
    const global = scanDeclarations(
      'electron-renderer/primitives/ui/PanelRail.tsx',
      src(`// global-shortcut: the rail's seven panel toggles are commands.\nwindow.addEventListener('keydown', onKey);`)
    );
    const widget = scanDeclarations(
      'electron-renderer/features/style-panel/components/ColorPicker.tsx',
      src(`// widget-local: Escape closes the open picker, an ambient convention.\ndocument.addEventListener('keydown', onKey, true);`)
    );
    const relay = scanDeclarations(
      'electron-main/preload.ts',
      src(`// key-relay: carries canvas keys out to the app, declaring no binding.\nwindow.addEventListener('keydown', forward, true);`)
    );
    expect([...global, ...widget, ...relay]).toEqual([]);
  });

  test('a marker with an empty reason is reported', () => {
    const problems = scanDeclarations(
      'electron-renderer/primitives/ui/PageSwitcher.tsx',
      src(`// widget-local:\ndocument.addEventListener('keydown', onKey);`)
    );
    expect(problems).toHaveLength(1);
    expect(problems[0].kind).toBe('reason-missing');
    expect(problems[0].message).toContain('widget-local');
  });

  test('a marker with a reason of only whitespace is reported', () => {
    const problems = scanDeclarations(
      'electron-renderer/primitives/ui/PageSwitcher.tsx',
      src(`// global-shortcut:   \nwindow.addEventListener('keydown', onKey);`)
    );
    expect(problems.map((p) => p.kind)).toEqual(['reason-missing']);
  });

  test('the marker word without a colon is a marker missing its reason', () => {
    const problems = scanDeclarations(
      'electron-renderer/primitives/ui/PageSwitcher.tsx',
      src(`// widget-local Escape closes the switcher.\ndocument.addEventListener('keydown', onKey);`)
    );
    expect(problems.map((p) => p.kind)).toEqual(['reason-missing']);
    expect(problems[0].message).toContain('// widget-local: <reason>');
  });

  test('a hyphenated word ending in a marker is not a marker', () => {
    const problems = scanDeclarations(
      'electron-renderer/primitives/ui/PageSwitcher.tsx',
      src(`// not-widget-local: something else entirely.\ndocument.addEventListener('keydown', onKey);`)
    );
    expect(problems.map((p) => p.kind)).toEqual(['undeclared']);
  });

  test('a key-relay marker outside electron-main is reported', () => {
    const problems = scanDeclarations(
      'electron-renderer/app/canvas/PreviewPane.tsx',
      src(`// key-relay: replays the canvas keys on our own document.\nwindow.addEventListener('keydown', onKey);`)
    );
    expect(problems).toHaveLength(1);
    expect(problems[0].kind).toBe('relay-outside-electron');
    expect(problems[0].message).toContain('electron-main/');
  });

  test('key-relay is the electron tree itself, not a nested electron directory', () => {
    const relay = `// key-relay: carries canvas keys out to the app, declaring no binding.\nwindow.addEventListener('keydown', forward, true);`;
    expect(scanDeclarations('./electron-main/preload.ts', src(relay))).toEqual([]);
    expect(scanDeclarations('electron-renderer/primitives/ui/electron-main/Frame.tsx', src(relay)).map((p) => p.kind)).toEqual([
      'relay-outside-electron',
    ]);
  });

  test('an element-bound registration is ignored', () => {
    const problems = scanDeclarations(
      'electron-renderer/features/terminal/TerminalPane.tsx',
      src(`host.addEventListener('keydown', onKeyDown, true);`)
    );
    expect(problems).toEqual([]);
  });

  test('a registration on another frame’s window or document is ignored', () => {
    const problems = scanDeclarations(
      'electron-renderer/app/canvas/PreviewPane.tsx',
      src(
        `frame.contentWindow.addEventListener('keydown', onKey);\n` +
          `frame.contentDocument.addEventListener('keydown', onKey);\n` +
          `win.document.addEventListener('keydown', onKey);`
      )
    );
    expect(problems).toEqual([]);
  });

  test('the app’s own document reached through window is app-wide', () => {
    const problems = scanDeclarations(
      'electron-renderer/app/App.tsx',
      src(`window.document.addEventListener('keydown', onKey);`)
    );
    expect(problems.map((p) => p.kind)).toEqual(['undeclared']);
  });

  test('an optional-chained registration is still a registration', () => {
    const problems = scanDeclarations(
      'electron-renderer/app/App.tsx',
      src(`window?.addEventListener('keydown', onKey);`)
    );
    expect(problems.map((p) => p.kind)).toEqual(['undeclared']);
  });

  test('a URL earlier on the line does not read as a comment', () => {
    const problems = scanDeclarations(
      'electron-renderer/app/App.tsx',
      src(`if (url.startsWith('https://')) window.addEventListener('keydown', onKey);`)
    );
    expect(problems.map((p) => p.kind)).toEqual(['undeclared']);
  });

  test('a comment between the paren and the event name does not hide it', () => {
    const source = src(
      `window.addEventListener(\n  // capture, so page handlers never fire first\n  'keydown',\n  onKey,\n  true\n);`
    );
    expect(scanDeclarations('electron-renderer/app/App.tsx', source).map((p) => p.kind)).toEqual(['undeclared']);
  });

  test('a custom event name is read, not mistaken for something unreadable', () => {
    const problems = scanDeclarations(
      'electron-main/preload.ts',
      src(`document.addEventListener('atom:morphed', () => collectRegions());`)
    );
    expect(problems).toEqual([]);
  });

  test('an EVENT.* protocol constant is readable and not a key listener', () => {
    const problems = scanDeclarations(
      'frame/outlines.ts',
      src(`document.addEventListener(EVENT.morphed, () => collectRegions());`)
    );
    expect(problems).toEqual([]);
  });

  test('an interpolated event name is reported', () => {
    const problems = scanDeclarations('electron-renderer/app/App.tsx', src('window.addEventListener(`key${up}`, onKey);'));
    expect(problems.map((p) => p.kind)).toEqual(['event-unreadable']);
  });

  test('an event name the census cannot read is reported, not skipped', () => {
    const problems = scanDeclarations(
      'electron-renderer/app/App.tsx',
      src(`window.addEventListener(EVENT, onKey);`)
    );
    expect(problems).toHaveLength(1);
    expect(problems[0].kind).toBe('event-unreadable');
    expect(problems[0].message).toContain('keydown');
  });

  test('an onKeyDown prop is ignored', () => {
    const problems = scanDeclarations(
      'electron-renderer/primitives/ui/RichContent.tsx',
      src(`return <input onKeyDown={(e) => onKey(e)} />;`)
    );
    expect(problems).toEqual([]);
  });

  test('a keyup registration is ignored', () => {
    const problems = scanDeclarations(
      'electron-renderer/features/style-panel/components/useScrub.ts',
      src(`window.addEventListener('keyup', sync);`)
    );
    expect(problems).toEqual([]);
  });

  test('removing a listener is not a registration', () => {
    const problems = scanDeclarations(
      'electron-renderer/primitives/ui/PanelRail.tsx',
      src(`return () => window.removeEventListener('keydown', onKey);`)
    );
    expect(problems).toEqual([]);
  });

  test('a registration whose event name sits on a later line is still scanned', () => {
    const source = src(
      `window.addEventListener(\n  'keydown',\n  (e) => onKey(e),\n  true\n);`
    );
    expect(scanDeclarations('electron-main/preload.ts', source).map((p) => p.kind)).toEqual([
      'undeclared',
    ]);
    const marked = src(
      `// key-relay: forwards what the canvas swallows, matching nothing itself.\nwindow.addEventListener(\n  'keydown',\n  (e) => onKey(e),\n  true\n);`
    );
    expect(scanDeclarations('electron-main/preload.ts', marked)).toEqual([]);
  });

  test('a marker inside the block comment above counts', () => {
    const source = src(
      `/*\n * Which modifiers are held, forwarded across the focus boundary.\n * key-relay: modifier state for the canvas, carrying no binding.\n */\nwindow.addEventListener('keydown', tellModifiers, true);`
    );
    expect(scanDeclarations('electron-main/preload.ts', source)).toEqual([]);
  });

  test('a trailing marker on the registration line counts', () => {
    const source = src(
      `window.addEventListener('keydown', onKey); // widget-local: arrow keys inside the tree.`
    );
    expect(scanDeclarations('electron-renderer/features/structure/StructurePanel.tsx', source)).toEqual([]);
  });

  test('a marker separated from the registration by code does not carry', () => {
    const source = src(
      `// widget-local: Escape closes the popover.\nconst onKey = (e) => close(e);\nwindow.addEventListener('keydown', onKey);`
    );
    expect(scanDeclarations('electron-renderer/primitives/ui/ConfirmDialog.tsx', source).map((p) => p.kind)).toEqual([
      'undeclared',
    ]);
  });

  test('each registration needs its own marker', () => {
    const source = src(
      `// widget-local: Escape closes the popover.\nwindow.addEventListener('keydown', onKey);\ndocument.addEventListener('keydown', onOther);`
    );
    const problems = scanDeclarations('electron-renderer/primitives/ui/ConfirmDialog.tsx', source);
    expect(problems.map((p) => p.kind)).toEqual(['undeclared']);
    expect(problems[0].line).toBe(5);
  });

  test('a commented-out registration is not a registration', () => {
    const problems = scanDeclarations(
      'electron-renderer/primitives/ui/PanelRail.tsx',
      src(`// window.addEventListener('keydown', onKey);`)
    );
    expect(problems).toEqual([]);
  });

  test('problems are reported in source order', () => {
    const source = src(
      `window.addEventListener('keydown', first);\n\n// key-relay: nothing of its own.\ndocument.addEventListener('keydown', second);`
    );
    const problems = scanDeclarations('electron-renderer/app/App.tsx', source);
    expect(problems.map((p) => [p.line, p.kind])).toEqual([
      [3, 'undeclared'],
      [6, 'relay-outside-electron'],
    ]);
  });

  test('an unmarked useDomListener keydown on document or window is reported', () => {
    const source = src(
      `useDomListener(() => document, 'keydown', onKey);\nuseDomListener(\n  () => (open ? window : null),\n  'keydown',\n  onKey,\n);`
    );
    const problems = scanDeclarations('electron-renderer/primitives/ui/Select.tsx', source);
    expect(problems.map((p) => [p.line, p.kind])).toEqual([
      [3, 'undeclared'],
      [4, 'undeclared'],
    ]);
  });

  test('a marked useDomListener keydown is accepted', () => {
    const problems = scanDeclarations(
      'electron-renderer/primitives/ui/Select.tsx',
      src(`// widget-local: Escape closes the menu.\nuseDomListener(() => document, 'keydown', onKey, { capture: true });`)
    );
    expect(problems).toEqual([]);
  });

  test('a useDomListener on an element or for another event is not app-wide keydown', () => {
    const problems = scanDeclarations(
      'electron-renderer/primitives/ui/Select.tsx',
      src(`useDomListener(() => ref.current, 'keydown', onKey);\nuseDomListener(() => document, 'mousedown', onDown);`)
    );
    expect(problems).toEqual([]);
  });

  test('a useDomListener keydown sorts among addEventListener registrations by line', () => {
    const source = src(
      `useDomListener(() => window, 'keydown', first);\nwindow.addEventListener('keydown', second);`
    );
    const problems = scanDeclarations('electron-renderer/app/App.tsx', source);
    expect(problems.map((p) => p.line)).toEqual([3, 4]);
  });
});
