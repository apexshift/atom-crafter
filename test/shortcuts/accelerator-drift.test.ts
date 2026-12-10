// @vitest-environment node
// Drift scan for migrated files (#163).
//
// After migration, no file in the allowlist may embed an accelerator hint
// directly in its markup — no Mac glyphs, no Ctrl+, no parenthesised named
// key. The accelerator lives in the registry; the component asks for it.
//
// Allowlisted to the migrated files only (PanelRail, PreviewPane, App,
// CodeDock, TerminalDock). The ~250 remaining bare title attributes carry
// descriptions, not shortcut hints, and are deliberately untouched.

import { describe, test, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC = (...parts: string[]) => path.join(__dirname, '..', '..', 'electron-renderer', ...parts);

const MIGRATED_FILES = [
  SRC('primitives', 'ui', 'Panel.tsx'),
  SRC('app', 'canvas', 'PreviewPane.tsx'),
  SRC('app', 'App.tsx'),
  SRC('features', 'code', 'CodeDock.tsx'),
  SRC('features', 'terminal', 'TerminalDock.tsx'),
];

// Accelerator text patterns that must not appear in migrated markup:
//   Mac modifier glyphs: ⌘ ⇧ ⌥ ⌃
//   Windows/Linux modifier prefix: Ctrl+
//   Parenthesised named key: (Esc), (Enter), (Tab), (F1)–(F12)
//   — single digit arguments like slice(1) are not a named key
const ACCELERATOR = /[⌘⇧⌥⌃]|Ctrl\+|\(\s*(?:Esc|Enter|Tab|F\d{1,2})\s*\)/;

// Strip comment text so accelerators inside comments don't trip the scan.
// Removes both block comments (/* … */) and line comments (//).
function stripComments(source: string): string {
  // Remove block comments (including multi-line JSX {/* … */}).
  // Use a non-greedy match so nested code between comments is preserved.
  let stripped = source.replace(/\/\*[\s\S]*?\*\//g, (m) =>
    // Preserve newlines so line numbers stay accurate.
    m.replace(/[^\n]/g, ' ')
  );
  // Remove line comments.
  stripped = stripped.replace(/\/\/.*/g, '');
  return stripped;
}

describe('accelerator drift — migrated files carry no hand-written accelerator text', () => {
  for (const filePath of MIGRATED_FILES) {
    const name = path.relative(path.join(__dirname, '..', '..'), filePath);

    test(`${name} — no accelerator glyphs or shortcuts in markup`, () => {
      const raw = fs.readFileSync(filePath, 'utf8');
      const source = stripComments(raw);
      const hits: string[] = [];

      for (const [i, line] of source.split('\n').entries()) {
        if (!ACCELERATOR.test(line)) continue;
        hits.push(`  line ${i + 1}: ${raw.split('\n')[i].trim()}`);
      }

      expect(hits).toEqual([]);
    });
  }
});
