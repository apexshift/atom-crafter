// Pure filter + group logic for the shortcuts panel. Extracted so tests can
// run against fixture registries without mounting a component.

import type { Shortcut } from '../../../shared/shortcuts/registry.ts';

export type { Shortcut };

export type ShortcutGroup = {
  id: string;
  label: string;
  commands: Shortcut[];
};

/**
 * Filter `commands` by `query` and group them into categories, dropping groups
 * with no visible entries.
 *
 * `query` matches across label, description, and each accelerator's key tokens
 * (split by "+", case-insensitive). The list order is preserved: no ranking.
 *
 * `isDev` gates `devOnly` commands — pass `import.meta.env.DEV` at the call site.
 */
export function filterShortcuts(
  commands: readonly Shortcut[],
  categories: readonly { id: string; label: string }[],
  query: string,
  isDev: boolean
): ShortcutGroup[] {
  const q = query.trim().toLowerCase();

  const visible = commands.filter((cmd) => {
    if (cmd.devOnly && !isDev) return false;
    if (!q) return true;
    if (cmd.label.toLowerCase().includes(q)) return true;
    if (cmd.description.toLowerCase().includes(q)) return true;
    for (const acc of cmd.keys) {
      // Match any token in the accelerator string (e.g. "J" matches "CmdOrCtrl+J").
      if (acc.toLowerCase().split('+').some((token) => token.includes(q))) return true;
    }
    return false;
  });

  return categories
    .map((cat) => ({
      id: cat.id,
      label: cat.label,
      commands: visible.filter((cmd) => cmd.category === cat.id),
    }))
    .filter((g) => g.commands.length > 0);
}
