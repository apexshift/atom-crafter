// @vitest-environment node
// Phase 4 #509 — ratchet that Phase 0 dead CSS (#474) stays deleted from styles.css.
// Seam: the stylesheet text on disk. Class names are the public contract the
// scan used; if any reappear, the delete regressed.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const STYLES = path.join(ROOT, 'electron-renderer', 'app', 'styles.css');

/** Selectors confirmed unused in #474 and deleted in #509. */
const DEAD_SELECTORS = [
  // Asset picker modal
  '.asset-picker',
  '.asset-picker-head',
  '.asset-picker-body',
  // Inline <style>/<script> props editor
  '.props-code',
  // git-pick internals (outer .git-pick / .git-pick-toggle stay live)
  '.git-pick-head',
  '.git-pick-count',
  '.git-pick-list',
  '.git-pick-group',
  '.git-pick-group-head',
  '.git-pick-group-count',
  '.git-pick-row',
  '.git-pick-label',
  '.git-pick-file',
  // code-dock multi-pane rail / pane head / stub
  '.code-dock-rail',
  '.code-dock-rail-label',
  '.code-dock-pane-head',
  '.code-dock-pane-label',
  '.code-dock-stub',
  '.code-dock-inline-error',
  // expression menu container
  '.expr-menu',
] as const;

describe('dead CSS ratchet (#509 / #474)', () => {
  test('Phase 0 dead selectors stay absent from styles.css', () => {
    const css = fs.readFileSync(STYLES, 'utf8');
    const present = DEAD_SELECTORS.filter((sel) => {
      // Word-boundary after the class so `.git-pick` does not match `.git-pick-head`
      // when checking keepers elsewhere; here every listed name is the dead one.
      const re = new RegExp(
        sel.replace(/\./g, '\\.') + '(?![a-zA-Z0-9_-])',
      );
      return re.test(css);
    });
    expect(present, `dead selectors still in styles.css: ${present.join(', ')}`).toEqual([]);
  });
});
